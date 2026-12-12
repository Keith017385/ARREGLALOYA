import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';

export interface QuejaCliente {
  id: string; cliente: string; clienteId: string; reservaId: string | null; categoria: string;
  trabajadorId: string | null; trabajadorNombre: string | null;
  descripcion: string; estado: 'abierta' | 'en_revision' | 'respondida' | 'cerrada';
  respuesta: string | null; presentadaEn: string; actualizadaEn: string;
}
export interface ReservaTrabajadorQueja {
  reservaId: string; trabajadorId: string; trabajadorNombre: string; estado: string; inicioProgramado: string | null;
}

@Injectable({ providedIn: 'root' })
export class SoporteClienteApiService {
  constructor(private readonly http: HttpClient) {}
  listarReservasCliente() { return this.http.get<ReservaTrabajadorQueja[]>('/api/cliente/quejas/reservas'); }
  listarPropias() { return this.http.get<QuejaCliente[]>('/api/cliente/quejas'); }
  crear(datos: { reservaId: string | null; categoria: string; descripcion: string }) {
    return this.http.post<QuejaCliente>('/api/cliente/quejas', datos);
  }
  listarAdministracion() { return this.http.get<QuejaCliente[]>('/api/administracion/quejas-clientes'); }
  responder(id: string, respuesta: string, cerrar: boolean) {
    return this.http.post('/api/administracion/quejas-clientes/' + encodeURIComponent(id) + '/respuesta', { respuesta, cerrar });
  }
}
