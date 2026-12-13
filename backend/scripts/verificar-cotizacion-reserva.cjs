require('dotenv/config');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Client, Pool } = require('pg');
const { PostgresCotizacionesRepository } = require('../dist/INFRASTRUCTURE/postgres-cotizaciones.repository');
const { PostgresReservaInicialRepository } = require('../dist/INFRASTRUCTURE/postgres-reserva-inicial.repository');

async function ensayo() {
  const [id, cliente, trabajador] = process.argv.slice(2);
  assert.ok([id, cliente, trabajador].every(x => /^[1-9]\d*$/.test(x || '')));
  assert.ok(['127.0.0.1', '::1'].includes(process.env.PGHOST), 'Usar una copia local sin conexiones activas');
  const base = process.env.PGDATABASE;
  assert.match(base || '', /^[a-z][a-z0-9_]*$/);
  assert.ok(!['postgres', 'template0', 'template1'].includes(base));
  const nombre = 'ensayo_oferta_' + randomBytes(8).toString('hex');
  const control = new Client({ database: 'postgres' });
  await control.connect();
  try {
    await control.query(`CREATE DATABASE "${nombre}" TEMPLATE "${base}"`);
    const a = new Pool({ database: nombre, max: 2 });
    const b = new Pool({ database: nombre, max: 2 });
    try {
      // El id de referencia aporta la zona y la regla de una cotización local.
      const crear = async (sql, params) => (await a.query(sql,params)).rows[0].id;
      const solicitud = await crear(`INSERT INTO arreglalo.solicitud
        (cliente_id,descripcion,ubicacion_servicio,zona_id,urgente,estado)
        SELECT $1,'Prueba de cotización y reserva','Zona ficticia',s.zona_id,false,'publicada'
        FROM arreglalo.cotizacion c JOIN arreglalo.visita v USING(visita_id)
        JOIN arreglalo.oferta o USING(oferta_id) JOIN arreglalo.solicitud s USING(solicitud_id)
        WHERE c.cotizacion_id=$2 RETURNING solicitud_id::text id`,[cliente,id]);
      await a.query(`INSERT INTO arreglalo.servicio_solicitado(solicitud_id,numero,categoria_id,descripcion)
        SELECT $1,1,categoria_id,'Servicio de prueba' FROM arreglalo.trabajador_categoria
        WHERE trabajador_id=$2 ORDER BY categoria_id LIMIT 1`,[solicitud,trabajador]);
      const oferta = await crear(`INSERT INTO arreglalo.oferta(solicitud_id,trabajador_id,estado)
        VALUES ($1,$2,'presentada') RETURNING oferta_id::text id`,[solicitud,trabajador]);
      const visita = await crear(`INSERT INTO arreglalo.visita(oferta_id,programada_en,realizada_en,estado)
        VALUES ($1,now()-interval '1 hour',now(),'realizada') RETURNING visita_id::text id`,[oferta]);
      const cotizacion = await crear(`INSERT INTO arreglalo.cotizacion
        (visita_id,version,regla_id,mano_obra,materiales,transporte,emitida_en,vence_en)
        SELECT $1,1,regla_id,150,40,10,now(),now()+interval '1 day'
        FROM arreglalo.cotizacion WHERE cotizacion_id=$2 RETURNING cotizacion_id::text id`,[visita,id]);
      const repo = new PostgresCotizacionesRepository({pool:a});
      const reserva = new PostgresReservaInicialRepository({pool:b});
      assert.equal(await repo.listar(trabajador,solicitud),null);
      assert.equal(await reserva.consultar(cliente,cotizacion),null);
      assert.equal((await repo.listar(cliente,solicitud))[0].disponible,true);
      await a.query("UPDATE arreglalo.usuario SET estado='suspendido_voluntario' WHERE usuario_id=$1",[trabajador]);
      assert.equal((await repo.listar(cliente,solicitud))[0].disponible,false);
      assert.equal(await repo.decidir(cliente,solicitud,cotizacion,'aceptada'),'no-disponible');
      await a.query("UPDATE arreglalo.usuario SET estado='activo' WHERE usuario_id=$1",[trabajador]);
      const decidir = () => repo.decidir(cliente,solicitud,cotizacion,'aceptada');
      assert.deepEqual((await Promise.all([decidir(),decidir()])).sort(),['no-disponible','registrada']);
      assert.equal((await repo.listar(cliente,solicitud))[0].disponible,false);
      const programar = () => reserva.crear(cliente,cotizacion,new Date(Date.now()+86400000));
      const [uno,dos] = await Promise.all([programar(),programar()]);
      assert.ok(uno.reservaId);
      assert.equal(uno.reservaId,dos.reservaId);
      assert.equal(uno.precio,'200.00');
      assert.equal(uno.estado,'pendiente_anticipo');
      assert.equal((await a.query("SELECT count(*) FROM arreglalo.solicitud_financiera WHERE reserva_id=$1 AND tipo='anticipo'",[uno.reservaId])).rows[0].count,'1');
      console.log('OK acceso, aceptación concurrente, reserva única y anticipo de Bs',uno.anticipo);
    } finally {
      await Promise.all([a.end(), b.end()]);
      await control.query(`DROP DATABASE "${nombre}"`);
    }
  } finally {
    await control.end();
  }
}
ensayo().catch(error => { console.error(error.message, error.where || ''); process.exitCode = 1; });
