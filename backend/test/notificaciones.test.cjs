const test = require('node:test');
const assert = require('node:assert/strict');
const { Subject } = require('rxjs');
const { NotificacionesController } = require('../dist/API/notificaciones.controller');
const { NotificacionesService } = require('../dist/SERVICE/notificaciones.service');
const { PostgresNotificacionesRepository } = require('../dist/INFRASTRUCTURE/postgres-notificaciones.repository');

test('las tres rutas exigen sesión y la lectura valida el rango bigint', () => {
  const api = new NotificacionesController({});
  for (const intento of [() => api.listar({}), () => api.eventos({}), () => api.leer({}, '1')]) {
    assert.throws(intento, { status: 401 });
  }
  for (const id of ['0', '-1', '2.3', '9223372036854775808']) {
    assert.throws(() => api.leer({ user: { usuarioId: '11' } }, id), { status: 400 });
  }
});

test('el canal filtra destinatarios, no expone datos y resincroniza tras reconectar', () => {
  const cambios = new Subject();
  const servicio = new NotificacionesService({ cambios: cambios.asObservable() });
  const mensajes = [];
  const sub = servicio.eventos('9').subscribe(m => mensajes.push(m));
  cambios.next('10');
  assert.equal(mensajes.length, 0);
  cambios.next('9');
  cambios.next(null);
  sub.unsubscribe();
  cambios.next('9');
  assert.deepEqual(mensajes, [{data:'actualizar'}, {data:'actualizar'}]);
});

test('el servicio delega en el contrato y no arma consultas', async () => {
  const pedidos = [];
  const bandeja = { usuarioId: '9', pendientes: 2, avisos: [] };
  const servicio = new NotificacionesService({
    cambios: new Subject().asObservable(),
    async listar(usuario) { pedidos.push(['listar', usuario]); return bandeja; },
    async leer(usuario, id) { pedidos.push(['leer', usuario, id]); },
  });
  assert.equal(await servicio.listar('9'), bandeja);
  await servicio.leer('9', '42');
  assert.deepEqual(pedidos, [['listar', '9'], ['leer', '9', '42']]);
  // El caso de uso no conoce PostgreSQL: sin repositorio no hay consulta posible.
  assert.equal(Object.keys(new NotificacionesService({})).length, 1);
});

test('leer otra vez no modifica la fecha y un aviso ajeno devuelve 404', async () => {
  for (const existe of [true, false]) {
    const repositorio = new PostgresNotificacionesRepository({ pool: {
      async query(sql, valores) {
        assert.match(sql, /usuario_id=\$1 AND notificacion_id=\$2/);
        assert.deepEqual(valores, ['9','42']);
        if (sql.includes('UPDATE')) {
          assert.match(sql, /leida_en IS NULL/);
          return {rowCount: 0};
        }
        return {rowCount: Number(existe)};
      }
    }});
    if (existe) await repositorio.leer('9','42');
    else await assert.rejects(repositorio.leer('9','42'), {status:404});
  }
});

test('la bandeja cuenta los pendientes una sola vez y no los filtra al cliente', async () => {
  const repositorio = new PostgresNotificacionesRepository({ pool: {
    async query(sql, valores) {
      assert.deepEqual(valores, ['9']);
      assert.match(sql, /WHERE usuario_id=\$1/);
      assert.match(sql, /LIMIT 30/);
      return { rows: [
        { id: '7', tipo: 'solicitud', mensaje: 'Solicitud #3', modulo: 'solicitud',
          recursoId: '3', creadaEn: new Date(0), leida: false, pendientes: 1 },
        { id: '6', tipo: 'solicitud', mensaje: 'Solicitud #2', modulo: 'solicitud',
          recursoId: '2', creadaEn: new Date(0), leida: true, pendientes: 1 },
      ] };
    }
  }});
  const bandeja = await repositorio.listar('9');
  assert.equal(bandeja.pendientes, 1);
  assert.equal(bandeja.avisos.length, 2);
  for (const aviso of bandeja.avisos) {
    assert.equal('pendientes' in aviso, false);
  }
});

test('una base caída no filtra el error de PostgreSQL al cliente', async () => {
  const repositorio = new PostgresNotificacionesRepository({ pool: {
    async query() { throw Object.assign(new Error('connection refused'), { code: '08006' }); }
  }});
  for (const intento of [() => repositorio.listar('9'), () => repositorio.leer('9', '42')]) {
    await assert.rejects(intento, error => {
      assert.equal(error.status, 503);
      assert.doesNotMatch(error.message, /connection refused|08006/);
      return true;
    });
  }
});
