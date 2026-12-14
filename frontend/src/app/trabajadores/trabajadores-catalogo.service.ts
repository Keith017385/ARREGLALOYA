import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface TrabajadorCatalogo {
  id: string; nombre: string; zonaId: string; zona: string;
  opiniones: number; puntuacion: string | null; trabajosCompletados: number;
}
export interface TrabajadorConocido extends TrabajadorCatalogo {
  reservasCompartidas: number; ultimoServicio: string | null;
  categoriaId: string | null; categoriaNombre: string | null; disponible: boolean;
}

/** Acceso a los listados de profesionales; no contiene estado de pantalla. */
@Injectable({ providedIn: 'root' })
export class TrabajadoresCatalogoService {
  constructor(private readonly http: HttpClient) {}
  buscarPorCategoria(categoriaId: string): Observable<TrabajadorCatalogo[]> {
    return this.http.get<TrabajadorCatalogo[]>('/api/catalogo/trabajadores', { params: { categoriaId } });
  }
  conocidos(): Observable<TrabajadorConocido[]> { return this.http.get<TrabajadorConocido[]>('/api/catalogo/mis-trabajadores'); }
}
