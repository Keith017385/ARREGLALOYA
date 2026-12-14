import { Injectable, Logger } from '@nestjs/common';
import { EvidenciaRevisionDescargable, SolicitudDisponible, SolicitudDisponibleRepository } from '../CORE/solicitud-disponible';
import { JOINS_CONTEXTO_REVISION, TOTAL_SERVICIO_ANTERIOR } from './contexto-revision.sql';
import { falloDeConsulta } from './fallo-consulta';
import { DbService } from './db.service';

@Injectable()
export class PostgresSolicitudDisponibleRepository implements SolicitudDisponibleRepository {
  private readonly logger = new Logger(PostgresSolicitudDisponibleRepository.name);

  constructor(private readonly db: DbService) {}

  async listarDisponibles(trabajadorId: string): Promise<SolicitudDisponible[]> {
    const sql = `SELECT s.solicitud_id::text AS "solicitudId",
        s.creada_en::text AS "creadaEn",
        s.descripcion,
        s.presupuesto_aproximado::float AS "presupuestoAproximado",
        s.urgente,
        s.reserva_origen_id::text AS "reservaOrigenId",
        z.nombre AS zona,
        COALESCE(ev.evidencias, '[]'::jsonb) AS evidencias,
        so.solicitud_id::text AS "solicitudAnteriorId",
        so.descripcion AS "descripcionAnterior",
        so.ubicacion_servicio AS "ubicacionAnterior",
        vro.programada_en AS "fechaAnterior",
        COALESCE(original_servicios.servicios, '[]'::jsonb) AS "serviciosAnteriores",
        ${TOTAL_SERVICIO_ANTERIOR} AS "totalAnterior",
        CASE WHEN s.reserva_origen_id IS NOT NULL THEN COALESCE(pc.nombre, 'Cliente') END AS "clienteNombre",
        CASE WHEN s.reserva_origen_id IS NOT NULL THEN pc.telefono END AS "clienteTelefono",
        COALESCE(
          json_agg(
            json_build_object(
              'categoriaId', c.categoria_id::text,
              'categoria', c.nombre,
              'descripcion', ss.descripcion
            ) ORDER BY ss.numero
          ) FILTER (WHERE ss.solicitud_id IS NOT NULL),
          '[]'::json
        ) AS servicios
      FROM arreglalo.solicitud s
      JOIN arreglalo.trabajador t ON t.usuario_id = $1::bigint
      JOIN arreglalo.zona z ON z.zona_id = s.zona_id
${JOINS_CONTEXTO_REVISION}
      LEFT JOIN arreglalo.perfil_usuario pc ON pc.usuario_id = so.cliente_id
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(jsonb_build_object('id', er.evidencia_id::text, 'nombre', er.nombre_archivo)
          ORDER BY er.evidencia_id) AS evidencias
        FROM arreglalo.evidencia_solicitud_revision er WHERE er.solicitud_id = s.solicitud_id
      ) ev ON true
      LEFT JOIN arreglalo.servicio_solicitado ss ON ss.solicitud_id = s.solicitud_id
      LEFT JOIN arreglalo.categoria c ON c.categoria_id = ss.categoria_id
      WHERE s.estado = 'publicada'
        AND s.cliente_id <> t.usuario_id
        AND EXISTS (SELECT 1 FROM arreglalo.servicio_solicitado x WHERE x.solicitud_id = s.solicitud_id)
        AND (
          (
            s.reserva_origen_id IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM arreglalo.seleccion_trabajador st
              WHERE st.solicitud_id = s.solicitud_id AND st.trabajador_id = t.usuario_id
                AND st.seleccion_id = (
                  SELECT max(st2.seleccion_id) FROM arreglalo.seleccion_trabajador st2
                  WHERE st2.solicitud_id = s.solicitud_id
                )
            )
          )
          OR (
            s.reserva_origen_id IS NULL
            AND s.zona_id = t.zona_id
            AND LOWER(BTRIM(z.nombre)) <> 'zona de prueba del equipo'
            AND NOT EXISTS (
              SELECT 1 FROM arreglalo.servicio_solicitado x
              WHERE x.solicitud_id = s.solicitud_id AND NOT EXISTS (
                SELECT 1 FROM arreglalo.trabajador_categoria tc
                WHERE tc.categoria_id = x.categoria_id AND tc.trabajador_id = t.usuario_id
              )
            )
          )
        )
        AND NOT EXISTS (
          SELECT 1 FROM arreglalo.oferta o
          WHERE o.solicitud_id = s.solicitud_id
            AND o.trabajador_id = t.usuario_id
            AND o.estado IN ('presentada', 'seleccionada')
        )
      GROUP BY s.solicitud_id, s.creada_en, s.descripcion, s.reserva_origen_id,
               s.presupuesto_aproximado, s.urgente, z.nombre, so.solicitud_id,
               so.descripcion, so.ubicacion_servicio, vro.programada_en, pc.nombre, pc.telefono,
               ev.evidencias, original_servicios.servicios, cro.cotizacion_id, cro.mano_obra, cro.materiales, cro.transporte
      ORDER BY s.urgente DESC, s.creada_en DESC`;
    try {
      const r = await this.db.pool.query<SolicitudDisponible>(sql, [trabajadorId]);
      return r.rows;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'la consulta de solicitudes disponibles', error,
        'No se pudieron consultar las solicitudes.');
    }
  }

  async descargarEvidencia(trabajadorId: string, solicitudId: string, evidenciaId: string): Promise<EvidenciaRevisionDescargable | null> {
    const { rows } = await this.db.pool.query<{ nombreArchivo: string; tipoMime: string; contenido: Buffer }>(`
      SELECT e.nombre_archivo AS "nombreArchivo", e.tipo_mime AS "tipoMime", e.contenido
      FROM arreglalo.evidencia_solicitud_revision e
      JOIN arreglalo.solicitud s USING (solicitud_id)
      JOIN arreglalo.seleccion_trabajador st ON st.solicitud_id = s.solicitud_id
        AND st.trabajador_id = $1 AND st.seleccion_id = (
          SELECT max(st2.seleccion_id) FROM arreglalo.seleccion_trabajador st2 WHERE st2.solicitud_id = s.solicitud_id
        )
      WHERE s.solicitud_id = $2 AND e.evidencia_id = $3 AND s.reserva_origen_id IS NOT NULL
      LIMIT 1
    `, [trabajadorId, solicitudId, evidenciaId]);
    return rows[0] || null;
  }
}
