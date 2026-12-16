import { Injectable } from '@nestjs/common';
import { ServicioRelacionado, ServiciosRelacionadosRepository } from '../CORE/servicios-relacionados';
import { DbService } from './db.service';

@Injectable()
export class PostgresServiciosRelacionadosRepository implements ServiciosRelacionadosRepository {
  constructor(private readonly db: DbService) {}

  async relacionados(
    usuarioId: string,
    solicitudId: string,
    numero: number,
    limite: number,
  ): Promise<ServicioRelacionado[] | null> {
    // 1. El servicio que el cliente consulta. El filtro por cliente_id va en la
    //    misma consulta: si la solicitud es de otra persona no devuelve nada, y
    //    desde fuera no se distingue de una que no existe.
    const { rows: propio } = await this.db.pool.query<{ id: string; categoriaId: string; zonaId: string }>(`
      SELECT ss.servicio_solicitado_id::text AS id,
             ss.categoria_id::text AS "categoriaId",
             s.zona_id::text AS "zonaId"
      FROM arreglalo.servicio_solicitado ss
      JOIN arreglalo.solicitud s USING (solicitud_id)
      WHERE ss.solicitud_id = $1 AND ss.numero = $2 AND s.cliente_id = $3
    `, [solicitudId, numero, usuarioId]);
    if (!propio.length) return null;

    // 2. Los demás servicios de la misma categoría y de la misma zona, excluido
    //    el que se consulta. La zona acota el resultado a trabajos que de verdad
    //    le sirven al cliente: un servicio de otra zona no lo atiende quien está
    //    cerca. Se ordenan poniendo delante los que ya tienen trabajador, después
    //    los de mejor reputación y luego los más recientes; el identificador
    //    desempata para que dos consultas iguales devuelvan el mismo orden.
    const { rows } = await this.db.pool.query<ServicioRelacionado>(`
            SELECT ss.servicio_solicitado_id::text AS id,
             ss.descripcion,
             c.nombre AS "categoriaNombre",
             s.creada_en AS "publicadoEn",
             s.estado,
             CASE WHEN con.trabajador_id IS NULL THEN NULL ELSE json_build_object(
               'id', con.trabajador_id::text,
               'nombre', COALESCE(pt.nombre, 'Trabajador #' || con.trabajador_id),
               'zonaId', tr.zona_id::text,
               'zona', z.nombre,
               'opiniones', COALESCE(rep.cantidad, 0),
               'puntuacion', rep.promedio::text,
               'trabajosCompletados', (
                 SELECT count(*)::int FROM arreglalo.v_contratacion vf
                 WHERE vf.trabajador_id = con.trabajador_id AND vf.estado = 'finalizada'
               )
             ) END AS trabajador
      FROM arreglalo.servicio_solicitado ss
      JOIN arreglalo.solicitud s USING (solicitud_id)
      JOIN arreglalo.categoria c ON c.categoria_id = ss.categoria_id
      LEFT JOIN LATERAL (
        SELECT vc.trabajador_id
        FROM arreglalo.v_contratacion vc
        WHERE vc.solicitud_id = s.solicitud_id
        ORDER BY vc.registrada_en DESC
        LIMIT 1
      ) con ON true
      LEFT JOIN arreglalo.trabajador tr ON tr.usuario_id = con.trabajador_id
      LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id = con.trabajador_id
      LEFT JOIN arreglalo.zona z ON z.zona_id = tr.zona_id
      LEFT JOIN arreglalo.v_reputacion_moderada rep ON rep.trabajador_id = con.trabajador_id
      WHERE ss.categoria_id = $1 AND ss.servicio_solicitado_id <> $2
        AND s.zona_id = $3
      ORDER BY (con.trabajador_id IS NOT NULL) DESC, rep.promedio DESC NULLS LAST,
               s.creada_en DESC, ss.servicio_solicitado_id DESC
      LIMIT $4
    `, [propio[0].categoriaId, propio[0].id, propio[0].zonaId, limite]);
    return rows;
  }
}