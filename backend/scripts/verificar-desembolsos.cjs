require('dotenv/config');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { PostgresSolicitudDesembolsoRepository } = require('../dist/INFRASTRUCTURE/postgres-solicitud-desembolso.repository');
const { PostgresAprobacionDesembolsosRepository } =
  require('../dist/INFRASTRUCTURE/aprobacion-desembolsos/postgres-aprobacion-desembolsos.repository');

async function probar() {
  const [reserva, trabajador, admin] = process.argv.slice(2);
  assert.ok([reserva, trabajador, admin].every(id => /^[1-9]\d*$/.test(id || '')));
  assert.ok(['127.0.0.1', 'localhost', '::1'].includes(process.env.PGHOST), 'Solo PostgreSQL local');
  const db = new Client();
  await db.connect();
  // Cada repositorio controla su transacción. Usar puntos de guardado para revertir toda la prueba.
  const cambios = { BEGIN: 'SAVEPOINT operacion', COMMIT: 'RELEASE SAVEPOINT operacion', ROLLBACK: 'ROLLBACK TO SAVEPOINT operacion' };
  const pool = {
    connect: async () => pool,
    release: () => {},
    query: (sql, args) => db.query(cambios[sql.split(' ')[0]] || sql, args),
  };
  try {
    await db.query('BEGIN');
    const solicitudes = new PostgresSolicitudDesembolsoRepository({ pool });
    const decisiones = new PostgresAprobacionDesembolsosRepository(pool);
    const archivo = Buffer.from('%PDF-1.4\n% Respaldo ficticio de prueba\n%%EOF');
    const id = await solicitudes.solicitar(trabajador, reserva, '10.00', archivo);
    assert.ok(id);
    const buscar = async () => (await decisiones.listarDesembolsos(admin)).find(s => s.solicitudFinancieraId === id);
    assert.equal((await buscar()).documentosDisponibles, true);
    assert.deepEqual(await solicitudes.documento(admin, id), archivo);
    await assert.rejects(solicitudes.documento(trabajador, id), e => e.getStatus() === 403);
    const aprobar = monto => decisiones.decidirDesembolso(admin, id, 'aprobada', monto, 'Prueba de límites');
    await assert.rejects(aprobar(1001), /Autorización superior/);
    assert.equal((await aprobar(1000)).importeAutorizadoCentavos, 1000);
    await assert.rejects(aprobar(1000), /ya fue decidida/);
    assert.equal(await buscar(), undefined);
    console.log('OK: respaldo, permisos, límite, aprobación, duplicado y salida de bandeja.');
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
}
probar().catch(error => { console.error(error.message, error.where); process.exitCode = 1; });
