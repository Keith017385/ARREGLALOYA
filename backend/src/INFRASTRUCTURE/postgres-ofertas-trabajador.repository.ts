import { calificacionesReserva } from './calificaciones-reserva.sql';
import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { PoolClient } from 'pg';
import { NuevaCotizacion, OfertaTrabajador, OfertasTrabajadorRepository } from '../CORE/ofertas-trabajador';
import { JOINS_CONTEXTO_REVISION, TOTAL_SERVICIO_ANTERIOR } from './contexto-revision.sql';
import { falloDeConsulta } from './fallo-consulta';
import { RESUMEN_FIDELIDAD } from './resumen-fidelidad.sql';
import { DbService } from './db.service';

@Injectable()
export class PostgresOfertasTrabajadorRepository implements OfertasTrabajadorRepository {
  private readonly logger = new Logger(PostgresOfertasTrabajadorRepository.name);

  constructor(private readonly db: DbService) {}

  async listar(trabajadorId: string) {
    try {
      const { rows } = await this.db.pool.query<OfertaTrabajador>(`
      SELECT o.oferta_id::text AS id, s.solicitud_id::text AS "solicitudId", s.descripcion, o.estado,
        resumen."precioBase"::text, resumen."descuentoFidelidad"::text,
        resumen.precio::text, resumen.anticipo::text,
        ${calificacionesReserva('r')},
        v.visita_id::text AS "visitaId", v.estado AS "estadoVisita", v.programada_en AS "visitaProgramada",
        c.cotizacion_id::text AS "cotizacionId", d.decision, r.reserva_id::text AS "reservaId", r.estado AS "estadoReserva",
        s.reserva_origen_id::text AS "revisionReservaId",
        pc.nombre AS "clienteNombre", pc.telefono AS "clienteTelefono",
        s.ubicacion_servicio AS "ubicacionServicio",
        so.solicitud_id::text AS "solicitudAnteriorId",
        so.descripcion AS "descripcionAnterior",
        so.ubicacion_servicio AS "ubicacionAnterior",
        vro.programada_en AS "fechaAnterior",
        COALESCE(original_servicios.servicios, '[]'::jsonb) AS "serviciosAnteriores",
        ${TOTAL_SERVICIO_ANTERIOR} AS "totalAnterior"
      FROM arreglalo.oferta o
      JOIN arreglalo.solicitud s USING (solicitud_id)
      LEFT JOIN arreglalo.perfil_usuario pc ON pc.usuario_id = s.cliente_id
      LEFT JOIN LATERAL (SELECT * FROM arreglalo.visita WHERE oferta_id = o.oferta_id ORDER BY visita_id DESC LIMIT 1) v ON true
      LEFT JOIN LATERAL (SELECT * FROM arreglalo.cotizacion WHERE visita_id = v.visita_id ORDER BY version DESC LIMIT 1) c ON true
      LEFT JOIN arreglalo.decision_cotizacion d USING (cotizacion_id)
      LEFT JOIN arreglalo.reserva r USING (cotizacion_id)
${RESUMEN_FIDELIDAD}
${JOINS_CONTEXTO_REVISION}
      WHERE o.trabajador_id = $1
      ORDER BY o.oferta_id DESC
      `, [trabajadorId]);
      return rows;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'la consulta de ofertas y reservas del trabajador', error,
        'No se pudieron consultar las ofertas y trabajos.');
    }
  }

  presentar(trabajadorId: string, solicitudId: string) {
    return this.transaccion(async conexion => {
      const { rows: [solicitud] } = await conexion.query(
        'SELECT estado FROM arreglalo.solicitud WHERE solicitud_id = $1 FOR UPDATE', [solicitudId],
      );
      if (solicitud?.estado !== 'publicada') throw new ConflictException('La solicitud ya no admite ofertas.');
      const { rows: [previa] } = await conexion.query<{ id: string }>(`
        SELECT oferta_id::text AS id FROM arreglalo.oferta
        WHERE solicitud_id = $1 AND trabajador_id = $2 AND estado IN ('presentada', 'seleccionada')
        ORDER BY oferta_id DESC LIMIT 1
      `, [solicitudId, trabajadorId]);
      if (previa) return previa.id;
      const { rows: [oferta] } = await conexion.query<{ id: string }>(`
        INSERT INTO arreglalo.oferta (solicitud_id, trabajador_id)
        SELECT s.solicitud_id, t.usuario_id FROM arreglalo.solicitud s
        JOIN arreglalo.trabajador t ON t.usuario_id = $2 AND t.zona_id = s.zona_id
        WHERE s.solicitud_id = $1 AND s.cliente_id <> t.usuario_id AND arreglalo.tiene_rol($2, 'trabajador')
          AND (s.reserva_origen_id IS NULL OR EXISTS (
            SELECT 1 FROM arreglalo.seleccion_trabajador st WHERE st.solicitud_id = s.solicitud_id
              AND st.trabajador_id = t.usuario_id
              AND st.seleccion_id = (SELECT max(st2.seleccion_id) FROM arreglalo.seleccion_trabajador st2 WHERE st2.solicitud_id = s.solicitud_id)
          ))
          AND arreglalo.trabajador_habilitado(t.usuario_id)
          AND EXISTS (SELECT 1 FROM arreglalo.servicio_solicitado WHERE solicitud_id = s.solicitud_id)
          AND NOT EXISTS (
            SELECT 1 FROM arreglalo.servicio_solicitado ss
            WHERE ss.solicitud_id = s.solicitud_id AND NOT EXISTS (
              SELECT 1 FROM arreglalo.trabajador_categoria tc
              WHERE tc.trabajador_id = t.usuario_id AND tc.categoria_id = ss.categoria_id
            )
          )
        RETURNING oferta_id::text AS id
      `, [solicitudId, trabajadorId]);
      if (!oferta) throw new ConflictException('La solicitud no coincide con tu zona o servicios.');
      return oferta.id;
    });
  }

  programarVisita(trabajadorId: string, ofertaId: string, fecha: Date) {
    return this.transaccion(async conexion => {
      const oferta = await this.validarOferta(conexion, trabajadorId, ofertaId);
      // La oferta está bloqueada. Una revisión vencida sin precio puede recuperar su horario.
      if (oferta.revision) {
        const { rows: [actualizada] } = await conexion.query(`
          UPDATE arreglalo.visita v SET programada_en = $2
          WHERE v.oferta_id = $1 AND v.estado = 'programada'
            AND v.programada_en <= clock_timestamp() AND $2 > clock_timestamp()
            AND NOT EXISTS (SELECT 1 FROM arreglalo.cotizacion c WHERE c.visita_id = v.visita_id)
          RETURNING v.visita_id::text AS id
        `, [ofertaId, fecha]);
        if (actualizada) return actualizada.id;
      }
      const { rows: [previa] } = await conexion.query(`
        SELECT 1 FROM arreglalo.visita WHERE oferta_id = $1 AND estado <> 'cancelada' LIMIT 1
      `, [ofertaId]);
      if (previa) throw new ConflictException('La oferta ya tiene una visita.');
      const { rows: [visita] } = await conexion.query<{ id: string }>(`
        INSERT INTO arreglalo.visita (oferta_id, programada_en) VALUES ($1, $2) RETURNING visita_id::text AS id
      `, [ofertaId, fecha]);
      return visita.id;
    });
  }

  registrarVisita(trabajadorId: string, ofertaId: string) {
    return this.transaccion(async conexion => {
      await this.validarOferta(conexion, trabajadorId, ofertaId);
      const { rowCount } = await conexion.query(`
        UPDATE arreglalo.visita v SET estado = 'realizada', realizada_en = clock_timestamp()
        FROM arreglalo.oferta o
        JOIN arreglalo.solicitud s USING (solicitud_id)
        LEFT JOIN LATERAL (
          SELECT r.estado FROM arreglalo.reserva r
          JOIN arreglalo.cotizacion c USING (cotizacion_id)
          JOIN arreglalo.visita v2 USING (visita_id)
          WHERE v2.oferta_id = o.oferta_id ORDER BY c.version DESC LIMIT 1
        ) reserva ON true
        WHERE v.oferta_id = o.oferta_id AND o.oferta_id = $1
          AND v.estado = 'programada' AND v.programada_en <= clock_timestamp()
          AND (s.reserva_origen_id IS NULL OR reserva.estado = 'en_ejecucion')
      `, [ofertaId]);
      if (!rowCount) throw new ConflictException('Espera a la hora programada para registrar la visita.');
    });
  }

  cotizar(trabajadorId: string, ofertaId: string, datos: NuevaCotizacion) {
    return this.transaccion(async conexion => {
      await this.validarOferta(conexion, trabajadorId, ofertaId);
      const { rows: [contexto] } = await conexion.query<{ revision: boolean; yaCotizada: boolean }>(`
        SELECT s.reserva_origen_id IS NOT NULL AS revision,
          EXISTS (SELECT 1 FROM arreglalo.visita v JOIN arreglalo.cotizacion c USING (visita_id) WHERE v.oferta_id = o.oferta_id) AS "yaCotizada"
        FROM arreglalo.oferta o JOIN arreglalo.solicitud s USING (solicitud_id) WHERE o.oferta_id = $1
      `, [ofertaId]);
      if (contexto?.yaCotizada) throw new ConflictException('Ya existe una cotización para esta visita.');
      if (contexto?.revision && !datos.detalleTrabajo?.trim()) {
        throw new ConflictException('Describe el tipo de revisión y el trabajo propuesto al cliente.');
      }
      const { rows: [visita] } = await conexion.query<{ id: string }>(`
        SELECT v.visita_id::text AS id FROM arreglalo.visita v
        JOIN arreglalo.oferta o USING (oferta_id)
        JOIN arreglalo.solicitud s USING (solicitud_id)
        WHERE v.oferta_id = $1 AND (v.estado = 'realizada'
          OR (v.estado = 'programada' AND s.reserva_origen_id IS NOT NULL
              AND v.programada_en > clock_timestamp()))
        ORDER BY v.visita_id DESC LIMIT 1
      `, [ofertaId]);
      if (!visita && contexto?.revision) {
        throw new ConflictException('Programa una visita de revisión futura antes de enviar la cotización.');
      }
      if (!visita) throw new ConflictException('Registra primero la visita realizada.');
      const { rows: [cotizacion] } = await conexion.query<{ id: string }>(`
        INSERT INTO arreglalo.cotizacion (visita_id, version, regla_id, mano_obra, materiales, transporte, vence_en, detalle_trabajo)
        SELECT $1, coalesce((SELECT max(version) FROM arreglalo.cotizacion WHERE visita_id = $1), 0) + 1,
          regla_id, $2, $3, $4, $5, $6
        FROM arreglalo.regla_financiera ORDER BY registrada_en DESC, regla_id DESC LIMIT 1
        RETURNING cotizacion_id::text AS id
      `, [visita.id, datos.manoObra, datos.materiales, datos.transporte, datos.venceEn, datos.detalleTrabajo || null]);
      if (!cotizacion) throw new ConflictException('No existe una regla financiera vigente.');
      return cotizacion.id;
    });
  }

  private async validarOferta(conexion: PoolClient, trabajadorId: string, ofertaId: string) {
    const { rows: [oferta] } = await conexion.query(`
      SELECT s.estado AS solicitud, o.estado AS oferta, s.reserva_origen_id IS NOT NULL AS revision
      FROM arreglalo.oferta o
      JOIN arreglalo.solicitud s USING (solicitud_id)
      WHERE o.oferta_id = $1 AND o.trabajador_id = $2 AND arreglalo.tiene_rol($2, 'trabajador')
      FOR UPDATE OF s, o
    `, [ofertaId, trabajadorId]);
    if (!oferta) throw new NotFoundException('Oferta no encontrada.');
    if (!((oferta.solicitud === 'publicada' && oferta.oferta === 'presentada')
      || (oferta.revision && oferta.solicitud === 'seleccionada' && oferta.oferta === 'seleccionada'))) {
      throw new ConflictException('La oferta ya no admite cambios.');
    }
    return oferta;
  }

  private async transaccion<T>(accion: (conexion: PoolClient) => Promise<T>): Promise<T> {
    const conexion = await this.db.pool.connect().catch(error => {
      throw falloDeConsulta(this.logger, 'la conexión de ofertas', error,
        'No se pudo conectar. Actualiza las ofertas antes de volver a intentarlo.');
    });
    let descartar = false;
    try {
      await conexion.query('BEGIN');
      const resultado = await accion(conexion);
      await conexion.query('COMMIT');
      return resultado;
    } catch (error) {
      try { await conexion.query('ROLLBACK'); } catch { descartar = true; }
      if (error instanceof ConflictException || error instanceof NotFoundException) throw error;
      if (error instanceof Error && 'code' in error) {
        if (error.code === 'P0001' && error.message.includes('inspección realizada')) {
          throw new ConflictException('Comprueba la visita. Para una revisión, reprograma el horario si ya pasó.');
        }
        if (error.code === '23514' && 'constraint' in error && error.constraint === 'cotizacion_check') {
          throw new ConflictException('La vigencia de la cotización debe ser futura.');
        }
        if (error.code === '23505') throw new ConflictException('El registro ya existe. Actualiza las ofertas.');
      }
      throw falloDeConsulta(this.logger, 'el registro de la oferta, visita o cotización', error,
        'No se pudo guardar. Actualiza las ofertas para comprobar el estado antes de reintentar.');
    } finally {
      conexion.release(descartar);
    }
  }
}
