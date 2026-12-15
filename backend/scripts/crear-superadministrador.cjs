#!/usr/bin/env node
/**
 * Crea el primer superadministrador de una instalacion.
 *
 * Es el arranque que faltaba. El registro publico solo da de alta clientes y
 * trabajadores, y la pantalla de alta de administradores exige ya ser un
 * superadministrador activo, asi que una base recien instalada se queda sin
 * ninguna cuenta administrativa y sin forma de crear la primera: ni el panel de
 * Administracion ni el de Superadministracion se alcanzan. Eso paso en Azure.
 *
 * Este script rompe ese circulo una sola vez. Despues ya no hace falta: los
 * administradores se crean desde Superadministracion > Administradores.
 *
 * Existe como script porque el servidor esta inyectado en la red virtual y no
 * se alcanza desde fuera: la unica forma de tocarlo es ejecutarlo desde el
 * propio App Service, igual que migrar.cjs y normalizar-codigos-categoria.cjs.
 *
 * La conexion sale del entorno (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD,
 * PGSSLMODE). Aqui no hay ninguna credencial escrita.
 *
 * La contrasena de la cuenta nueva NO se pasa por la linea de comandos, porque
 * ahi queda en el historial del shell y en la lista de procesos. Se escribe
 * cuando el script la pide, y no se muestra mientras se teclea. Solo si hace
 * falta en un sitio sin teclado se admite por la variable de entorno
 * SUPERADMIN_CONTRASENA.
 *
 * Uso:  node scripts/crear-superadministrador.cjs --correo persona@dominio
 *                                                 [--nombre "Nombre Apellido"]
 *
 * Es prudente: si ya existe algun superadministrador, no crea nada y lo dice.
 */

const fs = require('fs');
const path = require('path');

// En local la conexion sale de backend/.env. En el App Service no hay ninguno y
// esto no hace nada: ahi mandan las variables de la aplicacion.
for (const candidata of [
  path.join(process.cwd(), '.env'),
  path.join(__dirname, '..', '.env'),
]) {
  if (fs.existsSync(candidata)) {
    require('dotenv').config({ path: candidata });
    break;
  }
}

const { Client } = require('pg');
const { hash } = require('bcryptjs');

function configuracion() {
  const faltan = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'].filter(
    (v) => !process.env[v],
  );
  if (faltan.length) {
    throw new Error('Faltan variables de entorno: ' + faltan.join(', '));
  }
  return { connectionTimeoutMillis: 5000 };
}

function argumento(nombre) {
  const i = process.argv.indexOf('--' + nombre);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : '';
}

/** Pide la contrasena sin que aparezca en pantalla ni quede en el historial. */
function pedirContrasena(etiqueta) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error(
        'No hay teclado disponible. Ejecutalo en una consola interactiva (en Azure, '
        + 'Development Tools > SSH) o pasa la contrasena en SUPERADMIN_CONTRASENA.',
      ));
      return;
    }
    process.stdout.write(etiqueta);
    const stdin = process.stdin;
    const previo = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let valor = '';
    const alTeclear = (tecla) => {
      if (tecla === '\n' || tecla === '\r' || tecla === '\u0004') {
        stdin.removeListener('data', alTeclear);
        stdin.setRawMode(previo);
        stdin.pause();
        process.stdout.write('\n');
        resolve(valor);
      } else if (tecla === '\u0003') {
        stdin.setRawMode(previo);
        process.stdout.write('\n');
        reject(new Error('Cancelado.'));
      } else if (tecla === '\u007f' || tecla === '\b') {
        valor = valor.slice(0, -1);
      } else {
        valor += tecla;
      }
    };
    stdin.on('data', alTeclear);
  });
}

async function principal() {
  const correo = (argumento('correo') || process.env.SUPERADMIN_CORREO || '')
    .trim().toLowerCase();
  const nombre = (argumento('nombre') || process.env.SUPERADMIN_NOMBRE || 'Superadministracion').trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 150) {
    throw new Error('Indica un correo valido con --correo persona@dominio');
  }
  if (nombre.length < 2 || nombre.length > 100) {
    throw new Error('El nombre debe tener entre 2 y 100 caracteres.');
  }

  const cliente = new Client(configuracion());
  await cliente.connect();

  try {
    // Si ya hay un superadministrador, el circulo esta roto y este script sobra.
    const existentes = await cliente.query(
      `SELECT COUNT(*)::int AS cuantos
       FROM arreglalo.usuario_rol ur
       JOIN arreglalo.rol r ON r.rol_id = ur.rol_id
       WHERE r.codigo = 'superadministrador'`,
    );
    if (existentes.rows[0].cuantos > 0) {
      console.log('Ya existe ' + existentes.rows[0].cuantos
        + ' superadministrador(es). No se crea ninguno.');
      console.log('Los administradores se crean desde Superadministracion > Administradores.');
      return;
    }

    const ocupado = await cliente.query(
      'SELECT 1 FROM arreglalo.cuenta_acceso WHERE identificador_acceso = $1',
      [correo],
    );
    if (ocupado.rowCount) {
      throw new Error('Ya hay una cuenta con ese correo de acceso.');
    }

    const contrasena = process.env.SUPERADMIN_CONTRASENA
      || await pedirContrasena('Contrasena para ' + correo + ' (no se vera al teclear): ');
    const bytes = Buffer.byteLength(contrasena, 'utf8');
    if (bytes < 8 || bytes > 72) {
      throw new Error('La contrasena debe tener entre 8 y 72 bytes.');
    }
    if (!process.env.SUPERADMIN_CONTRASENA) {
      const repetida = await pedirContrasena('Repitela: ');
      if (repetida !== contrasena) throw new Error('Las dos contrasenas no coinciden.');
    }

    const hashCredencial = await hash(contrasena, 12);

    await cliente.query('BEGIN');
    const creado = await cliente.query(
      `INSERT INTO arreglalo.usuario (creado_en, estado)
       VALUES (NOW(), 'activo')
       RETURNING usuario_id::text AS id`,
    );
    const id = creado.rows[0].id;

    await cliente.query(
      `INSERT INTO arreglalo.cuenta_acceso (usuario_id, identificador_acceso, hash_credencial)
       VALUES ($1, $2, $3)`,
      [id, correo, hashCredencial],
    );
    await cliente.query(
      `INSERT INTO arreglalo.perfil_usuario (usuario_id, nombre, telefono, correo_contacto, direccion)
       VALUES ($1, $2, NULL, NULL, NULL)`,
      [id, nombre],
    );
    const rol = await cliente.query(
      `INSERT INTO arreglalo.usuario_rol (usuario_id, rol_id)
       SELECT $1, rol_id FROM arreglalo.rol WHERE codigo = 'superadministrador'`,
      [id],
    );
    if (rol.rowCount !== 1) {
      throw new Error('No existe el rol superadministrador en la base.');
    }
    await cliente.query('COMMIT');

    // Se imprime el correo, nunca la contrasena.
    console.log('Superadministrador creado: ' + correo + ' (usuario ' + id + ').');
    console.log('Entra con el y crea los administradores desde Superadministracion > Administradores.');
  } catch (error) {
    await cliente.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await cliente.end();
  }
}

principal().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
