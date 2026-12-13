import type { Pool } from 'pg';
import type { DevolucionRepository, EvidenciaDevolucion } from '../../CORE/devolucion/devolucion.repository';

async function administrador(pool: Pool, actorId: string): Promise<void> {
  const { rows: [row] } = await pool.query<{ permitido: boolean }>(
    `SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS permitido`, [actorId],
  );
  if (!row?.permitido) throw new Error('Se requiere un administrador activo.');
}
async function administradorOSuper(pool: Pool, actorId: string): Promise<{ administrador: boolean; superadministrador: boolean }> {
  const { rows: [row] } = await pool.query<{ administrador: boolean; superadministrador: boolean }>(
    `SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS administrador,
            arreglalo.tiene_rol($1::bigint, 'superadministrador') IS TRUE AS superadministrador`, [actorId],
  );
  if (!row?.administrador && !row?.superadministrador) throw new Error('Se requiere un rol administrativo activo.');
  return row;
}

function evidenciaSQL(evidencia: EvidenciaDevolucion | null) {
  return evidencia ? [evidencia.nombre, evidencia.mime, evidencia.contenido] : [null, null, null];
}

export class PostgresDevolucionRepository implements DevolucionRepository {
  constructor(private readonly pool: Pool) {}

  async registrarPlazosVencidos(): Promise<void> {
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      await cx.query(
        `WITH vencidas AS (
           UPDATE arreglalo.solicitud_devolucion
           SET estado='sin_respuesta', sin_respuesta_registrada_en=clock_timestamp()
           WHERE estado='esperando_trabajador' AND plazo_respuesta_hasta <= clock_timestamp()
           RETURNING devolucion_id
         )
         INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
         SELECT v.devolucion_id, NULL::bigint, 'sin_respuesta',
                'Venció el plazo de tres días hábiles sin respuesta del trabajador. Se registró automáticamente; Administración debe decidir con la evidencia disponible.'
         FROM vencidas v`,
      );
      await cx.query('COMMIT');
    } catch (error) { try { await cx.query('ROLLBACK'); } catch {} throw error; }
    finally { cx.release(); }
  }

  async solicitar(reservaId: string, clienteId: string, motivo: string, incidenteEn: Date | null, evidencia: EvidenciaDevolucion | null) {
    const [nombre, mime, contenido] = evidenciaSQL(evidencia);
    const { rows: [row] } = await this.pool.query(
      `WITH elegible AS (
         SELECT r.reserva_id, vc.cliente_id
         FROM arreglalo.reserva r JOIN arreglalo.v_contratacion vc USING (reserva_id)
         WHERE r.reserva_id = $1::bigint AND vc.cliente_id = $2::bigint
           AND vc.estado = 'en_ejecucion' AND arreglalo.tiene_rol($2::bigint, 'cliente')
         FOR UPDATE OF r
       ), nuevo AS (
         INSERT INTO arreglalo.solicitud_devolucion
           (reserva_id, cliente_id, motivo_cliente, incidente_en, evidencia_cliente_nombre, evidencia_cliente_mime, evidencia_cliente)
         SELECT reserva_id, cliente_id, $3, $4::timestamptz, $5, $6, $7::bytea FROM elegible
         RETURNING devolucion_id, reserva_id, estado, solicitada_en
       )
       INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
       SELECT devolucion_id, $2::bigint, 'solicitada', $3 FROM nuevo
       RETURNING devolucion_id::text AS "devolucionId", (SELECT reserva_id::text FROM nuevo) AS "reservaId",
                 (SELECT estado FROM nuevo) AS estado, (SELECT solicitada_en FROM nuevo) AS "solicitadaEn"`,
      [reservaId, clienteId, motivo, incidenteEn, nombre, mime, contenido],
    );
    if (!row) throw new Error('La reserva no está en curso o no corresponde al cliente.');
    return row;
  }

  async listarCliente(clienteId: string): Promise<unknown[]> {
    await this.registrarPlazosVencidos();
    const { rows } = await this.pool.query(
      `SELECT d.devolucion_id::text AS "devolucionId", d.reserva_id::text AS "reservaId", d.estado,
              d.motivo_cliente AS "motivoCliente", d.incidente_en AS "incidenteEn", d.solicitada_en AS "solicitadaEn",
              d.respuesta_solicitada_en AS "respuestaSolicitadaEn", d.plazo_respuesta_hasta AS "plazoRespuestaHasta",
              d.respuesta_registrada_en AS "respuestaRegistradaEn", d.sin_respuesta_registrada_en AS "sinRespuestaRegistradaEn",
              d.causal_determinada AS "causalDeterminada", d.regla_aplicada AS "reglaAplicada",
              d.importe_autorizado AS "importeAutorizado", d.motivo_decision AS "motivoDecision", d.decidida_en AS "decididaEn",
              d.devuelta_en AS "devueltaEn",
              COALESCE((SELECT jsonb_agg(jsonb_build_object('accion', h.accion, 'detalle', h.detalle, 'fecha', h.registrada_en)
                         ORDER BY h.registrada_en, h.historial_id)
                        FROM arreglalo.historial_solicitud_devolucion h WHERE h.devolucion_id=d.devolucion_id), '[]'::jsonb) AS historial
       FROM arreglalo.solicitud_devolucion d WHERE d.cliente_id=$1::bigint
       ORDER BY d.solicitada_en DESC, d.devolucion_id DESC`, [clienteId],
    );
    return rows;
  }

  async listarReservasElegibles(clienteId: string): Promise<unknown[]> {
    const { rows } = await this.pool.query(
      `SELECT vc.reserva_id::text AS "reservaId", vc.inicio_programado AS "inicioProgramado",
              COALESCE(pt.nombre, 'Trabajador #' || vc.trabajador_id::text) AS trabajador,
              COALESCE(s.descripcion, 'Servicio del hogar') AS servicio
       FROM arreglalo.v_contratacion vc
       LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id=vc.trabajador_id
       LEFT JOIN arreglalo.solicitud s ON s.solicitud_id=vc.solicitud_id
       WHERE vc.cliente_id=$1::bigint AND vc.estado='en_ejecucion'
         AND arreglalo.tiene_rol($1::bigint, 'cliente')
         AND NOT EXISTS (SELECT 1 FROM arreglalo.solicitud_devolucion d
                         WHERE d.reserva_id=vc.reserva_id AND d.estado IN ('solicitada','esperando_trabajador','respuesta_recibida','sin_respuesta','en_revision','escalada','aprobada'))
       ORDER BY vc.inicio_programado DESC`, [clienteId],
    );
    return rows;
  }

  async listarTrabajador(trabajadorId: string): Promise<unknown[]> {
    await this.registrarPlazosVencidos();
    const { rows } = await this.pool.query(
      `SELECT d.devolucion_id::text AS "devolucionId", d.reserva_id::text AS "reservaId",
              COALESCE(pc.nombre, 'Cliente #' || d.cliente_id::text) AS cliente, d.estado,
              d.motivo_cliente AS "motivoCliente", d.incidente_en AS "incidenteEn",
              d.solicitada_en AS "solicitadaEn", d.respuesta_solicitada_en AS "respuestaSolicitadaEn",
              d.plazo_respuesta_hasta AS "plazoRespuestaHasta", d.respuesta_trabajador AS "respuestaTrabajador",
              d.respuesta_registrada_en AS "respuestaRegistradaEn"
       FROM arreglalo.solicitud_devolucion d
       JOIN arreglalo.v_contratacion vc USING (reserva_id)
       LEFT JOIN arreglalo.perfil_usuario pc ON pc.usuario_id=d.cliente_id
       WHERE vc.trabajador_id=$1::bigint AND arreglalo.tiene_rol($1::bigint,'trabajador')
         AND d.estado IN ('esperando_trabajador','respuesta_recibida','sin_respuesta','en_revision','escalada')
       ORDER BY d.plazo_respuesta_hasta ASC NULLS LAST, d.solicitada_en DESC`, [trabajadorId],
    );
    return rows;
  }

  async listarAdministracion(actorId: string): Promise<unknown[]> {
    await administradorOSuper(this.pool, actorId);
    await this.registrarPlazosVencidos();
    const { rows } = await this.pool.query(
      `SELECT d.devolucion_id::text AS "devolucionId", d.reserva_id::text AS "reservaId", d.cliente_id::text AS "clienteId",
              COALESCE(pc.nombre, 'Cliente #' || d.cliente_id::text) AS cliente,
              COALESCE(pt.nombre, 'Trabajador #' || vc.trabajador_id::text) AS trabajador,
              vc.trabajador_id::text AS "trabajadorId", d.estado, d.motivo_cliente AS "motivoCliente",
              d.incidente_en AS "incidenteEn", d.solicitada_en AS "solicitadaEn",
              d.respuesta_solicitada_en AS "respuestaSolicitadaEn", d.plazo_respuesta_hasta AS "plazoRespuestaHasta",
              d.respuesta_trabajador AS "respuestaTrabajador", d.respuesta_registrada_en AS "respuestaRegistradaEn",
              d.sin_respuesta_registrada_en AS "sinRespuestaRegistradaEn", d.causal_determinada AS "causalDeterminada",
              d.regla_aplicada AS "reglaAplicada", d.importe_autorizado AS "importeAutorizado",
              d.motivo_decision AS "motivoDecision", d.decidida_en AS "decididaEn", d.solicitud_financiera_id::text AS "solicitudFinancieraId",
              COALESCE((SELECT jsonb_agg(jsonb_build_object('accion', h.accion, 'detalle', h.detalle, 'fecha', h.registrada_en)
                         ORDER BY h.registrada_en, h.historial_id)
                        FROM arreglalo.historial_solicitud_devolucion h WHERE h.devolucion_id=d.devolucion_id), '[]'::jsonb) AS historial
       FROM arreglalo.solicitud_devolucion d
       JOIN arreglalo.v_contratacion vc USING (reserva_id)
       LEFT JOIN arreglalo.perfil_usuario pc ON pc.usuario_id=d.cliente_id
       LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id=vc.trabajador_id
       ORDER BY CASE WHEN d.estado IN ('solicitada','esperando_trabajador','respuesta_recibida','sin_respuesta','en_revision','escalada') THEN 0 ELSE 1 END,
                d.solicitada_en DESC, d.devolucion_id DESC`,
    );
    return rows;
  }

  async obtenerEvidencia(actorId: string, devolucionId: string, tipo: 'cliente' | 'trabajador'): Promise<EvidenciaDevolucion | null> {
    await administradorOSuper(this.pool, actorId);
    const query = tipo === 'cliente'
      ? `SELECT evidencia_cliente_nombre AS nombre, evidencia_cliente_mime AS mime, evidencia_cliente AS contenido
         FROM arreglalo.solicitud_devolucion WHERE devolucion_id=$1::bigint AND evidencia_cliente IS NOT NULL`
      : `SELECT e.archivo_nombre AS nombre, e.archivo_mime AS mime, e.archivo AS contenido
         FROM arreglalo.evidencia_respuesta_devolucion e
         WHERE e.devolucion_id=$1::bigint AND e.archivo IS NOT NULL
         ORDER BY e.registrada_en DESC, e.evidencia_id DESC LIMIT 1`;
    const { rows: [row] } = await this.pool.query<EvidenciaDevolucion>(query, [devolucionId]);
    return row ?? null;
  }

  async solicitarVersionTrabajador(actorId: string, devolucionId: string) {
    await administrador(this.pool, actorId);
    const { rows: [row] } = await this.pool.query(
      `WITH actualizado AS (
         UPDATE arreglalo.solicitud_devolucion d SET estado='esperando_trabajador'
         FROM arreglalo.v_contratacion vc
         WHERE d.devolucion_id=$1::bigint AND d.reserva_id=vc.reserva_id AND vc.trabajador_id=$2::bigint
           AND arreglalo.es_administrador($2::bigint) IS TRUE AND d.estado IN ('solicitada','en_revision')
         RETURNING d.devolucion_id, d.plazo_respuesta_hasta
       )
       INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
       SELECT devolucion_id, $2::bigint, 'respuesta_solicitada', 'Administración solicita al trabajador su versión y evidencia. Plazo: 3 días hábiles.' FROM actualizado
       RETURNING devolucion_id::text AS "devolucionId", (SELECT plazo_respuesta_hasta FROM actualizado) AS "plazoRespuestaHasta"`,
      [devolucionId, actorId],
    );
    if (!row) throw new Error('No se pudo solicitar la versión del trabajador para este caso.');
    return row;
  }

  async responderTrabajador(actorId: string, devolucionId: string, declaracion: string, evidencia: EvidenciaDevolucion | null) {
    const [nombre, mime, contenido] = evidenciaSQL(evidencia);
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      const { rows: [caso] } = await cx.query<{ id: string; reservaId: string }>(
        `SELECT d.devolucion_id::text AS id, d.reserva_id::text AS "reservaId"
         FROM arreglalo.solicitud_devolucion d JOIN arreglalo.v_contratacion vc USING (reserva_id)
         WHERE d.devolucion_id=$1::bigint AND vc.trabajador_id=$2::bigint
           AND arreglalo.tiene_rol($2::bigint, 'trabajador') AND d.estado='esperando_trabajador'
           AND d.plazo_respuesta_hasta >= clock_timestamp()
         FOR UPDATE OF d`, [devolucionId, actorId],
      );
      if (!caso) throw new Error('El plazo venció o este caso no corresponde a tu cuenta.');
      await cx.query(
        `INSERT INTO arreglalo.evidencia_respuesta_devolucion
           (devolucion_id, trabajador_id, declaracion, archivo_nombre, archivo_mime, archivo)
         VALUES ($1::bigint, $2::bigint, $3, $4, $5, $6::bytea)`,
        [devolucionId, actorId, declaracion, nombre, mime, contenido],
      );
      await cx.query(
        `UPDATE arreglalo.solicitud_devolucion SET estado='respuesta_recibida', respuesta_trabajador=$2,
           respuesta_registrada_en=clock_timestamp() WHERE devolucion_id=$1::bigint`, [devolucionId, declaracion],
      );
      await cx.query(
        `INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
         VALUES ($1::bigint, $2::bigint, 'respuesta_trabajador', 'El trabajador envió su versión y evidencia.')`, [devolucionId, actorId],
      );
      await cx.query('COMMIT');
      return { devolucionId, estado: 'respuesta_recibida' };
    } catch (error) { await cx.query('ROLLBACK'); throw error; }
    finally { cx.release(); }
  }

  async registrarSinRespuesta(actorId: string, devolucionId: string) {
    await administrador(this.pool, actorId);
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      const { rows: [row] } = await cx.query<{ id: string }>(
        `UPDATE arreglalo.solicitud_devolucion SET estado='sin_respuesta', sin_respuesta_registrada_en=clock_timestamp()
         WHERE devolucion_id=$1::bigint AND estado='esperando_trabajador' AND plazo_respuesta_hasta <= clock_timestamp()
         RETURNING devolucion_id::text AS id`, [devolucionId],
      );
      if (!row) throw new Error('El plazo todavía no venció o el caso ya avanzó.');
      await cx.query(
        `INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
         VALUES ($1::bigint, $2::bigint, 'sin_respuesta', 'Venció el plazo de tres días hábiles sin respuesta del trabajador. El caso sigue a decisión administrativa.')`,
        [devolucionId, actorId],
      );
      await cx.query('COMMIT');
      return { devolucionId, estado: 'sin_respuesta' };
    } catch (error) { await cx.query('ROLLBACK'); throw error; }
    finally { cx.release(); }
  }

  async resolver(actorId: string, devolucionId: string, causal: string, regla: string, importe: number, motivo: string, escalar: boolean) {
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      const { rows: [roles] } = await cx.query<{ administrador: boolean; superadministrador: boolean }>(
        `SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS administrador,
                arreglalo.tiene_rol($1::bigint, 'superadministrador') IS TRUE AS superadministrador`, [actorId],
      );
      if (!roles?.administrador && !roles?.superadministrador) throw new Error('Se requiere un rol administrativo activo.');
      const { rows: [caso] } = await cx.query<{ reservaId: string; clienteId: string; estado: string }>(
        `SELECT d.reserva_id::text AS "reservaId", d.cliente_id::text AS "clienteId", d.estado
         FROM arreglalo.solicitud_devolucion d JOIN arreglalo.reserva r USING (reserva_id)
         WHERE d.devolucion_id=$1::bigint AND r.estado='en_ejecucion'
           AND d.estado IN ('solicitada','respuesta_recibida','sin_respuesta','en_revision','escalada')
         FOR UPDATE OF d,r`, [devolucionId],
      );
      if (!caso) throw new Error('El caso ya se resolvió o la reserva no está en curso.');
      if (escalar && !roles.administrador) throw new Error('Solo Administración puede escalar el caso a Superadministración.');
      if (caso.estado === 'escalada' && !roles.superadministrador) throw new Error('El caso escalado debe resolverse con Superadministración.');
      if (caso.estado !== 'escalada' && !roles.administrador) throw new Error('Superadministración solo puede resolver casos escalados.');
      let solicitudId: string | null = null;
      if (importe > 0 && !escalar) {
        const { rows: [financiera] } = await cx.query<{ id: string }>(
          `INSERT INTO arreglalo.solicitud_financiera (reserva_id, tipo, importe_solicitado, solicitante_id)
           VALUES ($1::bigint, 'reembolso', $2::numeric, $3::bigint)
           RETURNING solicitud_financiera_id::text AS id`, [caso.reservaId, importe.toFixed(2), caso.clienteId],
        );
        solicitudId = financiera.id;
      }
      const estado = escalar ? 'escalada' : importe > 0 ? 'aprobada' : 'rechazada';
      await cx.query(
        `UPDATE arreglalo.solicitud_devolucion SET estado=$2, causal_determinada=$3, regla_aplicada=$4,
           importe_autorizado=$5::numeric, motivo_decision=$6, responsable_id=$7::bigint,
           decidida_en=clock_timestamp(), solicitud_financiera_id=$8::bigint
         WHERE devolucion_id=$1::bigint`,
        [devolucionId, estado, causal, regla, importe, motivo, actorId, solicitudId],
      );
      await cx.query(
        `INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
         VALUES ($1::bigint, $2::bigint, $3, $4)`,
        [devolucionId, actorId, escalar ? 'escalada' : 'decision_registrada', `${causal}. ${regla}. Bs ${importe.toFixed(2)}. ${motivo}`],
      );
      await cx.query('COMMIT');
      return { devolucionId, estado, solicitudFinancieraId: solicitudId };
    } catch (error) { await cx.query('ROLLBACK'); throw error; }
    finally { cx.release(); }
  }

  async registrarDevolucionEjecutada(actorId: string, devolucionId: string, evidencia: EvidenciaDevolucion) {
    await administrador(this.pool, actorId);
    const cx = await this.pool.connect();
    try {
      await cx.query('BEGIN');
      const [nombre, mime, contenido] = evidenciaSQL(evidencia);
      const { rows: [row] } = await cx.query(
        `UPDATE arreglalo.solicitud_devolucion d SET estado='devuelta', comprobante_devolucion_nombre=$3,
           comprobante_devolucion_mime=$4, comprobante_devolucion=$5::bytea, devuelta_en=clock_timestamp()
         WHERE d.devolucion_id=$1::bigint AND d.estado='aprobada' AND d.importe_autorizado > 0
           AND EXISTS (SELECT 1 FROM arreglalo.movimiento_financiero m
             WHERE m.solicitud_financiera_id=d.solicitud_financiera_id AND m.estado='confirmado')
         RETURNING d.devolucion_id::text AS id`, [devolucionId, actorId, nombre, mime, contenido],
      );
      if (!row) throw new Error('No hay un reembolso aprobado y ejecutado al que adjuntar este comprobante.');
      await cx.query(
        `INSERT INTO arreglalo.historial_solicitud_devolucion (devolucion_id, actor_id, accion, detalle)
         VALUES ($1::bigint, $2::bigint, 'comprobante_devolucion', 'Se adjuntó el comprobante de devolución ejecutada.')`, [devolucionId, actorId],
      );
      await cx.query('COMMIT');
      return { devolucionId, estado: 'devuelta' };
    } catch (error) { await cx.query('ROLLBACK'); throw error; }
    finally { cx.release(); }
  }
}
