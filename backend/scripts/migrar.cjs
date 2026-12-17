#!/usr/bin/env node
/**
 * Instala el esquema de ArreglaloYA en una base vacia.
 *
 * Existe porque el servidor desplegado esta inyectado en la red virtual: no
 * acepta reglas de cortafuegos y no se alcanza desde fuera, asi que el esquema
 * solo puede cargarse desde dentro de la red. Este script se ejecuta en el
 * propio App Service, que si esta integrado a esa red.
 *
 * El orden lo fija la cabecera de 00_esquema_completo.sql: ese archivo trae las
 * migraciones 03 a 24 y las de sanciones ya aplicadas, y deja cuatro fuera.
 * 02_datos_opcionales_solo_pruebas.sql no se ejecuta en produccion.
 *
 * La conexion sale del entorno (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD,
 * PGSSLMODE). Aqui no hay ninguna credencial escrita.
 *
 * Uso:  node scripts/migrar.cjs [--comprobar]
 *       --comprobar  no instala nada, solo informa de que hay en la base.
 */

const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

// El orden importa: cada archivo supone que el anterior ya corrio.
const ARCHIVOS = [
  '00_esquema_completo.sql',
  '09_documento_desembolso.sql',
  '10_historial_perfil.sql',
  '12_sesion_http.sql',
  '25_cuenta_transferencia_y_foto_perfil.sql',
  '30_catalogo_oficios.sql',
  '30_regla_financiera_vigente.sql',
    '31_descuento_fidelidad.sql',
];

// El paquete desplegado puede tener database/ a distinta altura que el repo.
function carpetaDeMigraciones() {
  const candidatas = [
    path.join(__dirname, '..', '..', 'database'),
    path.join(__dirname, '..', 'database'),
    path.join(process.cwd(), 'database'),
    path.join(process.cwd(), '..', 'database'),
  ];
  for (const c of candidatas) {
    if (fs.existsSync(path.join(c, ARCHIVOS[0]))) return c;
  }
  throw new Error(
    'No encuentro la carpeta database/. Busque en:\n  ' + candidatas.join('\n  '),
  );
}

function configuracion() {
  const faltan = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'].filter(
    (v) => !process.env[v],
  );
  if (faltan.length) {
    throw new Error('Faltan variables de entorno: ' + faltan.join(', '));
  }
  const cfg = {
    host: process.env.PGHOST,
    port: Number(process.env.PGPORT) || 5432,
    database: process.env.PGDATABASE,
    user: process.env.PGUSER,
    password: process.env.PGPASSWORD,
    // Azure exige TLS. El servidor es privado y solo se alcanza desde la red
    // virtual, asi que no se valida la cadena de certificados.
    ssl: process.env.PGSSLMODE === 'disable' ? false : { rejectUnauthorized: false },
    statement_timeout: 0,
  };
  return cfg;
}

async function resumen(cliente) {
  const { rows } = await cliente.query(`
    SELECT
      (SELECT count(*) FROM information_schema.tables
        WHERE table_schema = 'arreglalo' AND table_type = 'BASE TABLE') AS tablas,
      (SELECT count(*) FROM information_schema.views
        WHERE table_schema = 'arreglalo') AS vistas,
      (SELECT count(*) FROM information_schema.routines
        WHERE routine_schema = 'arreglalo') AS funciones,
      to_regclass('arreglalo.sesion_http') IS NOT NULL AS hay_sesiones,
      to_regclass('arreglalo.abono_multa') IS NOT NULL AS hay_multas
  `);
  return rows[0];
}

async function principal() {
  const soloComprobar = process.argv.includes('--comprobar');
  const cliente = new Client(configuracion());
  await cliente.connect();
  console.log(
    'Conectado a ' + process.env.PGDATABASE + ' en ' + process.env.PGHOST +
    ' como ' + process.env.PGUSER,
  );

  try {
    if (soloComprobar) {
      console.log('Estado actual:', await resumen(cliente));
      return;
    }

    const carpeta = carpetaDeMigraciones();
    console.log('Migraciones en ' + carpeta + '\n');

    for (const nombre of ARCHIVOS) {
      const ruta = path.join(carpeta, nombre);
      if (!fs.existsSync(ruta)) {
        throw new Error('Falta el archivo ' + nombre);
      }
      const sql = fs.readFileSync(ruta, 'utf8');
      const inicio = Date.now();
      process.stdout.write('  ' + nombre + ' ... ');
      await cliente.query(sql);
      console.log('listo (' + ((Date.now() - inicio) / 1000).toFixed(1) + ' s)');
    }

    console.log('\nResultado:', await resumen(cliente));
    console.log('\nEsquema instalado.');
  } finally {
    await cliente.end();
  }
}

principal().catch((error) => {
  console.error('\nFallo la migracion: ' + error.message);
  process.exitCode = 1;
});
