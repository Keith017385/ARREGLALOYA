import { calificacionesReserva } from './calificaciones-reserva.sql';
import { consultarCaso, conciliarCaso, liquidarCaso, instalada } from './cancelacion-en-revision';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type {
  AnticipoPendiente,
  AnticipoRepository,
  ComprobanteAnticipo,
  DatosPagoAnticipo,
  EventoHistorialAnticipo,
  ProcesoAnticipo,
} from '../CORE/anticipo.repository';

async function comprobarAdministrador(conexion: Pool | PoolClient, actorId: string): Promise<void> {
  const { rows: [fila] } = await conexion.query<{ autorizado: boolean }>(
    'SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS autorizado',
    [actorId],
  );
  if (!fila?.autorizado) throw new Error('Se requiere un administrador activo.');
}

async function revertir(conexion: PoolClient): Promise<boolean> {
  try { await conexion.query('ROLLBACK'); return false; } catch { return true; }
}

export class PostgresAnticipoRepository implements AnticipoRepository {
  constructor(private readonly pool: Pool) {}

  casoCancelacion(reservaId: string, actorId: string, motivo?: string) {
    return consultarCaso(this.pool, reservaId, actorId, motivo);
  }

  async consultar(reservaId: string, actorId: string): Promise<ProcesoAnticipo | null> {
    const { rows: [fila] } = await this.pool.query<ProcesoAnticipo>(
      `
      SELECT vc.reserva_id::text AS "reservaId",
             vc.estado AS "estadoReserva",
             sf.importe_solicitado::numeric::text AS importe,
             COALESCE(pt.nombre, 'Trabajador #' || vc.trabajador_id::text) AS "trabajadorNombre",
             pt.telefono AS "trabajadorTelefono",
             EXISTS (
               SELECT 1 FROM arreglalo.movimiento_financiero m
               WHERE m.solicitud_financiera_id = sf.solicitud_financiera_id
                 AND m.estado = 'confirmado'
             ) AS "pagoAcreditado",
             CASE WHEN da.declaracion_id IS NULL THEN NULL ELSE jsonb_build_object(
               'id', da.declaracion_id::text,
               'estado', da.estado,
               'referencia', da.referencia,
               'fechaTransferencia', da.fecha_transferencia,
               'solicitadaEn', da.solicitada_en,
               'motivoRevision', da.motivo_revision
             ) END AS declaracion
      FROM arreglalo.solicitud_financiera sf
      JOIN arreglalo.v_contratacion vc USING (reserva_id)
      LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id = vc.trabajador_id
      LEFT JOIN LATERAL (
        SELECT d.declaracion_id, d.estado, d.referencia, d.fecha_transferencia,
               d.solicitada_en, d.motivo_revision
        FROM arreglalo.declaracion_anticipo d
        WHERE d.solicitud_financiera_id = sf.solicitud_financiera_id
        ORDER BY d.solicitada_en DESC, d.declaracion_id DESC
        LIMIT 1
      ) da ON TRUE
      WHERE sf.reserva_id = $1::bigint
        AND sf.tipo = 'anticipo'
        AND vc.cliente_id = $2::bigint
      ORDER BY sf.solicitud_financiera_id DESC
      LIMIT 1
      `,
      [reservaId, actorId],
    );
    return fila ?? null;
  }

  async listarPropias(actorId: string): Promise<ProcesoAnticipo[]> {
    const { rows } = await this.pool.query<ProcesoAnticipo>(
      `
      SELECT vc.reserva_id::text AS "reservaId",
             ${calificacionesReserva('vc')},
             vc.estado AS "estadoReserva",
             sf.importe_solicitado::numeric::text AS importe,
             EXISTS (
               SELECT 1 FROM arreglalo.movimiento_financiero m
               WHERE m.solicitud_financiera_id = sf.solicitud_financiera_id
                 AND m.estado = 'confirmado'
             ) AS "pagoAcreditado",
             CASE WHEN da.declaracion_id IS NULL THEN NULL ELSE jsonb_build_object(
               'id', da.declaracion_id::text,
               'estado', da.estado,
               'referencia', da.referencia,
               'fechaTransferencia', da.fecha_transferencia,
               'solicitadaEn', da.solicitada_en,
               'motivoRevision', da.motivo_revision
             ) END AS declaracion
      FROM arreglalo.solicitud_financiera sf
      JOIN arreglalo.v_contratacion vc USING (reserva_id)
      LEFT JOIN LATERAL (
        SELECT d.declaracion_id, d.estado, d.referencia, d.fecha_transferencia,
               d.solicitada_en, d.motivo_revision
        FROM arreglalo.declaracion_anticipo d
        WHERE d.solicitud_financiera_id = sf.solicitud_financiera_id
        ORDER BY d.solicitada_en DESC, d.declaracion_id DESC
        LIMIT 1
      ) da ON TRUE
      WHERE sf.tipo = 'anticipo' AND vc.cliente_id = $1::bigint
      ORDER BY sf.solicitada_en DESC, sf.solicitud_financiera_id DESC
      `,
      [actorId],
    );
    return rows;
  }

