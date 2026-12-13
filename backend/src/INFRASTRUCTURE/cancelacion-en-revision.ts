import type { Pool, PoolClient } from 'pg';

export async function instalada(db: Pool | PoolClient): Promise<boolean> {
  const { rows } = await db.query("SELECT to_regclass('arreglalo.cancelacion_en_revision') IS NOT NULL AS activa");
  return rows[0].activa;
}

export async function consultarCaso(pool: Pool, reservaId: string, actorId: string, motivo?: string) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    if (!(await instalada(db))) {
      if (motivo) throw new Error('La conciliación no está disponible. Actualiza el sistema.');
      await db.query('COMMIT');
      return null;
    }
    const acceso = await db.query(
      `SELECT r.reserva_id FROM arreglalo.reserva r JOIN arreglalo.v_contratacion vc USING(reserva_id)
       WHERE r.reserva_id=$1 AND ((vc.cliente_id=$2 AND arreglalo.tiene_rol($2,'cliente'))
          OR (vc.trabajador_id=$2 AND arreglalo.tiene_rol($2,'trabajador'))) FOR UPDATE OF r`, [reservaId, actorId]);
    if (!acceso.rowCount) throw new Error('No se encontró la reserva.');
    const { rows: [actual] } = await db.query(
      `SELECT c.resultado, c.solicitada_en AS "solicitadaEn", l.reembolso_debido AS reembolso
       FROM arreglalo.cancelacion_en_revision c
       LEFT JOIN arreglalo.v_liquidacion_cancelacion l USING(reserva_id)
       WHERE c.reserva_id=$1`, [reservaId]);
    if (actual) {
      await db.query('COMMIT');
      return actual;
    }
    const { rows: [pendiente] } = await db.query(
      `SELECT d.declaracion_id FROM arreglalo.declaracion_anticipo d
       JOIN arreglalo.solicitud_financiera sf USING(solicitud_financiera_id)
       JOIN arreglalo.reserva r USING(reserva_id)
       WHERE sf.reserva_id=$1 AND sf.tipo='anticipo' AND r.estado='pendiente_anticipo'
         AND d.estado='pendiente' FOR UPDATE OF d`, [reservaId]);
    if (motivo && !pendiente) throw new Error('El anticipo cambió. Actualiza la reserva antes de cancelar.');
    if (motivo) {
      const { rows } = await db.query(
        `INSERT INTO arreglalo.cancelacion_en_revision(reserva_id,declaracion_id,actor_id,motivo)
         VALUES ($1,$2,$3,$4) RETURNING solicitada_en AS "solicitadaEn", resultado`,
        [reservaId, pendiente.declaracion_id, actorId, motivo]);
      await db.query('COMMIT');
      return rows[0];
    }
    await db.query('COMMIT');
    return pendiente ? { disponible: true } : null;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally { db.release(); }
}

// Ejecutar después del bloqueo de la reserva, antes de cambiar el movimiento.
export async function conciliarCaso(db: PoolClient, declaracion: string, admin: string, abono: boolean, esperado: boolean) {
  if (!(await instalada(db))) {
    if (esperado) throw new Error('La conciliación cambió. Actualiza la bandeja.');
    return null;
  }
  const { rows: [caso] } = await db.query(
    'SELECT actor_id, motivo FROM arreglalo.cancelacion_en_revision WHERE declaracion_id=$1 AND resultado IS NULL FOR UPDATE',
    [declaracion]);
  if (Boolean(caso) !== esperado) throw new Error('La cancelación cambió. Actualiza la bandeja antes de decidir.');
  if (caso) {
    await db.query(`UPDATE arreglalo.cancelacion_en_revision SET resultado=$2, administrador_id=$3, resuelta_en=clock_timestamp()
      WHERE declaracion_id=$1`, [declaracion, abono ? 'con_abono' : 'sin_abono', admin]);
  }
  return caso;
}

export async function liquidarCaso(db: PoolClient, reserva: string, caso: { actor_id: string; motivo: string }) {
  const { rows: [c] } = await db.query(
    `INSERT INTO arreglalo.cancelacion(reserva_id,actor_id,causal_declarada,motivo)
     VALUES ($1,$2,'cliente_anticipada',$3) RETURNING cancelacion_id`, [reserva, caso.actor_id, caso.motivo]);
  const { rows: [liquidacion] } = await db.query(
    `SELECT reembolso_debido, compensacion_trabajador FROM arreglalo.v_liquidacion_cancelacion
     WHERE cancelacion_id=$1`, [c.cancelacion_id]);
  for (const [tipo, importe] of [['reembolso', liquidacion.reembolso_debido],
    ['compensacion_trabajador', liquidacion.compensacion_trabajador]]) {
    if (Number(importe) <= 0) continue;
    const { rows: [s] } = await db.query(
      `INSERT INTO arreglalo.solicitud_financiera(reserva_id,tipo,importe_solicitado,solicitante_id)
       VALUES ($1,$2,$3,$4) RETURNING solicitud_financiera_id`, [reserva, tipo, importe, caso.actor_id]);
    if (tipo === 'reembolso') {
      await db.query('INSERT INTO arreglalo.reembolso_cancelacion(solicitud_financiera_id,cancelacion_id) VALUES ($1,$2)',
        [s.solicitud_financiera_id, c.cancelacion_id]);
    }
  }
}
