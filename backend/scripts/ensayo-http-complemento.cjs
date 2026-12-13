const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { randomBytes } = require('node:crypto');
const path = require('node:path');

// Solo lo invoca el ensayo, sobre una copia efímera; las cuentas de prueba se indican por variables de entorno.
module.exports = async function probarHttp(base, id) {
  assert.match(base, /^ensayo_precio_[a-f0-9]{16}$/);
  assert.ok(['127.0.0.1', '::1'].includes(process.env.PGHOST));
  const socket = createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const puerto = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const api = spawn(process.execPath, [path.join(__dirname, '../dist/main.js')], {
    env: { ...process.env, PORT: String(puerto), PGDATABASE: base, NODE_ENV: 'test',
      DOTENV_CONFIG_OVERRIDE: 'false', DOTENV_CONFIG_PATH: path.join(__dirname, base),
      SESSION_SECRET: randomBytes(32).toString('hex'), ANTICIPO_MODO_DEMO: 'true',
      ANTICIPO_TITULAR: 'Prueba', ANTICIPO_BANCO: 'Ficticio', ANTICIPO_CUENTA: 'DEMO' },
    stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
  });
  const cookies = {};
  async function pedir(rol, ruta, cuerpo, esperado) {
    const headers = {};
    if (cookies[rol]) headers.cookie = cookies[rol];
    if (cuerpo && !(cuerpo instanceof FormData)) {
      headers['content-type'] = 'application/json';
      cuerpo = JSON.stringify(cuerpo);
    }
    const r = await fetch(`http://127.0.0.1:${puerto}/api/${ruta}`, {
      headers, body: cuerpo, method: cuerpo ? 'POST' : 'GET', signal: AbortSignal.timeout(8000),
    });
    if (ruta === 'usuarios/sesion') cookies[rol] = r.headers.get('set-cookie')?.split(';')[0];
    const texto = await r.text();
    assert.equal(r.status, esperado, rol + ' ' + ruta + ' HTTP ' + r.status);
    return texto && JSON.parse(texto);
  }
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('NestJS no inició')), 15000);
      api.once('exit', () => { clearTimeout(timer); reject(new Error('NestJS se detuvo')); });
      api.stdout.on('data', data => {
        if (data.toString().includes('API local:')) { clearTimeout(timer); resolve(); }
      });
    });
    for (const rol of ['cliente', 'trabajador', 'admin']) {
      const correo = process.env['PRUEBA_CORREO_' + rol.toUpperCase()];
      const clave = process.env['PRUEBA_CLAVE_' + rol.toUpperCase()];
      assert.ok(correo && clave, 'Define PRUEBA_CORREO_' + rol.toUpperCase() + ' y PRUEBA_CLAVE_' + rol.toUpperCase() + ' con una cuenta local de prueba.');
      await pedir(rol, 'usuarios/sesion', { identificadorAcceso: correo, contrasena: clave }, 200);
      assert.ok(cookies[rol]);
    }
    const cierre = 'reservas/' + id + '/finalizacion';
    const previo = await pedir('trabajador', cierre + '/codigos', {}, 201);
    const precio = 'reservas/' + id + '/modificaciones-precio';
    const complemento = 'reservas/' + id + '/complemento-anticipo';
    const bandeja = 'administracion/anticipos-pendientes';
    for (const decision of ['RECHAZADA', 'ACEPTADA']) {
      const propuesta = await pedir('trabajador', precio, { precioBase: 20000, variacion: 4000, motivo: 'Cambio de pieza' }, 201);
      await pedir('cliente', cierre + '/confirmacion', { codigo: previo.codigo }, 409);
      await pedir('cliente', precio + '/' + propuesta.id + '/decision', { decision, precioBase: 20000 }, 201);
      assert.equal((await pedir('trabajador', precio, null, 200)).precioVigente, decision === 'ACEPTADA' ? 24000 : 20000);
    }
    const solicitud = await pedir('cliente', complemento + '/solicitudes', {}, 201);
    const ruta = complemento + '/solicitudes/' + solicitud.solicitudId + '/declaraciones';
    const form = new FormData();
    form.append('comprobante', new Blob(['%PDF-1.4\n% Ficticio\n%%EOF'], { type: 'application/pdf' }), 'demo.pdf');
    await pedir('anonimo', ruta, form, 401);
    await pedir('cliente', ruta, {}, 400);
    await pedir('trabajador', ruta, form, 404);
    await pedir('cliente', ruta, form, 201);
    await pedir('cliente', ruta, form, 409);
    await pedir('cliente', cierre + '/confirmacion', { codigo: previo.codigo }, 409);
    await pedir('trabajador', cierre + '/codigos', {}, 409);
    const fila = (await pedir('admin', bandeja, null, 200)).find(p => p.reservaId === id && p.tipo === 'complemento_anticipo');
    assert.equal(fila.importe, '10.00');
    const resolver = 'administracion/anticipos/' + fila.id + '/resolucion';
    const datos = { decision: 'acreditada', motivo: 'Ensayo local', referencia: 'DEMO-HTTP', fechaTransferencia: new Date().toISOString() };
    for (const rol of ['cliente', 'trabajador']) await pedir(rol, resolver, datos, 403);
    await pedir('admin', resolver, { ...datos, referencia: '' }, 400);
    await pedir('admin', resolver, datos, 201);
    await pedir('admin', resolver, datos, 409);
    const detalle = await pedir('cliente', complemento, null, 200);
    assert.equal(detalle.estadoComprobante, 'acreditada');
    assert.equal(detalle.anticipoRecibido, '60.00');

    const pago = 'reservas/' + id + '/pagos-directos';
    const { codigo } = await pedir('trabajador', cierre + '/codigos', {}, 201);
    await pedir('cliente', cierre + '/confirmacion', { codigo }, 201);
    assert.equal((await pedir('cliente', pago, null, 200)).saldoCentavos, 18000);
    const registro = await pedir('cliente', pago, { importeCentavos: 18000 }, 201);
    await pedir('trabajador', pago + '/' + registro.id + '/confirmacion', {}, 200);
    assert.equal((await pedir('cliente', pago, null, 200)).saldoCentavos, 0);
    console.log('OK cierre y pago directo de Bs 180. Saldo final cero.');
    console.log('OK HTTP: tres sesiones, precio, adjunto, permisos, duplicados y acreditación.');
  } finally {
    if (api.exitCode === null && api.signalCode === null) {
      const fin = once(api, 'exit');
      api.kill();
      await fin;
    }
  }
};