  async declarar(reservaId: string, actorId: string, datos: DatosPagoAnticipo): Promise<ProcesoAnticipo> {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      const { rows: [financiera] } = await cliente.query<{
        solicitudId: string;
        importe: string;
        estadoReserva: string;
      }>(
        `
        SELECT sf.solicitud_financiera_id::text AS "solicitudId",
               sf.importe_solicitado::numeric::text AS importe,
               vc.estado AS "estadoReserva"
        FROM arreglalo.solicitud_financiera sf
        JOIN arreglalo.v_contratacion vc USING (reserva_id)
        WHERE sf.reserva_id = $1::bigint
          AND sf.tipo = 'anticipo'
          AND vc.cliente_id = $2::bigint
        ORDER BY sf.solicitud_financiera_id DESC
        LIMIT 1
        FOR UPDATE OF sf
        `,
        [reservaId, actorId],
      );
      if (!financiera) throw new Error('No se encontró el anticipo de esta reserva.');
      if (financiera.estadoReserva !== 'pendiente_anticipo') {
        throw new Error('La reserva ya no está esperando el anticipo. Actualiza el proceso para ver su estado.');
      }

      const { rowCount: pendientes } = await cliente.query(
        `SELECT 1 FROM arreglalo.declaracion_anticipo
         WHERE solicitud_financiera_id = $1::bigint AND estado = 'pendiente'`,
        [financiera.solicitudId],
      );
      if (pendientes) throw new Error('Ya existe un comprobante pendiente de revisión para este anticipo.');

      await this.registrarComprobante(cliente, financiera, actorId, datos);
      await cliente.query('COMMIT');
      const proceso = await this.consultar(reservaId, actorId);
      if (!proceso) throw new Error('No se pudo volver a consultar la reserva.');
      return proceso;
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }

  async declararComplemento(reservaId: string, solicitudId: string, actorId: string, datos: DatosPagoAnticipo) {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      // El cambio de precio y la solicitud de complemento bloquean la misma reserva.
      const reserva = await cliente.query(
        `SELECT r.reserva_id FROM arreglalo.reserva r
         JOIN arreglalo.v_contratacion vc USING (reserva_id)
         WHERE r.reserva_id = $1 AND vc.cliente_id = $2 FOR UPDATE OF r`, [reservaId, actorId],
      );
      if (!reserva.rowCount) throw new Error('No se encontró el anticipo de esta reserva.');
      const { rows: [financiera] } = await cliente.query<{ solicitudId: string; importe: string }>(
        `SELECT sf.solicitud_financiera_id::text AS "solicitudId", sf.importe_solicitado::text AS importe
         FROM arreglalo.solicitud_financiera sf
         JOIN arreglalo.reserva r USING (reserva_id)
         JOIN arreglalo.v_fondo f USING (reserva_id)
         WHERE sf.reserva_id = $1 AND sf.solicitud_financiera_id = $2
           AND sf.solicitante_id = $3 AND sf.tipo = 'complemento_anticipo'
           AND r.estado IN ('reservada', 'en_ejecucion')
           AND f.complemento_anticipo > 0 AND sf.importe_solicitado = f.complemento_anticipo
           AND NOT EXISTS (
             SELECT 1 FROM arreglalo.modificacion_precio p
             WHERE p.reserva_id = sf.reserva_id AND NOT EXISTS (
               SELECT 1 FROM arreglalo.decision_modificacion d WHERE d.modificacion_id = p.modificacion_id
             )
           )
           AND NOT EXISTS (
             SELECT 1 FROM arreglalo.solicitud_financiera otra
             JOIN arreglalo.movimiento_financiero m USING (solicitud_financiera_id)
             WHERE otra.reserva_id = sf.reserva_id AND otra.tipo IN ('anticipo', 'complemento_anticipo')
               AND (m.estado IN ('iniciado','incierto') OR
                    (otra.solicitud_financiera_id = sf.solicitud_financiera_id AND m.estado <> 'fallido'))
           )
         FOR UPDATE OF sf`, [reservaId, solicitudId, actorId],
      );
      if (!financiera) throw new Error('El complemento cambió o tiene un pago en revisión. Actualiza el estado.');
      await this.registrarComprobante(cliente, financiera, actorId, datos);
      await cliente.query('COMMIT');
      return { solicitudId, estado: 'pendiente' };
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }

