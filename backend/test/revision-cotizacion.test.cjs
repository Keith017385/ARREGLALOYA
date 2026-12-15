const test = require('node:test');
const assert = require('node:assert/strict');
const { PostgresOfertasTrabajadorRepository } = require('../dist/INFRASTRUCTURE/postgres-ofertas-trabajador.repository');

function preparar({ visita, revision = true, creada = false, error } = {}) {
  const operaciones = [];
  const db = { pool: { connect: async () => ({
    async query(sql) {
      operaciones.push(sql.trim());
      if (sql.includes('FOR UPDATE OF s, o')) return { rows: [{ revision, solicitud: 'publicada', oferta: 'presentada' }] };
      if (sql.includes('"yaCotizada"')) return { rows: [{ revision, yaCotizada: creada }] };
      if (sql.includes('SELECT v.visita_id::text')) return { rows: visita ? [{ id: '4' }] : [] };
      if (sql.includes('INSERT INTO arreglalo.cotizacion')) {
        if (error) throw error;
        return { rows: [{ id: '10' }] };
      }
      if (sql.includes('UPDATE arreglalo.visita')) return { rows: [{ id: '4' }] };
      return { rows: [] };
    },
    release() { operaciones.push('release'); }
  }) } };
  const repo = new PostgresOfertasTrabajadorRepository(db);
  const cotizar = () => repo.cotizar('2', '7', { detalleTrabajo: 'Revisión', manoObra: '50', materiales: '0',
    transporte: '0', venceEn: new Date(Date.now() + 3600000) });
  return { repo, cotizar, operaciones };
}

test('una revisión sin visita futura pide reprogramar sin guardar un precio', async () => {
  const { cotizar, operaciones } = preparar();
  await assert.rejects(cotizar(), { status: 409, message: /futura/ });
  assert.ok(!operaciones.some(sql => sql.startsWith('INSERT')));
  assert.deepEqual(operaciones.slice(-2), ['ROLLBACK', 'release']);
});

test('si el horario vence durante la emisión, el conflicto de PostgreSQL se traduce en 409', async () => {
  const error = Object.assign(new Error('La cotización requiere inspección realizada o una visita de revisión postservicio programada'), { code: 'P0001' });
  const { cotizar, operaciones } = preparar({ visita: true, error });
  await assert.rejects(cotizar(), { status: 409, message: /reprograma/ });
  assert.deepEqual(operaciones.slice(-2), ['ROLLBACK', 'release']);
});

test('reprogramar una revisión vencida conserva el ID de visita', async () => {
  const { repo, operaciones } = preparar();
  assert.equal(await repo.programarVisita('2', '7', new Date(Date.now() + 3600000)), '4');
  assert.ok(!operaciones.some(sql => sql.startsWith('INSERT')));
  assert.deepEqual(operaciones.slice(-2), ['COMMIT', 'release']);
});

test('una oferta ordinaria sigue requiriendo visita realizada y una cotizada no se duplica', async () => {
  await assert.rejects(preparar({ revision: false }).cotizar(), /visita realizada/);
  await assert.rejects(preparar({ creada: true }).cotizar(), /Ya existe/);
  assert.equal(await preparar({ visita: true }).cotizar(), '10');
});
