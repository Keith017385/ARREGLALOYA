import { Injectable, Logger } from '@nestjs/common';

import { DbService } from './db.service';
import { falloDeConsulta } from './fallo-consulta';
import { EstadoFotoPerfil, FotoPerfilRepository, fotoObligatoria } from '../CORE/foto-perfil';
import type { ImagenAdjunta } from '../CORE/imagen-adjunta';

/** Los roles salen de la base; qué rol exige foto lo decide CORE. */
const ESTADO = `
  SELECT p.foto_imagen IS NOT NULL AS "tieneFoto",
         p.foto_cargada_en AS "cargadaEn",
         ARRAY(SELECT r.codigo
                 FROM arreglalo.usuario_rol ur
                 JOIN arreglalo.rol r USING (rol_id)
                WHERE ur.usuario_id = p.usuario_id) AS roles
    FROM arreglalo.perfil_usuario p
   WHERE p.usuario_id = $1::bigint`;

interface FilaEstado {
  tieneFoto: boolean;
  cargadaEn: Date | null;
  roles: string[] | null;
}

function esColumnaAusente(error: unknown): boolean {
  const codigo = typeof error === 'object' && error !== null && 'code' in error
    ? (error as { code: unknown }).code : null;
  return codigo === '42703' || codigo === '42P01';
}

@Injectable()
export class PostgresFotoPerfilRepository extends FotoPerfilRepository {
  private readonly logger = new Logger(PostgresFotoPerfilRepository.name);

  constructor(private readonly db: DbService) {
    super();
  }

  async estado(usuarioId: string): Promise<EstadoFotoPerfil | null> {
    try {
      const { rows } = await this.db.pool.query<FilaEstado>(ESTADO, [usuarioId]);
      return rows.length ? this.traducir(rows[0]) : null;
    } catch (error) {
      // Con la migración 25 sin aplicar, el perfil sigue abriendo sin foto.
      if (esColumnaAusente(error)) {
        this.logger.warn('Falta aplicar database/25_cuenta_transferencia_y_foto_perfil.sql.');
        return null;
      }
      throw falloDeConsulta(this.logger, 'consultar la foto de perfil', error,
        'No se pudo consultar la foto de perfil.');
    }
  }

  async leer(usuarioId: string): Promise<ImagenAdjunta | null> {
    try {
      const { rows } = await this.db.pool.query(`
        SELECT foto_nombre AS "nombreArchivo", foto_mime AS "mimeType", foto_imagen AS contenido
          FROM arreglalo.perfil_usuario
         WHERE usuario_id = $1::bigint AND foto_imagen IS NOT NULL`, [usuarioId]);
      return rows[0] ?? null;
    } catch (error) {
      if (esColumnaAusente(error)) return null;
      throw falloDeConsulta(this.logger, 'consultar la foto de perfil', error,
        'No se pudo consultar la foto de perfil.');
    }
  }

  guardar(usuarioId: string, imagen: ImagenAdjunta): Promise<EstadoFotoPerfil | null> {
    return this.escribir('guardar la foto de perfil', `
      UPDATE arreglalo.perfil_usuario
         SET foto_nombre = $2, foto_mime = $3, foto_imagen = $4, foto_cargada_en = clock_timestamp()
       WHERE usuario_id = $1::bigint`,
      [usuarioId, imagen.nombreArchivo, imagen.mimeType, imagen.contenido], usuarioId);
  }

  quitar(usuarioId: string): Promise<EstadoFotoPerfil | null> {
    return this.escribir('quitar la foto de perfil', `
      UPDATE arreglalo.perfil_usuario
         SET foto_nombre = NULL, foto_mime = NULL, foto_imagen = NULL, foto_cargada_en = NULL
       WHERE usuario_id = $1::bigint`, [usuarioId], usuarioId);
  }

  private async escribir(accion: string, sql: string, valores: unknown[], usuarioId: string) {
    try {
      const { rowCount } = await this.db.pool.query(sql, valores);
      return rowCount ? this.estado(usuarioId) : null;
    } catch (error) {
      throw falloDeConsulta(this.logger, accion, error, `No se pudo ${accion}.`);
    }
  }

  private traducir(fila: FilaEstado): EstadoFotoPerfil {
    return {
      tieneFoto: fila.tieneFoto,
      obligatoria: fotoObligatoria(fila.roles ?? []),
      cargadaEn: fila.cargadaEn,
    };
  }
}