  private async registrarComprobante(cliente: PoolClient, financiera: { solicitudId: string; importe: string },
    actorId: string, datos: DatosPagoAnticipo) {
    const movimiento = await cliente.query<{ id: string }>(
      `
      INSERT INTO arreglalo.movimiento_financiero (
        solicitud_financiera_id, clave_ejecucion, importe_ejecutado,
        estado, referencia_externa
      )
      VALUES ($1::bigint, $2, $3::numeric, 'iniciado', $4)
      RETURNING movimiento_id::text AS id
      `,
      [financiera.solicitudId, `registro-anticipo-${randomUUID()}`, financiera.importe, `ANT-${randomUUID()}`],
    );
    const movimientoId = movimiento.rows[0]?.id;
    if (!movimientoId) throw new Error('PostgreSQL no devolvió el movimiento de anticipo.');

    await cliente.query(
      `
      INSERT INTO arreglalo.declaracion_anticipo (
        solicitud_financiera_id, movimiento_id, cliente_id, referencia,
        fecha_transferencia, comprobante_nombre, comprobante_mime, comprobante
      )
      VALUES ($1::bigint, $2::bigint, $3::bigint, $4, $5,
              $6, $7, $8)
      `,
      [
        financiera.solicitudId,
        movimientoId,
        actorId,
        null,
        null,
        datos.comprobante?.nombre ?? null,
        datos.comprobante?.mime ?? null,
        datos.comprobante?.contenido ?? null,
      ],
    );

    await cliente.query(
      `INSERT INTO arreglalo.historial_declaracion_anticipo
         (declaracion_id, actor_id, accion, motivo)
       SELECT declaracion_id, $2::bigint, 'comprobante_recibido', 'Comprobante enviado por el cliente.'
       FROM arreglalo.declaracion_anticipo
       WHERE movimiento_id = $1::bigint`,
      [movimientoId, actorId],
    );
  }

  async listarPendientes(actorId: string): Promise<AnticipoPendiente[]> {
    await comprobarAdministrador(this.pool, actorId);
    const caso = await instalada(this.pool)
      ? `(SELECT json_build_object('motivo',c.motivo,'actorId',c.actor_id::text,'fecha',c.solicitada_en)
          FROM arreglalo.cancelacion_en_revision c WHERE c.declaracion_id=d.declaracion_id AND c.resultado IS NULL)`
      : 'NULL';
    const { rows } = await this.pool.query<AnticipoPendiente>(
      `
      SELECT d.declaracion_id::text AS id, sf.tipo, ${caso} AS cancelacion,
             sf.reserva_id::text AS "reservaId",
             COALESCE(p.nombre, 'Cliente #' || vc.cliente_id::text) AS cliente,
             COALESCE(s.descripcion, 'Servicio del hogar') AS servicio,
             sf.importe_solicitado::numeric::text AS importe,
             d.referencia,
             d.fecha_transferencia AS "fechaTransferencia",
             d.solicitada_en AS "solicitadaEn",
             (d.comprobante IS NOT NULL) AS "comprobanteDisponible"
      FROM arreglalo.declaracion_anticipo d
      JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id)
      JOIN arreglalo.v_contratacion vc USING (reserva_id)
      LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = vc.cliente_id
      LEFT JOIN arreglalo.solicitud s ON s.solicitud_id = vc.solicitud_id
      WHERE d.estado = 'pendiente' AND sf.tipo IN ('anticipo','complemento_anticipo')
      ORDER BY d.solicitada_en ASC, d.declaracion_id ASC
      `,
    );
    return rows;
  }

