// Ejecutar con la misma configuración y el mismo rol PostgreSQL que la API.
require('dotenv/config');
const { Pool } = require('pg');
const { ModeracionOpinionesService } = require('../dist/SERVICE/moderacion-opiniones.service');
const assert = require('node:assert/strict');

async function verificar(pool) {
  const admin = process.argv[2];
  if (!/^[1-9]\d{0,18}$/.test(admin || '') || BigInt(admin) > 9223372036854775807n) {
    throw Error('Indica el identificador de un administrador de prueba.');
  }
  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    for (const [tabla, permisos] of [
      ['reporte_opinion', ['SELECT', 'INSERT', 'UPDATE']],
      ['opinion_invalidada', ['SELECT', 'INSERT']],
      ['v_reputacion_moderada', ['SELECT']],
      ['calificacion', ['SELECT', 'UPDATE']]
    ]) {
      const { rows: [objeto] } = await cliente.query(
        'SELECT to_regclass($1) AS nombre', ['arreglalo.' + tabla]);
      if (!objeto.nombre) throw Error('Falta ' + tabla + '. Revisa las migraciones hasta la 18.');
      for (const permiso of permisos) {
        const { rows: [fila] } = await cliente.query(
          'SELECT has_table_privilege($1, $2) AS permitido', [objeto.nombre, permiso]);
        if (!fila.permitido) throw Error('Falta ' + permiso + ' en ' + tabla);
      }
    }
    const { rows: [secuencia] } = await cliente.query(
      "SELECT has_sequence_privilege(pg_get_serial_sequence('arreglalo.reporte_opinion','reporte_id'),'USAGE, UPDATE') AS permitido");
    if (!secuencia.permitido) throw Error('Revisar permisos de la secuencia de reportes.');
    const servicio = new ModeracionOpinionesService({pool: cliente});
    for (const estado of ['pendiente', 'en_revision', 'resuelto']) {
      let antes;
      let total = 0;
      let pagina;
      do {
        pagina = await servicio.listar(admin, estado, antes);
        assert.ok(pagina.length <= 20);
        for (const r of pagina) {
          assert.equal(r.estado, estado);
          assert.ok(!antes || BigInt(r.id) < BigInt(antes));
          antes = r.id;
          total++;
        }
      } while (pagina.length === 20);
      const { rows: [conteo] } = await cliente.query(
        'SELECT count(*)::int AS total FROM arreglalo.reporte_opinion WHERE estado=$1', [estado]);
      assert.equal(total, conteo.total);
      console.log(estado, total);
    }
  } finally {
    try { await cliente.query('ROLLBACK'); } finally { cliente.release(); }
  }
}

const pool = new Pool({connectionTimeoutMillis: 5000});
verificar(pool).catch(error => {
  console.error('Moderación sin verificar.', error.code || error.message);
  process.exitCode = 1;
}).finally(() => pool.end());
