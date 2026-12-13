const test = require('node:test');
const assert = require('node:assert/strict');
const { PostgresAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-anticipo.repository');

function verificarBloqueo(estadoReserva, importesIguales) {
  return async () => {
    const consultas = [];
    const repo = new PostgresAnticipoRepository({
      connect: async () => ({
        release() {},
        async query(sql) {
          consultas.push(sql.trim());
          if (sql.includes('es_administrador')) return { rows: [{ autorizado: true }] };
          if (sql.includes('FROM arreglalo.declaracion_anticipo')) {
            return { rows: [{
              estadoReserva, estadoDeclaracion: 'pendiente',
              estadoMovimiento: 'iniciado', importesIguales,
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
  };
}

test('bloquea la acreditación tras cancelar', verificarBloqueo('cancelada', true));
test('bloquea importes diferentes', verificarBloqueo('pendiente_anticipo', false));

const { AnticipoService } = require('../dist/SERVICE/anticipo.service');

test('requiere referencia y fecha antes de solicitar la acreditación', () => {
  const servicio = new AnticipoService({ resolver: () => assert.fail('No debe persistir') });
  for (const [referencia, fecha] of [['  ', '2025-01-01T10:00Z'], ['REF', '']]) {
    assert.throws(() => servicio.resolver('1', '2', 'acreditada', '', referencia, fecha),
      /referencia bancaria y la fecha/);
  }
});

test('un rechazo exige un motivo que permita corregir la declaración', () => {
  const servicio = new AnticipoService({ resolver: () => assert.fail('No debe persistir') });
  assert.throws(() => servicio.resolver('1', '2', 'rechazada', '   breve   '),
    /al menos 10 caracteres/);
});
