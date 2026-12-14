const test = require('node:test');
const assert = require('node:assert/strict');
const { prepararDatosCuenta, cuentaConfigurada } = require('../dist/CORE/cuenta-transferencia');
const { prepararImagen, esImagenDeclarada } = require('../dist/CORE/imagen-adjunta');
const { prepararEvidencias } = require('../dist/CORE/evidencia-revision');
const { CuentaTransferenciaService } = require('../dist/SERVICE/cuenta-transferencia.service');
const { PostgresCuentaTransferenciaRepository } = require('../dist/INFRASTRUCTURE/postgres-cuenta-transferencia.repository');

const PNG = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  Buffer.alloc(40, 7),
]);
const imagen = (extra = {}) => ({ originalname: 'qr.png', mimetype: 'image/png', buffer: PNG, ...extra });

test('los tres datos de la cuenta se recortan y se exige un largo razonable', () => {
  assert.deepEqual(
    prepararDatosCuenta({ banco: '  Banco Unión  ', titular: ' Arréglalo Ya ', numeroCuenta: ' 1234567890 ' }),
    { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890' });

  for (const entrada of [
    undefined, null, {},
    { banco: 'B', titular: 'Arréglalo Ya', numeroCuenta: '1234567890' },
    { banco: 'Banco Unión', titular: 'A', numeroCuenta: '1234567890' },
    { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '123' },
    { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: 'x'.repeat(61) },
    { banco: 42, titular: 'Arréglalo Ya', numeroCuenta: '1234567890' },
    { banco: 'Banco\0Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890' },
  ]) {
    assert.throws(() => prepararDatosCuenta(entrada), /Escribe|Revisa/);
  }
});

test('la cuenta solo sirve para cobrar con los tres datos', () => {
  const base = { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890', tieneQr: false, actualizadaEn: null };
  assert.equal(cuentaConfigurada(base), true);
  for (const campo of ['banco', 'titular', 'numeroCuenta']) {
    assert.equal(cuentaConfigurada({ ...base, [campo]: null }), false);
  }
});

test('una imagen se acepta por sus bytes, no por el tipo que declara', () => {
  assert.deepEqual(prepararImagen(imagen()),
    { nombreArchivo: 'qr.png', mimeType: 'image/png', contenido: PNG });

  // Un PDF o un ejecutable renombrados a .png no pasan.
  assert.throws(() => prepararImagen(imagen({ buffer: Buffer.from('%PDF-1.7 falso relleno') })), /PNG o JPG/);
  assert.throws(() => prepararImagen(imagen({ mimetype: 'image/gif' })), /PNG o JPG/);
  assert.throws(() => prepararImagen(imagen({ buffer: Buffer.alloc(4) })), /PNG o JPG/);
  assert.throws(() => prepararImagen(imagen({ buffer: Buffer.alloc(5 * 1024 * 1024 + 1) })), /5 MB/);
  assert.throws(() => prepararImagen(imagen({ originalname: '  ' })), /nombre del archivo/);
  assert.throws(() => prepararImagen(imagen({ originalname: 'x'.repeat(181) })), /nombre del archivo/);
  assert.equal(esImagenDeclarada(imagen({ mimetype: 'image/jpeg' })), false);
});

test('las evidencias siguen apoyadas en la misma regla y conservan su tope', () => {
  assert.equal(prepararEvidencias([imagen(), imagen(), imagen()]).length, 3);
  assert.throws(() => prepararEvidencias([imagen(), imagen(), imagen(), imagen()]), /máximo 3/);
  assert.throws(() => prepararEvidencias([imagen({ mimetype: 'application/pdf' })]), /PNG o JPG/);
});

test('el servicio delega en el contrato y no arma consultas', async () => {
  const pedidos = [];
  const cuenta = { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890', tieneQr: true, actualizadaEn: null };
  const servicio = new CuentaTransferenciaService({
    async leer() { pedidos.push(['leer']); return cuenta; },
    async leerParaEdicion(actor) { pedidos.push(['leerParaEdicion', actor]); return cuenta; },
    async guardar(actor, datos) { pedidos.push(['guardar', actor, datos]); return cuenta; },
    async leerQr() { pedidos.push(['leerQr']); return null; },
    async guardarQr(actor, img) { pedidos.push(['guardarQr', actor, img.mimeType]); return cuenta; },
    async quitarQr(actor) { pedidos.push(['quitarQr', actor]); return cuenta; },
  });

  await servicio.consultar();
  await servicio.consultarParaEdicion('7');
  await servicio.guardar('7', { banco: ' Banco Unión ', titular: 'Arréglalo Ya', numeroCuenta: '1234567890' });
  await servicio.guardarQr('7', imagen());
  await servicio.quitarQr('7');

  assert.deepEqual(pedidos, [
    ['leer'],
    ['leerParaEdicion', '7'],
    ['guardar', '7', { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890' }],
    ['guardarQr', '7', 'image/png'],
    ['quitarQr', '7'],
  ]);
});

test('las instrucciones de pago exponen el QR y nunca sus bytes', async () => {
  const servicio = new CuentaTransferenciaService({
    async leer() {
      return { banco: 'Banco Unión', titular: 'Arréglalo Ya', numeroCuenta: '1234567890', tieneQr: true, actualizadaEn: new Date(0) };
    },
  });
  const instrucciones = await servicio.instrucciones();
  assert.equal(instrucciones.configurado, true);
  assert.equal(instrucciones.tieneQr, true);
  assert.equal(instrucciones.beneficiario, 'Arréglalo Ya');
  assert.equal('qrImagen' in instrucciones, false);
  assert.equal('contenido' in instrucciones, false);
});

test('sin los tres datos la pantalla de pago queda sin configurar', async () => {
  const servicio = new CuentaTransferenciaService({
    async leer() { return { banco: null, titular: null, numeroCuenta: null, tieneQr: false, actualizadaEn: null }; },
  });
  assert.equal((await servicio.instrucciones()).configurado, false);
});

test('escribir sin ser superadministrador no devuelve cuenta', async () => {
  // El permiso se resuelve en SQL: sin filas actualizadas, no hubo autorización.
  const repositorio = new PostgresCuentaTransferenciaRepository({ pool: {
    async query(sql, valores) {
      assert.match(sql, /tiene_rol\(\$1::bigint, 'superadministrador'\)/);
      assert.equal(valores[0], '7');
      return { rows: [] };
    }
  }});
  assert.equal(await repositorio.leerParaEdicion('7'), null);
  assert.equal(await repositorio.guardar('7', { banco: 'B', titular: 'T', numeroCuenta: '123456' }), null);
  assert.equal(await repositorio.quitarQr('7'), null);
  assert.equal(await repositorio.guardarQr('7', { nombreArchivo: 'qr.png', mimeType: 'image/png', contenido: PNG }), null);
});

test('sin la migración aplicada la pantalla de pago abre y dice que falta configurar', async () => {
  const repositorio = new PostgresCuentaTransferenciaRepository({ pool: {
    async query() { throw Object.assign(new Error('no existe la relación'), { code: '42P01' }); }
  }});
  assert.deepEqual(await repositorio.leer(),
    { banco: null, titular: null, numeroCuenta: null, tieneQr: false, actualizadaEn: null });
  assert.equal(await repositorio.leerQr(), null);
});

test('una base caída no filtra el error de PostgreSQL al cliente', async () => {
  const repositorio = new PostgresCuentaTransferenciaRepository({ pool: {
    async query() { throw Object.assign(new Error('connection refused'), { code: '08006' }); }
  }});
  await assert.rejects(() => repositorio.leer(), error => {
    assert.equal(error.status, 503);
    assert.doesNotMatch(error.message, /connection refused|08006/);
    return true;
  });
});
