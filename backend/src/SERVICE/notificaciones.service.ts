import { Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Client } from 'pg';
import { Subject, filter, map } from 'rxjs';
import { DbService } from '../INFRASTRUCTURE/db.service';

@Injectable()
export class NotificacionesService implements OnModuleInit, OnModuleDestroy {
  private readonly cambios = new Subject<string | null>();
  private escucha?: Client;
  private reintento?: NodeJS.Timeout;
  private detenido = false;

  constructor(private readonly db: DbService) {}

  onModuleInit() { void this.conectar(); }

  // LISTEN necesita una sesión estable. Todas las pestañas comparten esta conexión.
  private async conectar() {
    const cliente = new Client({ connectionTimeoutMillis: 5000, keepAlive: true });
    this.escucha = cliente;
    const reconectar = () => {
      if (this.detenido || this.escucha !== cliente) return;
      this.escucha = undefined;
      void cliente.end().catch(() => undefined);
      Logger.warn('Se reintentará la escucha de notificaciones.', 'Notificaciones');
      this.reintento = setTimeout(() => void this.conectar(), 5000);
    };
    cliente.on('error', reconectar);
    cliente.on('end', reconectar);
    cliente.on('notification', aviso => {
      if (aviso.channel === 'arreglalo_bandeja' && aviso.payload) this.cambios.next(aviso.payload);
    });
    try {
      await cliente.connect();
      await cliente.query('LISTEN arreglalo_bandeja');
      this.cambios.next(null); // recuperar cambios durante la interrupción
    } catch { reconectar(); }
  }

  async onModuleDestroy() {
    this.detenido = true;
    clearTimeout(this.reintento);
    this.cambios.complete();
    await this.escucha?.end();
  }

  eventos(usuario: string) {
    return this.cambios.pipe(
      filter(id => id === null || id === usuario),
      map(() => ({ data: 'actualizar' })),
    );
  }

  async listar(usuario: string) {
    const { rows } = await this.db.pool.query(`
      SELECT notificacion_id::text AS id, tipo, mensaje, modulo, recurso_id::text AS "recursoId", creada_en AS "creadaEn",
             leida_en IS NOT NULL AS leida, count(*) FILTER (WHERE leida_en IS NULL) OVER ()::int AS pendientes
        FROM arreglalo.notificacion WHERE usuario_id=$1
        ORDER BY (leida_en IS NULL) DESC, notificacion_id DESC LIMIT 30`, [usuario]);
    return { usuarioId: usuario, pendientes: rows[0]?.pendientes ?? 0,
      avisos: rows.map(({ pendientes, ...aviso }) => aviso) };
  }

  async leer(usuario: string, id: string) {
    const resultado = await this.db.pool.query(`
      UPDATE arreglalo.notificacion SET leida_en=clock_timestamp()
       WHERE usuario_id=$1 AND notificacion_id=$2 AND leida_en IS NULL`, [usuario, id]);
    if (!resultado.rowCount) {
      const existe = await this.db.pool.query(
        'SELECT 1 FROM arreglalo.notificacion WHERE usuario_id=$1 AND notificacion_id=$2', [usuario,id]);
      if (!existe.rowCount) throw new NotFoundException('Notificación no encontrada.');
    }
  }
}
