// Solo en PostgreSQL local con usuarios ficticios. Ninguna fila queda guardada.
require('dotenv/config');
const assert = require('node:assert/strict');
const { Client } = require('pg');

async function verificar() {
  const [cliente, admin] = process.argv.slice(2);
  assert.ok([cliente, admin].every(id => /^[1-9]\d*$/.test(id || '')));
  assert.ok(['127.0.0.1', '::1'].includes(process.env.PGHOST), 'Usar PostgreSQL local');
  const db = new Client();
  await db.connect();
  try {
    await db.query('BEGIN');
    const { rows: [fila] } = await db.query(
      "INSERT INTO arreglalo.queja_cliente(cliente_id,categoria,descripcion) VALUES ($1,'cuenta','Solicitud local de ayuda') RETURNING queja_id", [cliente]);
    const buscar = id => db.query(
      "SELECT modulo,recurso_id FROM arreglalo.notificacion WHERE usuario_id=$1 AND tipo='queja_cliente' AND recurso_id=$2",
      [id, fila.queja_id]);
    assert.deepEqual((await buscar(admin)).rows.map(r => r.modulo), ['quejas-clientes']);
    assert.equal((await buscar(cliente)).rowCount, 0);
    const responder = () => db.query(
      "UPDATE arreglalo.queja_cliente SET estado='cerrada', respuesta='Consulta resuelta', respondida_por_id=$1, respondida_en=now() WHERE queja_id=$2",
      [admin, fila.queja_id]);
    await responder();
    await responder();
    assert.deepEqual((await buscar(cliente)).rows.map(r => r.modulo), ['centro-ayuda']);
    await db.query('ROLLBACK');
    assert.equal((await buscar(cliente)).rowCount, 0);
    assert.equal((await buscar(admin)).rowCount, 0);
    console.log('OK destinatarios, respuesta sin duplicados y reversión.');
  } finally {
    await db.end();
  }
}
verificar().catch(error => { console.error(error.message); process.exitCode = 1; });