  async obtenerComprobante(actorId: string, declaracionId: string): Promise<ComprobanteAnticipo | null> {
    await comprobarAdministrador(this.pool, actorId);
    const { rows: [fila] } = await this.pool.query<ComprobanteAnticipo>(
      `SELECT comprobante_nombre AS nombre, comprobante_mime AS mime, comprobante AS contenido
       FROM arreglalo.declaracion_anticipo
       WHERE declaracion_id = $1::bigint AND estado = 'pendiente' AND comprobante IS NOT NULL`,
      [declaracionId],
    );
    if (fila) {
      await this.pool.query(
        `INSERT INTO arreglalo.historial_declaracion_anticipo
           (declaracion_id, actor_id, accion, motivo)
         VALUES ($1::bigint, $2::bigint, 'comprobante_consultado', 'Administración abrió el comprobante.')`,
        [declaracionId, actorId],
      );
    }
    return fila ?? null;
  }

  async resolver(
    actorId: string,
    declaracionId: string,
    decision: 'acreditada' | 'rechazada',
    motivo: string,
    referencia: string | null,
    fechaTransferencia: Date | null,
    cancelar = false,
  ): Promise<{ declaracionId: string; reservaId: string; estado: string }> {
    const cliente = await this.pool.connect();
    let descartar = false;
    try {
      await cliente.query('BEGIN ISOLATION LEVEL READ COMMITTED');
      await comprobarAdministrador(cliente, actorId);
      // Tomar primero la reserva igual que al solicitar una cancelación.
      await cliente.query(
        `SELECT r.reserva_id FROM arreglalo.declaracion_anticipo d
         JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id)
         JOIN arreglalo.reserva r USING (reserva_id)
         WHERE d.declaracion_id=$1 FOR UPDATE OF r`, [declaracionId]);
      const { rows: [declaracion] } = await cliente.query<{
        reservaId: string;
        estadoReserva: string;
        estadoDeclaracion: string;
        movimientoId: string;
        estadoMovimiento: string;
        tipo: string;
        importesIguales: boolean;
      }>(
        `
        SELECT sf.reserva_id::text AS "reservaId",
               sf.tipo, r.estado AS "estadoReserva",
               d.estado AS "estadoDeclaracion",
               m.movimiento_id::text AS "movimientoId",
               m.estado AS "estadoMovimiento",
               (sf.importe_solicitado::numeric = m.importe_ejecutado::numeric) IS TRUE AS "importesIguales"
        FROM arreglalo.declaracion_anticipo d
        JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id)
        JOIN arreglalo.movimiento_financiero m USING (movimiento_id)
        JOIN arreglalo.reserva r ON r.reserva_id = sf.reserva_id
        WHERE d.declaracion_id = $1::bigint AND sf.tipo IN ('anticipo','complemento_anticipo')
          AND m.solicitud_financiera_id = sf.solicitud_financiera_id
        FOR UPDATE OF r, d, sf, m
        `,
        [declaracionId],
      );
      if (!declaracion) throw new Error('No se encontró la declaración de anticipo.');
      if (declaracion.estadoDeclaracion !== 'pendiente') {
        throw new Error('La declaración ya fue resuelta. Actualiza la bandeja.');
      }
      const complemento = declaracion.tipo === 'complemento_anticipo';
      const estadoValido = complemento
        ? ['reservada', 'en_ejecucion'].includes(declaracion.estadoReserva)
        : declaracion.estadoReserva === 'pendiente_anticipo';
      if (!estadoValido
          || !['iniciado', 'incierto'].includes(declaracion.estadoMovimiento)
          || !declaracion.importesIguales) {
        throw new Error('El anticipo cambió y ya no puede acreditarse. Actualiza la bandeja.');
      }

      const caso = complemento ? null : await conciliarCaso(cliente, declaracionId, actorId, decision === 'acreditada', cancelar);
      if (complemento && cancelar) throw new Error('El anticipo cambió. Actualiza la bandeja.');
      if (complemento && decision === 'acreditada') {
        const vigente = await cliente.query(
          `SELECT 1 FROM arreglalo.v_fondo f
           JOIN arreglalo.solicitud_financiera sf USING (reserva_id)
           JOIN arreglalo.declaracion_anticipo d USING (solicitud_financiera_id)
           WHERE d.declaracion_id = $1 AND d.comprobante IS NOT NULL
             AND f.complemento_anticipo = sf.importe_solicitado AND f.complemento_anticipo > 0
             AND NOT EXISTS (
               SELECT 1 FROM arreglalo.modificacion_precio p
               WHERE p.reserva_id = f.reserva_id AND NOT EXISTS (
                 SELECT 1 FROM arreglalo.decision_modificacion dm WHERE dm.modificacion_id = p.modificacion_id
               )
             )`, [declaracionId],
        );
        if (!vigente.rowCount) throw new Error('El saldo o el precio cambió. Actualiza la bandeja.');
      }
      if (decision === 'acreditada') {
        await cliente.query(
          `UPDATE arreglalo.movimiento_financiero
           SET estado = 'confirmado', confirmado_en = clock_timestamp()
           WHERE movimiento_id = $1::bigint`,
          [declaracion.movimientoId],
        );
      } else {
        await cliente.query(
          `UPDATE arreglalo.movimiento_financiero
           SET estado = 'fallido'
           WHERE movimiento_id = $1::bigint`,
          [declaracion.movimientoId],
        );
      }

      await cliente.query(
        `UPDATE arreglalo.declaracion_anticipo
         SET estado = $2, motivo_revision = NULLIF($3, ''), revisada_por_id = $4::bigint,
             referencia = COALESCE($5, referencia),
             fecha_transferencia = COALESCE($6::timestamptz, fecha_transferencia),
             resuelta_en = clock_timestamp()
         WHERE declaracion_id = $1::bigint`,
        [declaracionId, decision, motivo, actorId, referencia, fechaTransferencia],
      );

      await cliente.query(
        `INSERT INTO arreglalo.historial_declaracion_anticipo
           (declaracion_id, actor_id, accion, referencia, fecha_transferencia, motivo)
         VALUES ($1::bigint, $2::bigint, $3, $4, $5, NULLIF($6, ''))`,
        [declaracionId, actorId, decision, referencia, fechaTransferencia, motivo],
      );

      if (caso) {
        await liquidarCaso(cliente, declaracion.reservaId, caso);
      } else if (decision === 'acreditada' && complemento) {
        const aplicado = await cliente.query(
          `SELECT 1 FROM arreglalo.reserva JOIN arreglalo.v_fondo USING (reserva_id)
           WHERE reserva_id = $1 AND estado = $2 AND complemento_anticipo = 0`,
          [declaracion.reservaId, declaracion.estadoReserva],
        );
        if (!aplicado.rowCount) throw new Error('El saldo cambió. No se acreditó el complemento.');
      } else if (decision === 'acreditada') {
        const { rows: [reserva] } = await cliente.query<{ estado: string }>(
          'SELECT estado FROM arreglalo.v_contratacion WHERE reserva_id = $1::bigint',
          [declaracion.reservaId],
        );
        if (reserva?.estado !== 'reservada') {
          throw new Error('PostgreSQL no confirmó la reserva después de acreditar el anticipo.');
        }
      }

      await cliente.query('COMMIT');
      return { declaracionId, reservaId: declaracion.reservaId, estado: caso ? 'cancelada' : decision };
    } catch (error) {
      descartar = await revertir(cliente);
      throw error;
    } finally {
      cliente.release(descartar);
    }
  }

