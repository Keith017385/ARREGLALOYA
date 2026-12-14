import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { CatalogoTrabajadoresRepository, TrabajadorCatalogo, TrabajadorConocido } from '../CORE/catalogo-trabajadores';
import { DbService } from './db.service';

@Injectable()
export class PostgresCatalogoTrabajadoresRepository extends CatalogoTrabajadoresRepository {
  constructor(private readonly db: DbService) {
    super();
  }

  async listar(categoriaId: string): Promise<TrabajadorCatalogo[]> {
    const sql = [
      "SELECT",
      "  t.usuario_id::text AS id,",
      "  COALESCE(p.nombre, 'Trabajador #' || t.usuario_id) AS nombre,",
      "  t.zona_id::text AS \"zonaId\",",
      "  z.nombre AS zona,",
      "  COALESCE(prom.cantidad, 0)::int AS opiniones,",
      "  prom.promedio::text AS puntuacion,",
      "  (SELECT count(*)::int FROM arreglalo.v_contratacion vc WHERE vc.trabajador_id = t.usuario_id AND vc.estado = 'finalizada') AS \"trabajosCompletados\"",
      "FROM arreglalo.trabajador t",
      "JOIN arreglalo.usuario u ON u.usuario_id = t.usuario_id AND u.estado = 'activo'",
      "JOIN arreglalo.zona z ON z.zona_id = t.zona_id",
      "LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = t.usuario_id",
      "LEFT JOIN arreglalo.v_reputacion_moderada prom ON prom.trabajador_id = t.usuario_id",
      "WHERE arreglalo.tiene_rol(t.usuario_id, 'trabajador')",
      "  AND EXISTS (",
      "    SELECT 1 FROM arreglalo.trabajador_categoria tc",
      "    WHERE tc.trabajador_id = t.usuario_id AND tc.categoria_id = $1",
      "  )",
      "  AND arreglalo.trabajador_habilitado(t.usuario_id)",
      "  AND 2 = (",
      "    SELECT count(*)",
      "    FROM (",
      "      SELECT DISTINCT ON (tipo) documento_id",
      "      FROM arreglalo.documento_verificacion",
      "      WHERE trabajador_id = t.usuario_id AND tipo IN ('carnet', 'certificado')",
      "      ORDER BY tipo, presentado_en DESC, documento_id DESC",
      "    ) d",
      "    JOIN LATERAL (",
      "      SELECT resultado FROM arreglalo.revision_documento",
      "      WHERE documento_id = d.documento_id",
      "      ORDER BY revisado_en DESC, revision_id DESC LIMIT 1",
      "    ) revision ON true",
      "    WHERE revision.resultado = 'aprobado'",
      "  )",
      "ORDER BY prom.promedio DESC NULLS LAST, p.nombre, t.usuario_id",
      "LIMIT 100",
    ].join('\n');
    try {
      const resultado = await this.db.pool.query<TrabajadorCatalogo>(sql, [categoriaId]);
      return resultado.rows;
    } catch {
      throw new ServiceUnavailableException('No se pudo consultar a los trabajadores disponibles.');
    }
  }

  async listarConocidos(clienteId: string): Promise<TrabajadorConocido[]> {
    try {
      const { rows } = await this.db.pool.query<TrabajadorConocido>(`
        SELECT t.usuario_id::text AS id,
               COALESCE(p.nombre, 'Trabajador #' || t.usuario_id) AS nombre,
               t.zona_id::text AS "zonaId", z.nombre AS zona,
               COALESCE(prom.cantidad, 0)::int AS opiniones,
               prom.promedio::text AS puntuacion,
               (SELECT count(*)::int FROM arreglalo.v_contratacion terminados WHERE terminados.trabajador_id = t.usuario_id AND terminados.estado = 'finalizada') AS "trabajosCompletados",
               count(DISTINCT vc.reserva_id)::int AS "reservasCompartidas",
               max(vc.inicio_programado) AS "ultimoServicio",
               anterior.categoria_id::text AS "categoriaId",
               anterior.categoria_nombre AS "categoriaNombre",
               (u.estado = 'activo' AND arreglalo.trabajador_habilitado(t.usuario_id)) AS disponible
        FROM arreglalo.v_contratacion vc
        JOIN arreglalo.trabajador t ON t.usuario_id = vc.trabajador_id
        JOIN arreglalo.usuario u ON u.usuario_id = t.usuario_id
        JOIN arreglalo.zona z ON z.zona_id = t.zona_id
        LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = t.usuario_id
        LEFT JOIN arreglalo.v_reputacion_moderada prom ON prom.trabajador_id = t.usuario_id
        LEFT JOIN LATERAL (
          SELECT ss.categoria_id, c.nombre AS categoria_nombre
          FROM arreglalo.v_contratacion vc2
          JOIN arreglalo.servicio_solicitado ss ON ss.solicitud_id = vc2.solicitud_id
          JOIN arreglalo.trabajador_categoria tc
            ON tc.trabajador_id = vc2.trabajador_id AND tc.categoria_id = ss.categoria_id
          JOIN arreglalo.categoria c ON c.categoria_id = ss.categoria_id
          WHERE vc2.cliente_id = $1::bigint AND vc2.trabajador_id = t.usuario_id
            AND vc2.estado IN ('finalizada', 'en_ejecucion', 'reservada')
          ORDER BY vc2.inicio_programado DESC NULLS LAST, vc2.reserva_id DESC, ss.numero
          LIMIT 1
        ) anterior ON true
        WHERE vc.cliente_id = $1::bigint
          AND arreglalo.tiene_rol($1::bigint, 'cliente') IS TRUE
          AND vc.estado IN ('finalizada', 'en_ejecucion', 'reservada')
        GROUP BY t.usuario_id, p.nombre, t.zona_id, z.nombre, prom.cantidad,
                 prom.promedio, u.estado, anterior.categoria_id, anterior.categoria_nombre
        ORDER BY max(vc.inicio_programado) DESC NULLS LAST, p.nombre, t.usuario_id
        LIMIT 100`, [clienteId]);
      return rows;
    } catch {
      throw new ServiceUnavailableException('No se pudo consultar tu historial de trabajadores.');
    }
  }
}
