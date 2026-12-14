const test = require('node:test');
const assert = require('node:assert/strict');
const { ConflictException } = require('@nestjs/common');
const { BajaController } = require('../dist/API/baja.controller');
const { BajaService } = require('../dist/SERVICE/baja.service');

test('La baja manual requiere sesión y contraseña y utiliza el identificador autenticado', async () => {
  const llamadas = [];
  const api = new BajaController(new BajaService({
    confirmar: async id => llamadas.push(id)
  }));
  await assert.rejects(api.baja({},'clave'), {status:401});
  const req = {user:{usuarioId:'5'},body:{usuarioId:'6'}};
  await assert.rejects(api.baja(req,''), {status:400});
  await api.baja(req,'clave');
  assert.deepEqual(llamadas,['5']);
});

test('La revisión no se solapa y una obligación pendiente no paraliza las demás bajas', async () => {
  const ids = [];
  const servicio = new BajaService({
    vencidas: async () => ['2','3'],
    revisarVencimiento: async id => {
      ids.push(id);
      if (id==='2') throw new ConflictException();
    }
  });
  await Promise.all([servicio.revisar(), servicio.revisar()]);
  assert.deepEqual(ids,['2','3']);
  await servicio.revisar();
  assert.deepEqual(ids,['2','3','2','3']);
});
