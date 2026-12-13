require('reflect-metadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const { AnticipoController } = require('../dist/API/anticipo.controller');
const { verificarPrecioParaCierre } = require('../dist/INFRASTRUCTURE/finalizacion-servicio/verificar-precio-cierre');

const api = new AnticipoController({ declararComplemento: () => assert.fail('No debe registrar el archivo') });
const sesion = { user: { usuarioId: '9' } };

test('El complemento exige sesión y un identificador de solicitud válido', async () => {
  await assert.rejects(api.declararComplemento({}, '5', '1'), e => e.getStatus() === 401);
  await assert.rejects(api.declararComplemento(sesion, '5', '0'), e => e.getStatus() === 400);
});

test('El complemento exige archivo y rechaza texto con extensión PDF', async () => {
  const falso = { originalname: 'pago.pdf', mimetype: 'application/pdf', buffer: Buffer.from('texto simple') };
  for (const archivo of [undefined, falso]) {
    await assert.rejects(api.declararComplemento(sesion, '5', '1', archivo), e => e.getStatus() === 400);
  }
});

function verificar(propuesta, cubierto) {
  return verificarPrecioParaCierre({
    query: async (_sql, args) => {
      assert.deepEqual(args, ['5']);
      return { rows: [{ propuesta, cubierto }] };
    },
  }, '5');
}

test('Bloquea el cierre con propuesta pendiente aunque el anticipo anterior esté cubierto', async () => {
  await assert.rejects(verificar(true, true), /cambio de precio/);
});

test('Bloquea el cierre con complemento sin acreditar y lo permite al cubrir el objetivo', async () => {
  await assert.rejects(verificar(false, false), /verificar el anticipo/);
  await verificar(false, true);
});
