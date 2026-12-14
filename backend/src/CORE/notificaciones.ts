/**
 * Contrato de la bandeja de avisos.
 *
 * El servicio depende de esta abstracción. La conexión a PostgreSQL, el SQL y
 * el canal LISTEN viven en INFRASTRUCTURE, igual que en el resto del proyecto.
 */
import type { Observable } from 'rxjs';

export interface Aviso {
  id: string;
  tipo: string;
  mensaje: string;
  modulo: string | null;
  recursoId: string | null;
  creadaEn: Date;
  leida: boolean;
}

export interface Bandeja {
  usuarioId: string;
  pendientes: number;
  avisos: Aviso[];
}

export abstract class NotificacionesRepository {
  /**
   * Destinatario de cada cambio en la bandeja. Un null significa que la
   * escucha se reanudó: quien esté conectado debe volver a consultar porque
   * pudo perderse avisos durante la interrupción.
   */
  abstract get cambios(): Observable<string | null>;

  abstract listar(usuario: string): Promise<Bandeja>;

  /** Marca un aviso como leído. Repetirlo no mueve la fecha registrada. */
  abstract leer(usuario: string, id: string): Promise<void>;
}
