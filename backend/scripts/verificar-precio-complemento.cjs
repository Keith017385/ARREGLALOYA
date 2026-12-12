require('dotenv/config');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Client, Pool } = require('pg');
const { ModificacionPrecioService } = require('../dist/SERVICE/modificacion-precio.service');
const { PostgresModificacionPrecioRepository } = require('../dist/INFRASTRUCTURE/postgres-modificacion-precio.repository');
const { PostgresInicioComplementoAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-inicio-complemento-anticipo.repository');

async function ensayo() {
  const [id, cliente, trabajador] = process.argv.slice(2);
  assert.ok([id, cliente, trabajador].every(x => /^[1-9]\d*$/.test(x || '')));
  assert.ok(['127.0.0.1', '::1'].includes(process.env.PGHOST), 'Usar una copia local sin conexiones activas');
  const base = process.env.PGDATABASE;
  assert.match(base || '', /^[a-z][a-z0-9_]*$/);
  assert.ok(!['postgres', 'template0', 'template1'].includes(base));
  const nombre = 'ensayo_precio_' + randomBytes(8).toString('hex');
  const control = new Client({ database: 'postgres' });
  await control.connect();
  try {
    await control.query(`CREATE DATABASE "${nombre}" TEMPLATE "${base}"`);
    const a = new Pool({ database: nombre, max: 1 });
    const b = new Pool({ database: nombre, max: 1 });
    try {
      const servicio = pool => new ModificacionPrecioService(new PostgresModificacionPrecioRepository(pool));
      const comprador = servicio(a);
      const proveedor = servicio(b);
      const proponer = (base, objetivo) => proveedor.proponer(id, trabajador, objetivo - base, 'Cambio de pieza', base);
      const fondo = async () => (await a.query(
        'SELECT precio_final, recibido, complemento_anticipo, comision_vigente, saldo_directo FROM arreglalo.v_fondo WHERE reserva_id=$1', [id],
      )).rows[0];
      const inicial = await comprador.consultar(id, cliente);
      assert.equal(inicial.pendiente, null);
      assert.equal((await fondo()).recibido, '50.00');
      if (inicial.precioVigente !== 20000) {
        const ajuste = await proponer(inicial.precioVigente, 20000);
        await comprador.decidir(id, ajuste.id, cliente, 'ACEPTADA', inicial.precioVigente);
      }
      assert.equal((await fondo()).precio_final, '200.00');
      const primera = await proponer(20000, 24000);
      assert.equal((await comprador.consultar(id, cliente)).pendiente.precioPropuesto, 24000);
      await assert.rejects(proponer(20000, 24000), /pendiente/);
      await assert.rejects(proveedor.decidir(id, primera.id, trabajador, 'ACEPTADA', 20000), /Solo el cliente/);
      await comprador.decidir(id, primera.id, cliente, 'RECHAZADA', 20000);
      assert.equal((await fondo()).precio_final, '200.00');
      console.log('OK rechazo: Bs 200, sin propuesta duplicada');
      const segunda = await proponer(20000, 24000);
      await comprador.decidir(id, segunda.id, cliente, 'ACEPTADA', 20000);
      assert.equal((await proveedor.consultar(id, trabajador)).precioVigente, 24000);
      const esperado = { precio_final: '240.00', recibido: '50.00', complemento_anticipo: '10.00',
        comision_vigente: '3.00', saldo_directo: '190.00' };
      assert.deepEqual(await fondo(), esperado);
      console.log('OK aceptación', esperado);
      const iniciar = pool => new PostgresInicioComplementoAnticipoRepository(pool).iniciar(id, cliente);
      await assert.rejects(new PostgresInicioComplementoAnticipoRepository(b).iniciar(id, trabajador), /no pertenece/);
      const tercera = await proponer(24000, 25000);
      await assert.rejects(iniciar(a), /No hay un complemento cobrable/);
      await comprador.decidir(id, tercera.id, cliente, 'RECHAZADA', 24000);
      console.log('OK permisos y bloqueo durante propuesta sin decidir');
      const resultados = await Promise.all([iniciar(a), iniciar(b)]);
      assert.equal(resultados[0].solicitudId, resultados[1].solicitudId);
      assert.ok(resultados.every(r => r.importeSolicitado === '10.00'));
      assert.deepEqual(await fondo(), esperado);
      console.log('OK dos solicitudes concurrentes reutilizan el mismo ID. Sin acreditación.');
    } finally {
      await Promise.all([a.end(), b.end()]);
      await control.query(`DROP DATABASE "${nombre}"`);
    }
  } finally {
    await control.end();
  }
}
ensayo().catch(error => { console.error(error.message, error.where || ''); process.exitCode = 1; });
