import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'pg';
import { Observable, Subject } from 'rxjs';

import { DbService } from './db.service';
import { falloDeConsulta } from './fallo-consulta';
import { Bandeja, NotificacionesRepository } from '../CORE/notificaciones';

@Injectable()
export class PostgresNotificacionesRepository
  extends NotificacionesRepository
  implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PostgresNotificacionesRepository.name);
  private readonly aviso = new Subject<string | null>();
  private escucha?: Client;
  private reintento?: NodeJS.Timeout;
  private detenido = false;

  constructor(private readonly db: DbService) {
    super();
  }

  get cambios(): Observable<string | null> {
    return this.aviso.asObservable();
  }

  onModuleInit(): void {
    void this.conectar();
  }

  /**
   * LISTEN necesita una sesión estable y propia, no una del pool, que reparte
   * conexiones entre consultas. Todas las pestañas comparten esta escucha.
   */
  private async conectar(): Promise<void> {
    const cliente = new Client({ connectionTimeoutMillis: 5000, keepAlive: true });
    this.escucha = cliente;
    const reconectar = () => {
      if (this.detenido || this.escucha !== cliente) return;
      this.escucha = undefined;
      void cliente.end().catch(() => undefined);
      this.logger.warn('Se reintentará la escucha de notificaciones.');
      this.reintento = setTimeout(() => void this.conectar(), 5000);
    };
    cliente.on('error', reconectar);
    cliente.on('end', reconectar);
    cliente.on('notification', aviso => {
      if (aviso.channel === 'arreglalo_bandeja' && aviso.payload) this.aviso.next(aviso.payload);
    });
    try {
      await cliente.connect();
      await cliente.query('LISTEN arreglalo_bandeja');
      this.aviso.next(null); // recuperar los cambios de la interrupción
    } catch {
      reconectar();
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.detenido = true;
    clearTimeout(this.reintento);
    this.aviso.complete();
    await this.escucha?.end();
  }

  async listar(usuario: string): Promise<Bandeja> {
    try {
      const { rows } = await this.db.pool.query(`
        SELECT notificacion_id::text AS id, tipo, mensaje, modulo, recurso_id::text AS "recursoId", creada_en AS "creadaEn",
               leida_en IS NOT NULL AS leida, count(*) FILTER (WHERE leida_en IS NULL) OVER ()::int AS pendientes
          FROM arreglalo.notificacion WHERE usuario_id=$1
          ORDER BY (leida_en IS NULL) DESC, notificacion_id DESC LIMIT 30`, [usuario]);
      return {
        usuarioId: usuario,
        pendientes: rows[0]?.pendientes ?? 0,
        avisos: rows.map(({ pendientes, ...aviso }) => aviso),
      };
    } catch (error) {
      throw falloDeConsulta(this.logger, 'consultar la bandeja de avisos', error,
        'No se pudo consultar los avisos.');
    }
  }

  async leer(usuario: string, id: string): Promise<void> {
    let marcados: number | null;
    try {
      const resultado = await this.db.pool.query(`
        UPDATE arreglalo.notificacion SET leida_en=clock_timestamp()
         WHERE usuario_id=$1 AND notificacion_id=$2 AND leida_en IS NULL`, [usuario, id]);
      marcados = resultado.rowCount;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'registrar la lectura de un aviso', error,
        'No se pudo registrar la lectura.');
    }
    if (marcados) return;
    // Sin filas actualizadas hay dos casos distintos: ya estaba leído, que no
    // es un error, o el aviso no es de este usuario.
    let existe: number | null;
    try {
      const resultado = await this.db.pool.query(
        'SELECT 1 FROM arreglalo.notificacion WHERE usuario_id=$1 AND notificacion_id=$2', [usuario, id]);
      existe = resultado.rowCount;
    } catch (error) {
      throw falloDeConsulta(this.logger, 'comprobar un aviso', error,
        'No se pudo registrar la lectura.');
    }
    if (!existe) throw new NotFoundException('Notificación no encontrada.');
  }
}