  async historial(actorId: string): Promise<EventoHistorialAnticipo[]> {
    await comprobarAdministrador(this.pool, actorId);
    const { rows } = await this.pool.query<EventoHistorialAnticipo>(
      `SELECT h.historial_id::text AS id, sf.tipo,
              h.declaracion_id::text AS "declaracionId",
              sf.reserva_id::text AS "reservaId",
              COALESCE(pc.nombre, 'Cliente #' || d.cliente_id::text) AS cliente,
              COALESCE(pa.nombre, 'Usuario #' || h.actor_id::text) AS actor,
              h.accion,
              h.referencia,
              h.fecha_transferencia AS "fechaTransferencia",
              h.motivo,
              h.registrada_en AS "registradaEn"
       FROM arreglalo.historial_declaracion_anticipo h
       JOIN arreglalo.declaracion_anticipo d USING (declaracion_id)
       JOIN arreglalo.solicitud_financiera sf USING (solicitud_financiera_id)
       LEFT JOIN arreglalo.perfil_usuario pc ON pc.usuario_id = d.cliente_id
       LEFT JOIN arreglalo.perfil_usuario pa ON pa.usuario_id = h.actor_id
       WHERE sf.tipo IN ('anticipo','complemento_anticipo')
       ORDER BY h.registrada_en DESC, h.historial_id DESC`,
    );
    return rows;
  }
}
