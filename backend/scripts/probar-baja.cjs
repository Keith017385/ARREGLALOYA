const assert=require('node:assert/strict');
const {BajaRepository}=require('../dist/INFRASTRUCTURE/baja.repository');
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
    const [{cliente}]=await q('INSERT INTO arreglalo.usuario DEFAULT VALUES RETURNING usuario_id cliente');
    await q("INSERT INTO arreglalo.usuario_rol SELECT $1,rol_id FROM arreglalo.rol WHERE codigo='cliente'",[cliente]);
    const [{categoria}]=await q('SELECT categoria_id categoria FROM arreglalo.categoria LIMIT 1');
    await q('INSERT INTO arreglalo.trabajador_categoria(trabajador_id,categoria_id) VALUES($1,$2)',[id,categoria]);
    const [{solicitud}]=await q(`INSERT INTO arreglalo.solicitud(cliente_id,descripcion,ubicacion_servicio,zona_id)
      SELECT $1,'Ensayo de baja','Centro',zona_id FROM arreglalo.trabajador WHERE usuario_id=$2
      RETURNING solicitud_id solicitud`,[cliente,id]);
    await q(`INSERT INTO arreglalo.servicio_solicitado(solicitud_id,numero,categoria_id,descripcion)
      VALUES($1,1,$2,'Prueba de visita')`,[solicitud,categoria]);
    const [{oferta}]=await q('INSERT INTO arreglalo.oferta(solicitud_id,trabajador_id) VALUES($1,$2) RETURNING oferta_id oferta',[solicitud,id]);
    await q("INSERT INTO arreglalo.visita(oferta_id,programada_en) VALUES($1,now()+interval '1 day')",[oferta]);
    async function comprobarAviso() {
      const [visita]=await q(`SELECT v.estado,o.estado AS oferta FROM arreglalo.visita v
        JOIN arreglalo.oferta o USING(oferta_id) WHERE oferta_id=$1`,[oferta]);
      assert.deepEqual(visita,{estado:'cancelada',oferta:'retirada'});
      const avisos=await q(`SELECT modulo FROM arreglalo.notificacion
        WHERE usuario_id=$1 AND tipo='baja_cuenta' AND recurso_id=$2`,[cliente,solicitud]);
      assert.deepEqual(avisos,[{modulo:'solicitud'}]);
    }
    await q('SAVEPOINT privilegiada');
    await q("INSERT INTO arreglalo.usuario_rol(usuario_id,rol_id) SELECT $1,rol_id FROM arreglalo.rol WHERE codigo='administrador'",[id]);
    await assert.rejects(repo.confirmar(id,'prueba'),{status:403});
    await q('ROLLBACK TO SAVEPOINT privilegiada');
    await q('SAVEPOINT activa');
    await repo.confirmar(id,'prueba');
    assert.equal(await estado(),'eliminado');
    await comprobarAviso();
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
    await comprobarAviso();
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
