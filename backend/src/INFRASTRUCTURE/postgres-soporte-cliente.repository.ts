import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, PoolClient } from 'pg';
import type { CategoriaQueja, QuejaCliente, ReservaTrabajadorQueja, SoporteClienteRepository } from '../CORE/soporte-cliente.repository';
import { DbService } from './db.service';

@Injectable()
export class PostgresSoporteClienteRepository implements SoporteClienteRepository {
  constructor(private readonly db: DbService) {}

  async crear(clienteId: string, reservaId: string | null, categoria: CategoriaQueja, descripcion: string): Promise<QuejaCliente> {
    const cliente = await this.db.pool.connect();
    try {
      await cliente.query('BEGIN');
      const { rows: [rol] } = await cliente.query<{ autorizado: boolean }>(
        "SELECT arreglalo.tiene_rol($1::bigint, 'cliente') IS TRUE AS autorizado", [clienteId],
      );
      if (!rol?.autorizado) throw new ForbiddenException('Esta sección es para cuentas de cliente.');
      let trabajador: { id: string; nombre: string } | null = null;
      if (reservaId) {
        const { rows: [contratacion] } = await cliente.query<{ id: string; nombre: string; estado: string }>(
          `SELECT vc.trabajador_id::text AS id,
                  COALESCE(p.nombre, 'Trabajador #' || vc.trabajador_id::text) AS nombre,
                  vc.estado
           FROM arreglalo.v_contratacion vc
           LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = vc.trabajador_id
           WHERE vc.reserva_id = $1::bigint AND vc.cliente_id = $2::bigint`, [reservaId, clienteId],
        );
        if (!contratacion) throw new NotFoundException('No se encontró esa reserva de tu cuenta.');
        trabajador = contratacion;
      }
      const { rows: [fila] } = await cliente.query<QuejaCliente>(
        `INSERT INTO arreglalo.queja_cliente (cliente_id, reserva_id, categoria, descripcion)
         VALUES ($1::bigint, $2::bigint, $3, $4)
         RETURNING queja_id::text AS id, cliente_id::text AS "clienteId", $5::text AS cliente,
                   reserva_id::text AS "reservaId", categoria, $6::text AS "trabajadorId",
                   $7::text AS "trabajadorNombre", descripcion, estado,
                   respuesta, presentada_en AS "presentadaEn", actualizada_en AS "actualizadaEn"`,
        [clienteId, reservaId, categoria, descripcion,
          (await cliente.query<{ nombre: string }>('SELECT nombre FROM arreglalo.perfil_usuario WHERE usuario_id = $1::bigint', [clienteId])).rows[0]?.nombre || 'Cliente',
          trabajador?.id || null, trabajador?.nombre || null],
      );
      await cliente.query('COMMIT');
      if (!fila) throw new Error('No se pudo registrar tu queja.');
      return fila;
    } catch (error) {
      try { await cliente.query('ROLLBACK'); } catch { /* conexión con error */ }
      throw error;
    } finally { cliente.release(); }
  }

  async listarReservasCliente(clienteId: string): Promise<ReservaTrabajadorQueja[]> {
    const { rows } = await this.db.pool.query<ReservaTrabajadorQueja>(
      `SELECT vc.reserva_id::text AS "reservaId", vc.trabajador_id::text AS "trabajadorId",
              COALESCE(p.nombre, 'Trabajador #' || vc.trabajador_id::text) AS "trabajadorNombre",
              vc.estado, vc.inicio_programado::text AS "inicioProgramado"
       FROM arreglalo.v_contratacion vc
       LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = vc.trabajador_id
       WHERE vc.cliente_id = $1::bigint
       ORDER BY vc.inicio_programado DESC NULLS LAST, vc.reserva_id DESC`, [clienteId],
    );
    return rows;
  }

