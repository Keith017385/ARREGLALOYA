require('reflect-metadata');
const assert = require('node:assert/strict');
const test = require('node:test');
const { prepararDecisionDesembolso } = require('../dist/CORE/aprobacion-desembolsos/aprobacion-desembolsos');
const { AprobacionDesembolsosService } = require('../dist/SERVICE/aprobacion-desembolsos/aprobacion-desembolsos.service');
const { AprobacionDesembolsosController } = require('../dist/API/aprobacion-desembolsos/aprobacion-desembolsos.controller');

function crearRepositorio() {
  const llamadas = [];
  return { llamadas, valor: {
    listarDesembolsos: async () => [],
    decidirDesembolso: async (...args) => { llamadas.push(args); return { decisionFinancieraId: '7' }; },
  } };
}

test('CORE admite importes aprobados como centavos enteros positivos', () => {
  assert.deepEqual(prepararDecisionDesembolso('aprobada', 12500, 'Monto verificado'), { decision: 'aprobada', importeAutorizadoCentavos: 12500, motivo: 'Monto verificado' });
  assert.throws(() => prepararDecisionDesembolso('aprobada', 0, 'Monto'), /entero positivo/i);
  assert.throws(() => prepararDecisionDesembolso('aprobada', 12.5, 'Monto'), /entero positivo/i);
});

test('CORE exige que una solicitud rechazada no incluya importe', () => {
  assert.deepEqual(prepararDecisionDesembolso('rechazada', null, 'Sin respaldo suficiente'), { decision: 'rechazada', importeAutorizadoCentavos: null, motivo: 'Sin respaldo suficiente' });
  assert.throws(() => prepararDecisionDesembolso('rechazada', 100, 'Rechazo'), /no debe tener un importe/i);
  assert.throws(() => prepararDecisionDesembolso('rechazada', null, '  '), /motivo de la decisión/i);
});

test('SERVICE entrega al repositorio una decisión ya validada', async () => {
  const repo = crearRepositorio(); const service = new AprobacionDesembolsosService(repo.valor);
  await service.decidirDesembolso('9', '30', 'aprobada', 12500, ' Saldo verificado ');
  assert.deepEqual(repo.llamadas[0], ['9', '30', 'aprobada', 12500, 'Saldo verificado']);
});

test('API protege listado de desembolsos sin sesión', async () => {
  const controller = new AprobacionDesembolsosController(new AprobacionDesembolsosService(crearRepositorio().valor));
  await assert.rejects(controller.listarDesembolsos({}), error => error.getStatus() === 401);
});

const { PostgresSolicitudDesembolsoRepository } = require('../dist/INFRASTRUCTURE/postgres-solicitud-desembolso.repository');
const { PostgresAprobacionDesembolsosRepository } =
  require('../dist/INFRASTRUCTURE/aprobacion-desembolsos/postgres-aprobacion-desembolsos.repository');

test('Sin almacenamiento de respaldos revierte antes de crear la solicitud', async () => {
  const consultas = [];
  const conexion = {
    query: async sql => {
      consultas.push(sql);
      if (sql.includes('v_contratacion')) return { rows: [{ cliente_id: '9', trabajador_id: '10' }] };
      if (sql.includes('has_table_privilege')) return { rows: [{ escritura: null }] };
      return { rows: [] };
    },
    release() {},
  };
  const repo = new PostgresSolicitudDesembolsoRepository({ pool: { connect: async () => conexion } });
  await assert.rejects(repo.solicitar('10', '5', '10', Buffer.from('%PDF-')), e => e.getStatus() === 503);
  assert.equal(consultas.at(-1), 'ROLLBACK');
  assert.ok(!consultas.some(sql => /INSERT INTO/i.test(sql)));
});

test('Sin migración 09 se puede listar sin consultar la tabla ausente', async () => {
  const repo = new PostgresAprobacionDesembolsosRepository({
    async query(sql) {
      if (sql.includes('es_administrador')) return { rows: [{ autorizado: true }] };
      if (sql.includes('has_table_privilege')) return { rows: [{ lectura: null }] };
      assert.doesNotMatch(sql, /FROM arreglalo.documento_desembolso/);
      assert.match(sql, /NULL::boolean AS "documentosDisponibles"/);
      return { rows: [] };
    },
  });
  assert.deepEqual(await repo.listarDesembolsos('11'), []);
});

test('Una aprobación con saldo insuficiente revierte sin insertar una decisión', async () => {
  const consultas = [];
  const conexion = {
    query: async sql => {
      consultas.push(sql);
      if (sql.includes('es_administrador')) return { rows: [{ autorizado: true }] };
      if (sql.includes('AS "reservaId"')) return { rows: [{ reservaId: '5', tipo: 'desembolso' }] };
      if (sql.includes('AS existe')) return { rows: [{ existe: false }] };
      if (sql.includes('AS suficiente')) return { rows: [{ suficiente: false }] };
      return { rows: [] };
    },
    release() {},
  };
  const repo = new PostgresAprobacionDesembolsosRepository({ connect: async () => conexion });
  await assert.rejects(repo.decidirDesembolso('11', '3', 'aprobada', 1000, 'Prueba'), /Autorización superior/);
  assert.equal(consultas.at(-1), 'ROLLBACK');
  assert.match(consultas.at(-3), /reserva .*FOR UPDATE/);
  assert.ok(!consultas.some(sql => /INSERT INTO/i.test(sql)));
});
