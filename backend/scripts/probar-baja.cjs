const assert=require('node:assert/strict');
const {BajaRepository}=require('./dist/INFRASTRUCTURE/baja.repository');
const {hashSync}=require('bcryptjs');
async function probar(c) {
  const q=async(sql,p)=>(await c.query(sql,p)).rows;
  const proxy={
    query:(s,p)=>c.query(({BEGIN:'SAVEPOINT op',COMMIT:'RELEASE SAVEPOINT op',ROLLBACK:'ROLLBACK TO SAVEPOINT op'})[s]||s,p),
    release(){}
  };
  const repo=new BajaRepository({pool:{connect:async()=>proxy,query:proxy.query}});
  await q('BEGIN');
  try {
    const [{id}]=await q('INSERT INTO arreglalo.usuario DEFAULT VALUES RETURNING usuario_id id');
    await q("INSERT INTO arreglalo.usuario_rol(usuario_id,rol_id) SELECT $1,rol_id FROM arreglalo.rol WHERE codigo='trabajador'",[id]);
    await q("INSERT INTO arreglalo.trabajador(usuario_id,zona_id) SELECT $1,zona_id FROM arreglalo.zona LIMIT 1",[id]);
    await q("INSERT INTO arreglalo.cuenta_acceso VALUES($1,$2,$3)",[id,'baja'+id+'@example.invalid',hashSync('prueba',4)]);
    const estado=async()=> (await q("SELECT estado FROM arreglalo.usuario WHERE usuario_id=$1",[id]))[0].estado;
    await assert.rejects(repo.confirmar(id,'incorrecta'),{status:403});
    await q('SAVEPOINT privilegiada');
    await q("INSERT INTO arreglalo.usuario_rol(usuario_id,rol_id) SELECT $1,rol_id FROM arreglalo.rol WHERE codigo='administrador'",[id]);
    await assert.rejects(repo.confirmar(id,'prueba'),{status:403});
    await q('ROLLBACK TO SAVEPOINT privilegiada');
    await q('SAVEPOINT activa');
    await repo.confirmar(id,'prueba');
    assert.equal(await estado(),'eliminado');
    await q('ROLLBACK TO SAVEPOINT activa');
    await q("UPDATE arreglalo.usuario SET estado='suspendido_voluntario' WHERE usuario_id=$1",[id]);
    await q("INSERT INTO arreglalo.suspension_voluntaria(usuario_id,inicio) VALUES($1,now()-interval '719 hours')",[id]);
    await repo.revisarVencimiento(id);
    assert.equal(await estado(),'suspendido_voluntario');
    await q("UPDATE arreglalo.suspension_voluntaria SET inicio=now()-interval '720 hours' WHERE usuario_id=$1",[id]);
    assert.ok((await repo.vencidas()).includes(id));
    await q('SAVEPOINT vencida');
    for(const estadoActual of ['activo','suspendido_sancion']){
      await q('UPDATE arreglalo.usuario SET estado=$2 WHERE usuario_id=$1',[id,estadoActual]);
      await repo.revisarVencimiento(id);
      assert.equal(await estado(),estadoActual);
    }
    await q('ROLLBACK TO SAVEPOINT vencida');
    await repo.revisarVencimiento(id);
    await repo.revisarVencimiento(id);
    assert.equal(await estado(),'eliminado');
    assert.equal((await q('SELECT FROM arreglalo.cuenta_acceso WHERE usuario_id=$1',[id])).length,0);
    assert.equal((await q('SELECT FROM arreglalo.suspension_voluntaria WHERE usuario_id=$1 AND eliminada_en IS NOT NULL',[id])).length,1);
    console.log('OK baja manual, 719/720 horas, reactivación, sanción, credenciales e idempotencia');
  } finally {
    await q('ROLLBACK');
  }
}

require('dotenv/config');
const c = new (require('pg').Client)({connectionTimeoutMillis:5000});
c.connect().then(()=>probar(c)).catch(error=>{
  console.error(error.message);
  process.exitCode=1;
}).finally(()=>c.end());