  async listarPropias(clienteId: string): Promise<QuejaCliente[]> {
    const { rows } = await this.db.pool.query<QuejaCliente>(
      `SELECT q.queja_id::text AS id, q.cliente_id::text AS "clienteId",
              COALESCE(p.nombre, 'Cliente #' || q.cliente_id::text) AS cliente,
              q.reserva_id::text AS "reservaId", q.categoria,
              vc.trabajador_id::text AS "trabajadorId",
              CASE WHEN vc.trabajador_id IS NULL THEN NULL
                   ELSE COALESCE(pt.nombre, 'Trabajador #' || vc.trabajador_id::text) END AS "trabajadorNombre",
              q.descripcion, q.estado,
              q.respuesta, q.presentada_en AS "presentadaEn", q.actualizada_en AS "actualizadaEn"
       FROM arreglalo.queja_cliente q
       LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = q.cliente_id
       LEFT JOIN arreglalo.v_contratacion vc ON vc.reserva_id = q.reserva_id
       LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id = vc.trabajador_id
       WHERE q.cliente_id = $1::bigint ORDER BY q.presentada_en DESC, q.queja_id DESC`, [clienteId],
    );
    return rows;
  }

  async listarAdministracion(actorId: string): Promise<QuejaCliente[]> {
    await this.comprobarAdministrador(actorId);
    const { rows } = await this.db.pool.query<QuejaCliente>(
      `SELECT q.queja_id::text AS id, q.cliente_id::text AS "clienteId",
              COALESCE(p.nombre, 'Cliente #' || q.cliente_id::text) AS cliente,
              q.reserva_id::text AS "reservaId", q.categoria,
              vc.trabajador_id::text AS "trabajadorId",
              CASE WHEN vc.trabajador_id IS NULL THEN NULL
                   ELSE COALESCE(pt.nombre, 'Trabajador #' || vc.trabajador_id::text) END AS "trabajadorNombre",
              q.descripcion, q.estado,
              q.respuesta, q.presentada_en AS "presentadaEn", q.actualizada_en AS "actualizadaEn"
       FROM arreglalo.queja_cliente q
       LEFT JOIN arreglalo.perfil_usuario p ON p.usuario_id = q.cliente_id
       LEFT JOIN arreglalo.v_contratacion vc ON vc.reserva_id = q.reserva_id
       LEFT JOIN arreglalo.perfil_usuario pt ON pt.usuario_id = vc.trabajador_id
       ORDER BY CASE q.estado WHEN 'abierta' THEN 0 WHEN 'en_revision' THEN 1 ELSE 2 END,
                q.presentada_en ASC, q.queja_id ASC`,
    );
    return rows;
  }

  async responder(actorId: string, quejaId: string, respuesta: string, cerrar: boolean): Promise<void> {
    const cliente = await this.db.pool.connect();
    try {
      await cliente.query('BEGIN');
      await this.comprobarAdministrador(actorId, cliente);
      const estado = cerrar ? 'cerrada' : 'respondida';
      const { rowCount } = await cliente.query(
        `UPDATE arreglalo.queja_cliente SET estado = $2, respuesta = $3,
             respondida_por_id = $4::bigint, respondida_en = clock_timestamp(), actualizada_en = clock_timestamp()
         WHERE queja_id = $1::bigint AND estado <> 'cerrada'`,
        [quejaId, estado, respuesta, actorId],
      );
      if (!rowCount) throw new ConflictException('La queja no existe o ya está cerrada.');
      await cliente.query(
        `INSERT INTO arreglalo.historial_queja_cliente (queja_id, actor_id, estado, respuesta)
         VALUES ($1::bigint, $2::bigint, $3, $4)`, [quejaId, actorId, estado, respuesta],
      );
      await cliente.query('COMMIT');
    } catch (error) {
      try { await cliente.query('ROLLBACK'); } catch { /* conexión con error */ }
      throw error;
    } finally { cliente.release(); }
  }

  private async comprobarAdministrador(actorId: string, conexion: Pool | PoolClient = this.db.pool): Promise<void> {
    try {
      const { rows: [fila] } = await conexion.query<{ autorizado: boolean }>(
        'SELECT arreglalo.es_administrador($1::bigint) IS TRUE AS autorizado', [actorId],
      );
      if (!fila?.autorizado) throw new ForbiddenException('Se requiere un administrador activo.');
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException('No se pudo comprobar los permisos de administración.');
    }
  }
}
