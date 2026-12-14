import { Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Aviso { modulo: string; recursoId: string; id: string; mensaje: string; creadaEn: string; leida: boolean; }
export interface Bandeja { usuarioId: string; pendientes: number; avisos: Aviso[]; }

/** Encapsula HTTP y EventSource de notificaciones; la vista decide cómo presentarlos. */
@Injectable({ providedIn: 'root' })
export class NotificacionesService {
  private readonly ruta = '/api/notificaciones';
  constructor(private readonly http: HttpClient, private readonly zona: NgZone) {}

  obtenerBandeja(): Observable<Bandeja> { return this.http.get<Bandeja>(this.ruta); }
  marcarLeida(id: string): Observable<void> { return this.http.post<void>(this.ruta + '/' + encodeURIComponent(id) + '/lectura', {}); }

  escuchar(): Observable<boolean> {
    return new Observable<boolean>(observador => {
      const canal = new EventSource(this.ruta + '/eventos');
      canal.onopen = () => this.zona.run(() => observador.next(true));
      canal.onmessage = () => this.zona.run(() => observador.next(true));
      canal.onerror = () => this.zona.run(() => observador.next(false));
      return () => canal.close();
    });
  }
}
