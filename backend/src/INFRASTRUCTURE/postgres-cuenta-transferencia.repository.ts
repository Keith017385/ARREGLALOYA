import { Injectable, Logger } from '@nestjs/common';

import { DbService } from './db.service';
import { falloDeConsulta } from './fallo-consulta';
import {
  CuentaTransferencia,
  CuentaTransferenciaRepository,
  DatosCuentaTransferencia,
} from '../CORE/cuenta-transferencia';
import type { ImagenAdjunta } from '../CORE/imagen-adjunta';

/** Columnas visibles. Los bytes del QR solo salen por `leerQr`. */
const COLUMNAS = `banco, titular, numero_cuenta AS "numeroCuenta",
         qr_imagen IS NOT NULL AS "tieneQr", actualizada_en AS "actualizadaEn"`;

/** Solo un superadministrador activo escribe. Sin permiso, no hay filas. */
const PERMISO = `arreglalo.tiene_rol($1::bigint, 'superadministrador') IS TRUE`;

const SIN_CONFIGURAR: CuentaTransferencia = {
  banco: null,
  titular: null,
  numeroCuenta: null,
  tieneQr: false,
  actualizadaEn: null,
};

function esTablaAusente(error: unknown): boolean {
  return typeof error === 'object' && error !== null
    && 'code' in error && (error as { code: unknown }).code === '42P01';
}

@Injectable()
export class PostgresCuentaTransferenciaRepository extends CuentaTransferenciaRepository {
  private readonly logger = new Logger(PostgresCuentaTransferenciaRepository.name);

  constructor(private readonly db: DbService) {
    super();
  }

  async leer(): Promise<CuentaTransferencia> {
    try {
      const { rows } = await this.db.pool.query(
        `SELECT ${COLUMNAS} FROM arreglalo.cuenta_transferencia WHERE cuenta_transferencia_id = 1`);
      return rows[0] ?? SIN_CONFIGURAR;
    } catch (error) {
      // Con la migración 25 todavía sin aplicar, la pantalla de pago debe
      // seguir abriendo y decir que falta configurar, no caerse.
      if (esTablaAusente(error)) {
        this.logger.warn('Falta aplicar database/25_cuenta_transferencia_y_foto_perfil.sql.');
        return SIN_CONFIGURAR;
      }
      throw falloDeConsulta(this.logger, 'consultar la cuenta de transferencia', error,
        'No se pudo consultar la cuenta de transferencia.');
    }
  }

  async leerParaEdicion(actorId: string): Promise<CuentaTransferencia | null> {
    try {
      const { rows } = await this.db.pool.query(
        `SELECT ${COLUMNAS} FROM arreglalo.cuenta_transferencia
          WHERE cuenta_transferencia_id = 1 AND ${PERMISO}`, [actorId]);
      return rows[0] ?? null;
    } catch (error) {
      if (esTablaAusente(error)) {
        this.logger.warn('Falta aplicar database/25_cuenta_transferencia_y_foto_perfil.sql.');
        return null;
      }
      throw falloDeConsulta(this.logger, 'consultar la cuenta de transferencia', error,
        'No se pudo consultar la cuenta de transferencia.');
    }
  }

  async guardar(actorId: string, datos: DatosCuentaTransferencia): Promise<CuentaTransferencia | null> {
    try {
      const { rows } = await this.db.pool.query(`
        UPDATE arreglalo.cuenta_transferencia
           SET banco = $2, titular = $3, numero_cuenta = $4,
               actualizada_en = clock_timestamp(), actualizada_por_id = $1::bigint
         WHERE cuenta_transferencia_id = 1 AND ${PERMISO}
        RETURNING ${COLUMNAS}`, [actorId, datos.banco, datos.titular, datos.numeroCuenta]);
      return rows[0] ?? null;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'guardar la cuenta de transferencia', error,
        'No se pudo guardar la cuenta de transferencia.');
    }
  }

  async leerQr(): Promise<ImagenAdjunta | null> {
    try {
      const { rows } = await this.db.pool.query(`
        SELECT qr_nombre AS "nombreArchivo", qr_mime AS "mimeType", qr_imagen AS contenido
          FROM arreglalo.cuenta_transferencia
         WHERE cuenta_transferencia_id = 1 AND qr_imagen IS NOT NULL`);
      return rows[0] ?? null;
    } catch (error) {
      if (esTablaAusente(error)) return null;
      throw falloDeConsulta(this.logger, 'consultar el QR de pago', error,
        'No se pudo consultar el QR de pago.');
    }
  }

  async guardarQr(actorId: string, imagen: ImagenAdjunta): Promise<CuentaTransferencia | null> {
    try {
      const { rows } = await this.db.pool.query(`
        UPDATE arreglalo.cuenta_transferencia
           SET qr_nombre = $2, qr_mime = $3, qr_imagen = $4,
               actualizada_en = clock_timestamp(), actualizada_por_id = $1::bigint
         WHERE cuenta_transferencia_id = 1 AND ${PERMISO}
        RETURNING ${COLUMNAS}`,
        [actorId, imagen.nombreArchivo, imagen.mimeType, imagen.contenido]);
      return rows[0] ?? null;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'guardar el QR de pago', error,
        'No se pudo guardar el QR de pago.');
    }
  }

  async quitarQr(actorId: string): Promise<CuentaTransferencia | null> {
    try {
      const { rows } = await this.db.pool.query(`
        UPDATE arreglalo.cuenta_transferencia
           SET qr_nombre = NULL, qr_mime = NULL, qr_imagen = NULL,
               actualizada_en = clock_timestamp(), actualizada_por_id = $1::bigint
         WHERE cuenta_transferencia_id = 1 AND ${PERMISO}
        RETURNING ${COLUMNAS}`, [actorId]);
      return rows[0] ?? null;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'quitar el QR de pago', error,
        'No se pudo quitar el QR de pago.');
    }
  }
}
