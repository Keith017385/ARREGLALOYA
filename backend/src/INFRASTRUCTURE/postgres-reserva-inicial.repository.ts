import { ConflictException, Injectable } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import { ReservaInicialRepository, ResumenReservaInicial } from '../CORE/reserva-inicial';
import { RESUMEN_FIDELIDAD } from './resumen-fidelidad.sql';
import { DbService } from './db.service';

@Injectable()
export class PostgresReservaInicialRepository implements ReservaInicialRepository {
  constructor(private readonly db: DbService) {}

  consultar(clienteId: string, cotizacionId: string) {
    return this.resumen(this.db.pool, clienteId, cotizacionId);
  }

  private async resumen(conexion: Pool | PoolClient, clienteId: string, cotizacionId: string) {
    const { rows: [fila] } = await conexion.query<ResumenReservaInicial>(`
      SELECT resumen."precioBase"::text, resumen."descuentoFidelidad"::text,
        resumen.precio::text, resumen.anticipo::text,
        round(resumen.anticipo * resumen.tasa_comision, 2)::text AS comision,
        r.reserva_id::text AS "reservaId", r.estado
        FROM arreglalo.cotizacion c
        JOIN arreglalo.decision_cotizacion d USING (cotizacion_id)
        JOIN arreglalo.visita v USING (visita_id)
        JOIN arreglalo.oferta o USING (oferta_id)
        JOIN arreglalo.solicitud s USING (solicitud_id)
        LEFT JOIN arreglalo.reserva r USING (cotizacion_id)
        ${RESUMEN_FIDELIDAD}
        WHERE c.cotizacion_id = $1 AND s.cliente_id = $2 AND d.decision = 'aceptada'
          AND (r.reserva_id IS NOT NULL OR (s.estado = 'seleccionada' AND o.estado = 'seleccionada'
            AND arreglalo.tiene_rol(o.trabajador_id, 'trabajador')))
        AND resumen.precio IS NOT NULL
    `, [cotizacionId, clienteId]);
    return fila ?? null;
  }

  async crear(clienteId: string, cotizacionId: string, inicio: Date) {
    const conexion = await this.db.pool.connect();
    try {
      await conexion.query('BEGIN');
      await conexion.query('SELECT 1 FROM arreglalo.cotizacion WHERE cotizacion_id = $1 FOR UPDATE', [cotizacionId]);
      const resumen = await this.resumen(conexion, clienteId, cotizacionId);
      if (!resumen || resumen.reservaId) {
        await conexion.query('COMMIT');
        return resumen;
      }
      const { rows: [visita] } = await conexion.query<{ reservaOrigenId: string | null; programadaEn: Date }>(`
        SELECT s.reserva_origen_id::text AS "reservaOrigenId", v.programada_en AS "programadaEn"
        FROM arreglalo.cotizacion c JOIN arreglalo.visita v USING (visita_id)
        JOIN arreglalo.oferta o USING (oferta_id) JOIN arreglalo.solicitud s USING (solicitud_id)
        WHERE c.cotizacion_id = $1
      `, [cotizacionId]);
      if (visita?.reservaOrigenId && new Date(visita.programadaEn).getTime() <= Date.now()) {
        throw new ConflictException('El horario de revisión venció. Solicita al trabajador que acuerde una nueva visita.');
      }
      const inicioReserva = visita?.reservaOrigenId ? visita.programadaEn : inicio;
      const { rows: [reserva] } = await conexion.query<{ id: string }>(
        'SELECT arreglalo.crear_reserva($1, $2, $3)::text AS id', [clienteId, cotizacionId, inicioReserva],
      );
      // Usa lo que quedó fijado en la reserva, aunque el historial cambie entre consultas.
      const registrada = await this.resumen(conexion, clienteId, cotizacionId);
      if (!registrada || Number(registrada.anticipo) <= 0) {
        throw new ConflictException('El precio no genera un anticipo válido.');
      }
      await conexion.query(`
        INSERT INTO arreglalo.solicitud_financiera (reserva_id, tipo, importe_solicitado, solicitante_id)
        VALUES ($1, 'anticipo', $2, $3)
      `, [reserva.id, registrada.anticipo, clienteId]);
      await conexion.query('COMMIT');
      return registrada;
    } catch (error) {
      await conexion.query('ROLLBACK');
      throw error;
    } finally {
      conexion.release();
    }
  }
}
