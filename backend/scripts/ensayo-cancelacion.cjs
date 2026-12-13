const assert = require('node:assert/strict');
const { PostgresAnticipoRepository } = require('../dist/INFRASTRUCTURE/postgres-anticipo.repository');
const { readFileSync } = require('node:fs');
const path = require('node:path');

module.exports = async function verificar(a, b, cliente, trabajador, admin) {
  const sql = readFileSync(path.join(__dirname, '../../database/19_cancelacion_anticipo_revision.sql'), 'utf8');
  await a.query(sql);
  await a.query(sql);
  const repo = new PostgresAnticipoRepository(a);
  const otro = new PostgresAnticipoRepository(b);
  const fila = async (sql, args) => (await a.query(sql, args)).rows[0];
  async function preparar(horas) {
    const { s } = await fila(`INSERT INTO arreglalo.solicitud(cliente_id,descripcion,ubicacion_servicio,zona_id)
      SELECT $1,'Caso de prueba de conciliación','Zona de prueba',zona_id FROM arreglalo.trabajador WHERE usuario_id=$2
      RETURNING solicitud_id AS s`, [cliente, trabajador]);
    await a.query(`INSERT INTO arreglalo.servicio_solicitado(solicitud_id,numero,categoria_id,descripcion)
      SELECT $1,1,categoria_id,'Prueba de servicio' FROM arreglalo.trabajador_categoria WHERE trabajador_id=$2 LIMIT 1`, [s, trabajador]);
    const { o } = await fila(`INSERT INTO arreglalo.oferta(solicitud_id,trabajador_id,estado)
      VALUES ($1,$2,'seleccionada') RETURNING oferta_id AS o`, [s, trabajador]);
    await a.query("UPDATE arreglalo.solicitud SET estado='seleccionada' WHERE solicitud_id=$1", [s]);
    const { v } = await fila(`INSERT INTO arreglalo.visita(oferta_id,programada_en,realizada_en,estado)
      VALUES ($1,now()-interval '1 hour',now(),'realizada') RETURNING visita_id AS v`, [o]);
    const { c } = await fila(`INSERT INTO arreglalo.cotizacion(visita_id,version,regla_id,mano_obra,materiales,transporte,vence_en)
      SELECT $1,1,regla_id,200,0,0,now()+interval '1 day' FROM arreglalo.regla_financiera ORDER BY regla_id DESC LIMIT 1
      RETURNING cotizacion_id AS c`, [v]);
    await a.query("INSERT INTO arreglalo.decision_cotizacion(cotizacion_id,actor_id,decision) VALUES ($1,$2,'aceptada')", [c, cliente]);
    const { id } = await fila("SELECT arreglalo.crear_reserva($1,$2,now()+$3*interval '1 hour') AS id", [cliente, c, horas]);
    await a.query("INSERT INTO arreglalo.solicitud_financiera(reserva_id,tipo,importe_solicitado,solicitante_id) VALUES ($1,'anticipo',50,$2)", [id, cliente]);
    await repo.declarar(id, cliente, { comprobante: { nombre: 'demo.pdf', mime: 'application/pdf', contenido: Buffer.from('%PDF-1.4 demo') } });
    const d = (await repo.listarPendientes(admin)).find(x => x.reservaId === id);
    return { id, d };
  }
  for (const [actor, horas, abono, reembolso] of [[cliente, 4, false, 0], [trabajador, 4, false, 0],
    [cliente, 4, true, 47.5], [cliente, 1, true, 0], [trabajador, 4, true, 50]]) {
    const { id, d } = await preparar(horas);
    const motivo = 'Solicitud ficticia de cancelación';
    await assert.rejects(repo.casoCancelacion(id, admin, motivo), /No se encontró/);
    const [x, y] = await Promise.all([repo.casoCancelacion(id, actor, motivo), otro.casoCancelacion(id, actor, motivo)]);
    assert.deepEqual(x.solicitadaEn, y.solicitadaEn);
    assert.equal((await repo.listarPendientes(admin)).find(p => p.id === d.id).cancelacion.actorId, actor);
    await assert.rejects(repo.resolver(admin, d.id, 'acreditada', '', 'DEMO', new Date()), /cancelación cambió/);
    await repo.resolver(admin, d.id, abono ? 'acreditada' : 'rechazada', 'Verificación de prueba',
      abono ? 'DEMO-' + id : null, abono ? new Date() : null, true);
    const fin = await fila(`SELECT r.estado,l.reembolso_debido,l.comision FROM arreglalo.reserva r
      JOIN arreglalo.v_liquidacion_cancelacion l USING(reserva_id) WHERE reserva_id=$1`, [id]);
    assert.equal(fin.estado, 'cancelada');
    assert.equal(Number(fin.reembolso_debido), reembolso);
    assert.equal(Number(fin.comision), abono && actor === cliente ? 2.5 : 0);
    console.log('E13 OK', actor === cliente ? 'cliente' : 'trabajador', horas, abono, reembolso);
  }
  for (const actor of [cliente, trabajador]) {
    const { id, d } = await preparar(4);
    const resultados = await Promise.allSettled([
      repo.casoCancelacion(id, actor, 'Solicitud simultánea de cancelación'),
      otro.resolver(admin, d.id, 'acreditada', '', 'CARRERA-' + id, new Date()),
    ]);
    assert.equal(resultados.filter(r => r.status === 'fulfilled').length, 1);
    const error = resultados.find(r => r.status === 'rejected').reason;
    assert.match(error.message, /cambió/);
    const fin = await fila(`SELECT r.estado, c.reserva_id IS NOT NULL AS caso FROM arreglalo.reserva r
      LEFT JOIN arreglalo.cancelacion_en_revision c USING(reserva_id) WHERE r.reserva_id=$1`, [id]);
    assert.equal(fin.estado, fin.caso ? 'pendiente_anticipo' : 'reservada');
    console.log('E13 concurrencia OK', fin.estado);
  }
};
