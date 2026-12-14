const test = require('node:test');
const assert = require('node:assert/strict');
const { NotificacionesController } = require('../dist/API/notificaciones.controller');
const { NotificacionesService } = require('../dist/SERVICE/notificaciones.service');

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
  const servicio = new NotificacionesService({});
  const mensajes = [];
  const sub = servicio.eventos('9').subscribe(m => mensajes.push(m));
  servicio.cambios.next('10');
  assert.equal(mensajes.length, 0);
  servicio.cambios.next('9');
  servicio.cambios.next(null);
  sub.unsubscribe();
  servicio.cambios.next('9');
  assert.deepEqual(mensajes, [{data:'actualizar'}, {data:'actualizar'}]);
});

test('leer otra vez no modifica la fecha y un aviso ajeno devuelve 404', async () => {
  for (const existe of [true, false]) {
    const servicio = new NotificacionesService({ pool: {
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
    if (existe) await servicio.leer('9','42');
    else await assert.rejects(servicio.leer('9','42'), {status:404});
  }
});
