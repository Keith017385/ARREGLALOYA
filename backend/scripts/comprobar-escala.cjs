#!/usr/bin/env node
/**
 * Informa de como esta la escala de calificacion en la base, sin cambiar nada.
 *
 * Existe porque el servidor de base esta inyectado en la red virtual y no se
 * alcanza desde fuera: la unica forma de mirar el estado real de Azure es
 * ejecutar esto desde el propio App Service, igual que migrar.cjs.
 *
 * La escala es un entero de 1 a 5. 00_esquema_completo.sql ya crea la tabla con
 * esa restriccion, asi que una instalacion nueva nace correcta y no necesita la
 * migracion 22. Este script lo confirma en vez de darlo por hecho.
 *
 * La conexion sale del entorno (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD,
 * PGSSLMODE). Aqui no hay ninguna credencial escrita, y no se imprime ninguna.
 *
 * Uso:  node scripts/comprobar-escala.cjs
 *
 * Sale con codigo 0 si la escala esta puesta y 1 si falta, para poder
 * encadenarlo en una comprobacion automatica.
 */

const fs = require('fs');
const path = require('path');

// En local la conexion sale de backend/.env. Se busca primero donde se ejecuto
// el comando y luego junto al propio script, para que de igual llamarlo desde
// backend/ o desde la raiz del repositorio. En el App Service no hay ningun
// .env y esto no hace nada: ahi mandan las variables de la aplicacion.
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

function configuracion() {
  const faltan = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'].filter(
    (v) => !process.env[v],
  );
  if (faltan.length) {
    throw new Error('Faltan variables de entorno: ' + faltan.join(', '));
  }
  // No se fija host, usuario, contrasena ni ssl: pg los lee del entorno, igual
  // que hace DbService con el pool de la aplicacion. Asi PGSSLMODE manda en los
  // dos sitios, sin TLS en el PostgreSQL local y con TLS en Azure, que lo exige.
  return { connectionTimeoutMillis: 5000 };
}

async function principal() {
  const cliente = new Client(configuracion());
  await cliente.connect();
  console.log(
    'Conectado a ' + process.env.PGDATABASE + ' en ' + process.env.PGHOST + '\n',
  );

  try {
    const { rows: [restriccion] } = await cliente.query(`
      SELECT pg_get_constraintdef(oid) AS definicion, convalidated AS validada
      FROM pg_constraint
      WHERE conname = 'version_calificacion_puntuacion_check'
        AND conrelid = 'arreglalo.version_calificacion'::regclass
    `);

    if (!restriccion) {
      console.log('restriccion : NO EXISTE');
      console.log('\nFalta la escala. Ejecuta database/22_escala_calificacion_1_5.sql');
      process.exitCode = 1;
      return;
    }

    const { rows: [conteo] } = await cliente.query(`
      SELECT count(*) AS fuera, (SELECT count(*) FROM arreglalo.version_calificacion) AS total
      FROM arreglalo.version_calificacion
      WHERE puntuacion < 1 OR puntuacion > 5 OR puntuacion <> trunc(puntuacion)
    `);

    const tieneRango =
      />=\s*\(?1/.test(restriccion.definicion) &&
      /<=\s*\(?5/.test(restriccion.definicion);

    console.log('restriccion : ' + restriccion.definicion);
    console.log('validada    : ' + restriccion.validada);
    console.log('rango 1 a 5 : ' + (tieneRango ? 'SI' : 'NO'));
    console.log(
      'historial   : ' + conteo.total + ' calificaciones, ' +
      conteo.fuera + ' fuera de escala',
    );

    if (!tieneRango) {
      console.log('\nFalta la escala. Ejecuta database/22_escala_calificacion_1_5.sql');
      process.exitCode = 1;
      return;
    }
    if (restriccion.validada) {
      console.log('\nLa escala esta puesta y validada. No hay nada que hacer.');
    } else {
      console.log(
        '\nLa escala esta puesta como NOT VALID: obliga al rango en toda insercion\n' +
        'nueva y conserva ' + conteo.fuera + ' fila(s) historica(s) anteriores a la\n' +
        'escala entera. No hay nada que hacer: el historial es inmutable a proposito.',
      );
    }
  } finally {
    await cliente.end();
  }
}

principal().catch((error) => {
  console.error('\nNo se pudo comprobar: ' + error.message);
  process.exitCode = 1;
});
