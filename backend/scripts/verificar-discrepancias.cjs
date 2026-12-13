const assert = require('node:assert/strict');
require('dotenv/config');
const { Client } = require('pg');
const { PostgresRevisionDiscrepanciasPagoRepository } =
  require('../dist/INFRASTRUCTURE/revision-discrepancias-pago/postgres-revision-discrepancias-pago.repository');

// Ejecutar tras compilar, con PostgreSQL local y un ID administrativo de prueba.
async function verificar() {
  const actor = process.argv[2];
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.PGHOST));
  assert.match(actor || '', /^[1-9]\d*$/);
  const db = new Client();
  await db.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const real = new PostgresRevisionDiscrepanciasPagoRepository(db);
    const total = await real.contarPendientes(actor);
    assert.notEqual(total, null, 'Se requiere un administrador activo');
    assert.equal((await real.listarPendientes(actor)).length, Math.min(total, 50));

    // Relaciones efímeras de una consulta. Se conserva la función real de permisos.
    const datos = `WITH
      pago_directo AS (
        SELECT i pago_directo_id, i reserva_id, CASE WHEN i=4 THEN 120 ELSE 150 END importe_declarado,
               now() declarado_en, CASE WHEN i=54 THEN now() END confirmado_en
        FROM generate_series(1,55) i
      ),
      v_contratacion AS (
        SELECT reserva_id, 1 solicitud_id, CASE WHEN reserva_id=3 THEN 'cancelada' ELSE 'finalizada' END estado
        FROM pago_directo
      ),
      solicitud AS (SELECT 1 solicitud_id, 'Prueba' descripcion),
      v_fondo AS (SELECT reserva_id, 150 saldo_directo FROM pago_directo WHERE reserva_id<>5),
      modificacion_precio(reserva_id, modificacion_id) AS (VALUES (2,2),(1,1)),
      decision_modificacion AS (SELECT 1 modificacion_id),
      resolucion_discrepancia_pago AS (SELECT 55 pago_directo_id),
      discrepancia_pago_directo AS (
        SELECT i discrepancia_id, CASE WHEN i=56 THEN 1 ELSE i END pago_directo_id,
               1 solicitante_id, 'Prueba' declaracion, 150 importe_reportado, now() solicitada_en
        FROM generate_series(1,56) i WHERE i<>4
      ) `;
    const casos = new PostgresRevisionDiscrepanciasPagoRepository({
      query: (sql, params) => db.query(datos + sql.replace(/arreglalo\.(?!es_administrador)/g, ''), params),
    });
    assert.equal(await casos.contarPendientes(actor), 53);
    const lista = await casos.listarPendientes(actor);
    assert.equal(lista.length, 50);
    assert.equal(lista[0].declaraciones.length, 2);
    assert.equal(lista[3].diferencia, '-30');
    assert.deepEqual(lista.slice(0, 5).map(p => p.puedeAcreditarse), [true, false, false, false, false]);
    console.log('OK: 53 pendientes, 50 visibles, duplicados, saldo, estado y cambio de precio.');
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
}
verificar().catch(error => { console.error(error.message); process.exitCode = 1; });
