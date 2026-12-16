const test = require('node:test');
const assert = require('node:assert/strict');
const { ServiciosRelacionadosService } = require('../dist/SERVICE/servicios-relacionados.service');

const cliente = { esCliente: async () => true };
const noCliente = { esCliente: async () => false };

test('exige una cuenta de cliente activa', async () => {
  const s = new ServiciosRelacionadosService(noCliente, { relacionados: async () => [] });
  await assert.rejects(s.consultar('5', '12', '1'), e => e.getStatus() === 403);
});

test('rechaza identificadores y números de servicio inválidos', async () => {
  const s = new ServiciosRelacionadosService(cliente, { relacionados: async () => [] });
  await assert.rejects(s.consultar('5', '0', '1'), e => e.getStatus() === 400);
  await assert.rejects(s.consultar('5', 'abc', '1'), e => e.getStatus() === 400);
  await assert.rejects(s.consultar('5', '12', '3'), e => e.getStatus() === 400);
});

test('distingue el servicio ajeno del que no tiene relacionados', async () => {
  const ajeno = new ServiciosRelacionadosService(cliente, { relacionados: async () => null });
  await assert.rejects(ajeno.consultar('5', '12', '1'), e => e.getStatus() === 404);
  const vacio = new ServiciosRelacionadosService(cliente, { relacionados: async () => [] });
  assert.deepEqual(await vacio.consultar('5', '12', '1'), []);
});

test('pide como mucho tres servicios y convierte el número a entero', async () => {
  let recibido;
  const s = new ServiciosRelacionadosService(cliente, {
    relacionados: async (...args) => { recibido = args; return []; },
  });
  await s.consultar('5', '12', '2');
  assert.deepEqual(recibido, ['5', '12', 2, 3]);
});


const { PostgresServiciosRelacionadosRepository } = require('../dist/INFRASTRUCTURE/postgres-servicios-relacionados.repository');

test('la consulta viaja parametrizada y no expone importes ni al cliente', async () => {
  const consultas = [];
  const db = { pool: { query: async (sql, params) => {
    consultas.push({ sql, params });
    return { rows: consultas.length === 1 ? [{ id: '9', categoriaId: '3', zonaId: '7' }] : [] };
  } } };
  const repo = new PostgresServiciosRelacionadosRepository(db);
  assert.deepEqual(await repo.relacionados('5', '12', 1, 3), []);

  // La propiedad se comprueba en el mismo WHERE que la búsqueda.
  assert.match(consultas[0].sql, /cliente_id = \$3/);
  assert.deepEqual(consultas[0].params, ['12', 1, '5']);

  // La categoría y la zona salen del servicio encontrado, no de fuera.
  assert.deepEqual(consultas[1].params, ['3', '9', '7', 3]);
  assert.match(consultas[1].sql, /servicio_solicitado_id <> \$2/);
  assert.match(consultas[1].sql, /zona_id = \$3/);

  for (const prohibido of ['mano_obra', 'materiales', 'transporte', 'cliente_id']) {
    assert.equal(consultas[1].sql.includes(prohibido), false, prohibido);
  }
});

test('un servicio ajeno corta sin llegar a la segunda consulta', async () => {
  let veces = 0;
  const db = { pool: { query: async () => { veces++; return { rows: [] }; } } };
  const repo = new PostgresServiciosRelacionadosRepository(db);
  assert.equal(await repo.relacionados('5', '12', 1, 3), null);
  assert.equal(veces, 1);
});
test('solo relaciona servicios de la misma zona que el consultado', async () => {
  const consultas = [];
  const db = { pool: { query: async (sql, params) => {
    consultas.push({ sql, params });
    return { rows: consultas.length === 1 ? [{ id: '9', categoriaId: '3', zonaId: '11' }] : [] };
  } } };
  const repo = new PostgresServiciosRelacionadosRepository(db);
  await repo.relacionados('5', '12', 1, 3);

  // La zona viaja desde la solicitud consultada, no la elige quien llama.
  assert.equal(consultas[1].params[2], '11');
  assert.match(consultas[1].sql, /AND s\.zona_id = \$3/);
});
