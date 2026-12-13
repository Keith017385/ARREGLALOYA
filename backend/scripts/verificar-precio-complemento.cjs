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
    const a = new Pool({ database: nombre, max: 2 });
    const b = new Pool({ database: nombre, max: 2 });
    try {
      if (process.argv.includes('--cancelacion')) {
        await require('./ensayo-cancelacion.cjs')(a, b, cliente, trabajador, process.argv[5]);
        return;
      }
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
      if (process.argv.includes('--http')) {
        await require('./ensayo-http-complemento.cjs')(nombre, id);
        assert.equal(Number((await fondo()).saldo_directo), 0);
        return;
      }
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
      const { PostgresAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-anticipo.repository');
      const repo = new PostgresAnticipoRepository(a);
      const otro = new PostgresAnticipoRepository(b);
      const admin = process.argv[5];
      assert.match(admin || '', /^[1-9]\d*$/);
      const solicitud = resultados[0].solicitudId;
      const datos = { comprobante: { nombre: 'ensayo.pdf', mime: 'application/pdf', contenido: Buffer.from('%PDF-1.4\n% Prueba\n%%EOF') } };
      const adjuntar = r => r.declararComplemento(id, solicitud, cliente, datos);
      await assert.rejects(repo.declararComplemento(id, solicitud, trabajador, datos), /No se encontró/);
      const envios = await Promise.allSettled([adjuntar(repo), adjuntar(otro)]);
      const exitos = envios.filter(e => e.status === 'fulfilled');
      if (!exitos.length) throw envios[0].reason;
      assert.equal(exitos.length, 1);
      assert.match(envios.find(e => e.status === 'rejected').reason.message, /en revisión/);
      const buscar = async () => (await repo.listarPendientes(admin)).find(x => x.reservaId === id && x.tipo === 'complemento_anticipo');
      const { PostgresComplementoAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-complemento-anticipo.repository');
      const consulta = new PostgresComplementoAnticipoRepository(a);
      assert.equal(await consulta.consultar(id, trabajador), null);
      assert.equal((await consulta.consultar(id, cliente)).estadoComprobante, 'pendiente');
      const primeraRevision = await buscar();
      assert.equal(primeraRevision.importe, '10.00');
      await assert.rejects(proponer(24000, 25000), /en revisión/);
      await repo.resolver(admin, primeraRevision.id, 'rechazada', 'Comprobante ilegible', null, null);
      assert.deepEqual(await fondo(), esperado);
      assert.equal((await consulta.consultar(id, cliente)).motivoRechazo, 'Comprobante ilegible');
      await adjuntar(repo);
      const revision = await buscar();
      assert.notEqual(revision.id, primeraRevision.id);
      const acreditar = (r, actor) => r.resolver(actor, revision.id, 'acreditada', 'Verificado', 'DEMO-10', new Date());
      for (const actor of [cliente, trabajador]) await assert.rejects(acreditar(repo, actor), /administrador/);
      const decisiones = await Promise.allSettled([acreditar(repo, admin), acreditar(otro, admin)]);
      if (decisiones.every(e => e.status === 'rejected')) throw decisiones[0].reason;
      assert.equal(decisiones.filter(e => e.status === 'fulfilled').length, 1);
      assert.match(decisiones.find(e => e.status === 'rejected').reason.message, /ya fue resuelta/);
      const final = await fondo();
      assert.equal(Number(final.complemento_anticipo), 0);
      assert.deepEqual(final, { ...esperado, recibido: '60.00', complemento_anticipo: final.complemento_anticipo, saldo_directo: '180.00' });
      assert.equal((await consulta.consultar(id, cliente)).estadoComprobante, 'acreditada');
      assert.equal((await comprador.consultar(id, cliente)).enEjecucion, true);
      assert.equal(await buscar(), undefined);
      assert.equal((await repo.historial(admin)).filter(e => e.declaracionId === revision.id && e.accion === 'acreditada').length, 1);
      await assert.rejects(iniciar(a), /No hay un complemento/);
      console.log('OK rechazo, reenvío, roles y acreditación única. Bs 60 recibidos, comisión 3, saldo 180, en ejecución.');
    } finally {
      await Promise.all([a.end(), b.end()]);
      await control.query(`DROP DATABASE "${nombre}"`);
    }
  } finally {
    await control.end();
  }
}
ensayo().catch(error => { console.error(error.message, error.where || ''); process.exitCode = 1; });
