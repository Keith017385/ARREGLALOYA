// CU-01: autenticación con sesión (sin JWT).
// En local se usa el almacén en memoria; producción usa arreglalo.sesion_http.
// Las credenciales y el secreto se leen desde backend/.env.
import 'dotenv/config';
import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import session, { type SessionOptions } from 'express-session';
import type { Request, Response, NextFunction } from 'express';
import connectPgSimple from 'connect-pg-simple';
import { BajaService } from './SERVICE/baja.service';
import { UsuariosRepository } from './CORE/usuarios/usuarios.repository';
import { DbService } from './INFRASTRUCTURE/db.service';
import { NOMBRE_COOKIE_SESION } from './API/usuarios.controller';

declare module 'express-session' {
  interface SessionData {
    usuarioId?: string;
  }
}

const PgSession = connectPgSimple(session);

/**
 * Si la tabla de sesiones esta a mano. Cuando la libreria tiene que crearla
 * tarda un momento, asi que se pregunta varias veces antes de darla por
 * perdida; pocas, porque esto va antes de que el sitio acepte peticiones.
 */
async function tablaDeSesionesLista(db: DbService): Promise<string | null> {
  let ultimoFallo = 'motivo desconocido';
  for (let intento = 0; intento < 10; intento++) {
    try {
      await db.pool.query('SELECT 1 FROM arreglalo.sesion_http LIMIT 1');
      return null;
    } catch (error) {
      ultimoFallo = error instanceof Error ? error.message : String(error);
      await new Promise(seguir => setTimeout(seguir, 200));
    }
  }
  return ultimoFallo;
}

async function iniciar(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const enProduccion = process.env.NODE_ENV === 'production';

  if (enProduccion) {
    // Azure termina el TLS en su proxy y le pasa la peticion al proceso por
    // HTTP. Sin esto express-session la ve insegura y no manda la cookie, que
    // en produccion lleva secure: true, asi que nadie podria iniciar sesion.
    app.set('trust proxy', 1);
  }

  const secreto = process.env.SESSION_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('Falta SESSION_SECRET (32 caracteres o mas) en backend/.env');
  }

  // Recupera el singleton registrado en DatabaseModule.
  // No se crea otro DbService ni un segundo Pool.
  const db = app.get(DbService);

  const opcionesSesion: SessionOptions = {
      name: NOMBRE_COOKIE_SESION,
      secret: secreto,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        secure: enProduccion,
        maxAge: 8 * 60 * 60 * 1000,
      },
  };

  // Las sesiones viven en PostgreSQL tambien en local. Antes el entorno local
  // las guardaba en memoria, asi que cada reinicio de la API dejaba fuera a
  // todos y el siguiente boton respondia "Inicia sesion para continuar" sin
  // que nadie hubiera cerrado nada. Editando codigo eso pasa a cada rato, y
  // parece un fallo de permisos cuando solo es el almacen que se vacio.
  //
  // En produccion la tabla la crea la migracion 12 y el usuario de la
  // aplicacion no necesita CREATE en el esquema. En local, si el rol puede,
  // la crea la propia libreria; si no puede, se cae al almacen en memoria,
  // que es lo que habia antes.
  const almacen = new PgSession({
    pool: db.pool,
    schemaName: 'arreglalo',
    tableName: 'sesion_http',
    createTableIfMissing: !enProduccion,
  });

  const fallo = await tablaDeSesionesLista(db);
  if (fallo === null) {
    opcionesSesion.store = almacen;
  } else if (enProduccion) {
    // Callar aqui seria lo peor: el sitio arrancaria y nadie podria entrar,
    // y el error no diria nada de esta tabla.
    throw new Error(
      'Falta arreglalo.sesion_http. Ejecuta database/12_sesion_http.sql antes de ' +
      'arrancar. PostgreSQL dijo: ' + fallo,
    );
  } else {
    // El motivo importa: sin el, esto parece un problema de permisos cuando
    // casi siempre es que la migracion 12 no se ejecuto en esta base.
    console.warn(
      'Sesiones en memoria. Cada reinicio de la API cerrara la sesion de todos, ' +
      'y el siguiente boton dira "Inicia sesion para continuar" sin que nadie ' +
      'haya cerrado nada. Para que dejen de perderse, ejecuta ' +
      'database/12_sesion_http.sql sobre esta base con un rol que pueda crear ' +
      'tablas en el esquema arreglalo. PostgreSQL dijo: ' + fallo,
    );
  }

  app.getHttpAdapter().getInstance().disable('x-powered-by');
  // Encabezados de seguridad para todas las respuestas de la API.
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    next();
  });

  app.use(session(opcionesSesion));

  // Autenticación: solo una cuenta activa recibe req.user. Una cuenta
  // suspendida voluntariamente solo puede consultar su perfil.
  const usuarios = app.get(UsuariosRepository);
  app.use(async (req: Request & { user?: { usuarioId: string } }, _res: Response, next: NextFunction) => {
    try {
      if (req.session.usuarioId) {
        const usuario = await usuarios.buscarUsuario(req.session.usuarioId);
        if (usuario?.estado === 'eliminado') {
          delete req.session.usuarioId;
        }
        if (usuario && ['activo', 'suspendido_voluntario'].includes(usuario.estado)) {
          const soloPerfil = req.method === 'GET' && req.path === '/api/usuarios/perfil';
          if (usuario.estado === 'activo' || soloPerfil) req.user = { usuarioId: usuario.usuarioId };
        }
      }
      next();
    } catch (error) {
      next(error);
    }
  });

  app.enableShutdownHooks();
  app.setGlobalPrefix('api');

  // El frontend compilado se sirve desde el mismo origen que la API, y tiene
  // que ser el mismo: Angular llama a rutas /api relativas y la cookie de
  // sesion es sameSite lax, asi que desde otro dominio el navegador no la
  // mandaria y la sesion no duraria ni una peticion. En local no se define
  // FRONTEND_DIST: ahi sirve Angular por su cuenta con el proxy.
  const carpetaWeb = process.env.FRONTEND_DIST;
  if (carpetaWeb && existsSync(join(carpetaWeb, 'index.html'))) {
    // Sin cache, a proposito. El build de produccion le pone hash al nombre
    // de cada archivo y se podria cachear a lo bruto, pero el build normal no,
    // y ahi un archivo viejo guardado taparia el despliegue nuevo o mezclaria
    // codigo de dos versiones. Con etag el navegador pregunta y casi siempre
    // recibe un 304, que para lo que ahorraria no vale el riesgo.
    app.useStaticAssets(carpetaWeb, { index: false, etag: true, maxAge: 0 });
    // Angular resuelve sus propias rutas, asi que cualquier GET que no sea de
    // la API ni un archivo que exista devuelve index.html y decide el
    // enrutador.
    app.use((peticion: Request, respuesta: Response, siguiente: NextFunction) => {
      if (peticion.method !== 'GET' || peticion.path.startsWith('/api')) {
        return siguiente();
      }
      respuesta.sendFile(join(carpetaWeb, 'index.html'));
    });
  }

  const puerto = Number(process.env.PORT) || 3000;
  // En local solo escucha el loopback, que es lo que usa el proxy de Angular.
  // En Azure el trafico entra desde fuera del proceso: atado al loopback, la
  // plataforma no lo alcanzaria y el sitio responderia que no arranco.
  const direccion = enProduccion ? '0.0.0.0' : '127.0.0.1';
  await app.listen(puerto, direccion);
  app.get(BajaService).iniciar();
  console.log(`API en http://${direccion}:${puerto}/api`);
}

iniciar().catch((error: unknown) => {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
});
