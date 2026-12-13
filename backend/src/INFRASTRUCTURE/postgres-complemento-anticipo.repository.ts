import type { Pool } from 'pg';
import type { ComplementoAnticipoPendiente, ConsultaComplementoAnticipoRepository } from '../CORE/complemento-anticipo.repository';

export class PostgresComplementoAnticipoRepository implements ConsultaComplementoAnticipoRepository {
  constructor(private readonly pool: Pool) {}

  async consultar(
    reservaId: string,
    clienteId: string,
  ): Promise<ComplementoAnticipoPendiente | null> {
    const { rows } = await this.pool.query<ComplementoAnticipoPendiente>(
      `
      SELECT
          vc.reserva_id::text AS "reservaId",
          f.precio_final::text AS "precioFinal",
          f.anticipo_objetivo::text AS "anticipoObjetivo",
          f.recibido::text AS "anticipoRecibido",
          f.complemento_anticipo::text AS "complementoPendiente",
          ultima.estado AS "estadoComprobante",
          CASE WHEN ultima.estado = 'rechazada' THEN ultima.motivo_revision END AS "motivoRechazo"
      FROM arreglalo.v_contratacion AS vc
      JOIN arreglalo.v_fondo AS f USING (reserva_id)
      LEFT JOIN LATERAL (
        SELECT d.estado, d.motivo_revision
        FROM arreglalo.solicitud_financiera sf
        JOIN arreglalo.declaracion_anticipo d USING (solicitud_financiera_id)
        WHERE sf.reserva_id = vc.reserva_id AND sf.tipo = 'complemento_anticipo'
          AND d.cliente_id = vc.cliente_id
          AND (d.estado = 'pendiente' OR sf.importe_solicitado = f.complemento_anticipo
               OR (d.estado = 'acreditada' AND f.complemento_anticipo = 0))
        ORDER BY (d.estado = 'pendiente') DESC, d.declaracion_id DESC
        LIMIT 1
      ) ultima ON true
      WHERE vc.reserva_id = $1::bigint
        AND vc.cliente_id = $2::bigint
        AND vc.estado IN ('pendiente_anticipo', 'reservada', 'en_ejecucion')
      `,
      [reservaId, clienteId],
    );

    return rows[0] ?? null;
  }
}