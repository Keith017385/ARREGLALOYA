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
import { UsuariosRepository } from './CORE/usuarios/usuarios.repository';
import { DbService } from './INFRASTRUCTURE/db.service';
import { NOMBRE_COOKIE_SESION } from './API/usuarios.controller';

declare module 'express-session' {
  interface SessionData {
    usuarioId?: string;
  }
}

const PgSession = connectPgSimple(session);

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

  if (enProduccion) {
    // En producción, la migración de sesion_http y sus permisos se preparan
    // antes de arrancar; el usuario de la aplicación no necesita CREATE en el esquema.
    opcionesSesion.store = new PgSession({
      pool: db.pool,
      schemaName: 'arreglalo',
      tableName: 'sesion_http',
      createTableIfMissing: false,
    });
  } else {
    // El almacén en memoria permite ejecutar el entorno local cuando el rol de
    // PostgreSQL no tiene permisos para crear tablas dentro de arreglalo.
    console.warn('Sesiones locales en memoria; configura el almacén PostgreSQL en producción.');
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
  console.log(`API en http://${direccion}:${puerto}/api`);
}

iniciar().catch((error: unknown) => {
  console.error('No se pudo iniciar la API:', error);
  process.exitCode = 1;
});
