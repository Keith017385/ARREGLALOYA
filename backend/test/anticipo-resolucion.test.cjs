const test = require('node:test');
const assert = require('node:assert/strict');
const { PostgresAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-anticipo.repository');

test('una revisión abierta antes de cancelar no permite acreditar la reserva cancelada', async () => {
  const consultas = [];
  const repo = new PostgresAnticipoRepository({
    connect: async () => ({
      release() {},
      async query(sql) {
        consultas.push(sql.trim());
        if (sql.includes('es_administrador')) return { rows: [{ autorizado: true }] };
        if (sql.includes('FROM arreglalo.declaracion_anticipo')) {
          return { rows: [{
            estadoReserva: 'cancelada', estadoDeclaracion: 'pendiente',
            estadoMovimiento: 'iniciado', importeSolicitado: '50', importeEjecutado: '50',
          }] };
        }
        assert.match(sql, /^(BEGIN|ROLLBACK)/);
        return { rows: [] };
      },
    }),
  });
  await assert.rejects(
    repo.resolver('1', '2', 'acreditada', '', 'PRUEBA', new Date()),
    /ya no puede acreditarse/,
  );
  assert.equal(consultas.at(-1), 'ROLLBACK');
});
