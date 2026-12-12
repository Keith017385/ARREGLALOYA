import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  CategoriaTrabajador,
  DatosPerfil,
  PerfilTrabajador,
  PerfilTrabajadorRepository,
} from '../CORE/perfil-trabajador';
import { DbService } from './db.service';

@Injectable()
export class PostgresPerfilTrabajadorRepository extends PerfilTrabajadorRepository {
  constructor(private readonly db: DbService) { super(); }

  async obtener(usuarioId: string): Promise<PerfilTrabajador | null> {
    const sql = `SELECT t.usuario_id::text AS "usuarioId",
        COALESCE(pendiente.nombre, p.nombre) AS nombre,
        COALESCE(pendiente.telefono, p.telefono) AS telefono,
        COALESCE(pendiente.correo_contacto, p.correo_contacto) AS "correoContacto",
        COALESCE(pendiente.direccion, p.direccion) AS direccion,
        COALESCE(pendiente.zona_id, t.zona_id)::text AS "zonaId",
        COALESCE(zp.nombre, z.nombre) AS zona,
        pendiente.estado AS "verificacionEstado", pendiente.motivo AS "motivoRevision",
        arreglalo.trabajador_habilitado(t.usuario_id) AS habilitado
      FROM arreglalo.trabajador t
      LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = t.usuario_id
      LEFT JOIN arreglalo.zona z ON z.zona_id = t.zona_id
      LEFT JOIN LATERAL (
        SELECT r.nombre, r.telefono, r.correo_contacto, r.direccion, r.zona_id,
               r.estado, r.motivo
        FROM arreglalo.revision_perfil_trabajador r
        WHERE r.trabajador_id = t.usuario_id
        ORDER BY r.presentado_en DESC, r.revision_id DESC LIMIT 1
      ) pendiente ON true
      LEFT JOIN arreglalo.zona zp ON zp.zona_id = pendiente.zona_id
      WHERE t.usuario_id = $1::bigint`;
    try {
      const r = await this.db.pool.query<PerfilTrabajador>(sql, [usuarioId]);
      return r.rows[0] ?? null;
    } catch {
      throw new ServiceUnavailableException('No se pudo consultar el perfil.');
    }
  }

  async actualizar(usuarioId: string, datos: DatosPerfil): Promise<PerfilTrabajador | null> {
    const cliente = await this.db.pool.connect();
    try {
      await cliente.query('BEGIN');
      const { rowCount } = await cliente.query(
        'SELECT usuario_id FROM arreglalo.trabajador WHERE usuario_id = $1::bigint FOR UPDATE', [usuarioId],
      );
      if (!rowCount) { await cliente.query('ROLLBACK'); return null; }
      await cliente.query(
        `UPDATE arreglalo.revision_perfil_trabajador SET estado = 'reemplazado'
         WHERE trabajador_id = $1::bigint AND estado = 'pendiente'`, [usuarioId],
      );
      await cliente.query(
        `INSERT INTO arreglalo.revision_perfil_trabajador
           (trabajador_id, nombre, telefono, correo_contacto, direccion, zona_id)
         VALUES ($1::bigint, $2, $3, $4, $5, $6::bigint)`,
        [usuarioId, datos.nombre, datos.telefono, datos.correoContacto, datos.direccion, datos.zonaId],
      );
      await cliente.query('COMMIT');
    } catch {
      try { await cliente.query('ROLLBACK'); } catch { /* conexión en error */ }
      throw new ServiceUnavailableException('No se pudo actualizar el perfil.');
    } finally {
      cliente.release();
    }
    return this.obtener(usuarioId);
  }

  async listarCategorias(usuarioId: string): Promise<CategoriaTrabajador[]> {
    const sql = `SELECT c.categoria_id::text AS id, c.codigo, c.nombre
      FROM arreglalo.trabajador_categoria tc
      JOIN arreglalo.categoria c ON c.categoria_id = tc.categoria_id
      WHERE tc.trabajador_id = $1::bigint
      ORDER BY c.nombre, c.categoria_id`;
    try {
      const r = await this.db.pool.query<CategoriaTrabajador>(sql, [usuarioId]);
      return r.rows;
    } catch {
      throw new ServiceUnavailableException('No se pudieron consultar los servicios.');
    }
  }

  async agregarCategoria(usuarioId: string, categoriaId: string): Promise<void> {
    const sql = `INSERT INTO arreglalo.trabajador_categoria (trabajador_id, categoria_id)
      VALUES ($1::bigint, $2::bigint)
      ON CONFLICT DO NOTHING`;
    try {
      await this.db.pool.query(sql, [usuarioId, categoriaId]);
    } catch {
      throw new ServiceUnavailableException('No se pudo agregar el servicio.');
    }
  }

  async quitarCategoria(usuarioId: string, categoriaId: string): Promise<void> {
    const sql = `DELETE FROM arreglalo.trabajador_categoria
      WHERE trabajador_id = $1::bigint AND categoria_id = $2::bigint`;
    try {
      await this.db.pool.query(sql, [usuarioId, categoriaId]);
    } catch {
      throw new ServiceUnavailableException('No se pudo quitar el servicio.');
    }
  }
}
