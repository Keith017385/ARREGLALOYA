import { Injectable } from '@nestjs/common';

import { DbService } from './db.service';

import {
  AdministradorCreado,
  AltaAdministradorRepository,
  NuevoAdministrador,
} from '../CORE/usuarios/alta-administrador';

/** Solo un superadministrador activo da de alta administradores. */
const PERMISO = `SELECT arreglalo.tiene_rol($1::bigint, 'superadministrador') IS TRUE AS autorizado`;

const DEVUELVE = `
  u.usuario_id::text AS "usuarioId",
  p.nombre AS nombre,
  c.identificador_acceso AS "identificadorAcceso",
  u.creado_en AS "creadoEn"
`;

@Injectable()
export class PostgresAltaAdministradorRepository extends AltaAdministradorRepository {
  constructor(private readonly db: DbService) {
    super();
  }

  async listar(actorId: string): Promise<AdministradorCreado[] | null> {
    const permiso = await this.db.pool.query<{ autorizado: boolean }>(PERMISO, [actorId]);
    if (permiso.rows[0]?.autorizado !== true) return null;

    const { rows } = await this.db.pool.query<AdministradorCreado>(
      `
      SELECT ${DEVUELVE}
      FROM arreglalo.usuario u
      JOIN arreglalo.perfil_usuario p ON p.usuario_id = u.usuario_id
      JOIN arreglalo.cuenta_acceso c ON c.usuario_id = u.usuario_id
      JOIN arreglalo.usuario_rol ur ON ur.usuario_id = u.usuario_id
      JOIN arreglalo.rol r ON r.rol_id = ur.rol_id
      WHERE r.codigo = 'administrador'
      ORDER BY u.creado_en DESC
      `,
    );
    return rows;
  }

  async crear(actorId: string, datos: NuevoAdministrador): Promise<AdministradorCreado | null> {
    const cliente = await this.db.pool.connect();

    try {
      await cliente.query('BEGIN');

      // El permiso se comprueba dentro de la transaccion: si el actor pierde el
      // rol justo en medio, la escritura no se queda a medias.
      const permiso = await cliente.query<{ autorizado: boolean }>(PERMISO, [actorId]);
      if (permiso.rows[0]?.autorizado !== true) {
        await cliente.query('ROLLBACK');
        return null;
      }

      // 1. La identidad.
      const creado = await cliente.query<{ usuarioId: string; creadoEn: Date }>(
        `
        INSERT INTO arreglalo.usuario (creado_en, estado)
        VALUES (NOW(), 'activo')
        RETURNING usuario_id::text AS "usuarioId", creado_en AS "creadoEn"
        `,
      );
      const usuario = creado.rows[0];
      if (!usuario) throw new Error('No se pudo crear el administrador');

      // 2. Con que inicia sesion.
      await cliente.query(
        `
        INSERT INTO arreglalo.cuenta_acceso
          (usuario_id, identificador_acceso, hash_credencial)
        VALUES ($1, $2, $3)
        `,
        [usuario.usuarioId, datos.identificadorAcceso, datos.hashCredencial],
      );

      // 3. Sus datos personales. La direccion no se pide: un administrador no
      // recibe visitas, a diferencia del trabajador.
      await cliente.query(
        `
        INSERT INTO arreglalo.perfil_usuario
          (usuario_id, nombre, telefono, correo_contacto, direccion)
        VALUES ($1, $2, $3, $4, NULL)
        `,
        [usuario.usuarioId, datos.nombre, datos.telefono, datos.correoContacto],
      );

      // 4. El rol. Si el codigo no existiera en arreglalo.rol no se insertaria
      // ninguna fila, y entonces la cuenta quedaria sin permisos: mejor fallar.
      const asignacion = await cliente.query(
        `
        INSERT INTO arreglalo.usuario_rol (usuario_id, rol_id)
        SELECT $1, rol_id FROM arreglalo.rol WHERE codigo = 'administrador'
        `,
        [usuario.usuarioId],
      );
      if (asignacion.rowCount !== 1) {
        throw new Error('No existe el rol administrador en la base');
      }

      await cliente.query('COMMIT');

      return {
        usuarioId: usuario.usuarioId,
        nombre: datos.nombre,
        identificadorAcceso: datos.identificadorAcceso,
        creadoEn: usuario.creadoEn,
      };
    } catch (error) {
      await cliente.query('ROLLBACK');
      throw error;
    } finally {
      cliente.release();
    }
  }
}
