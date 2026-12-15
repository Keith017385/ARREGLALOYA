import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Administrador } from './administrador';

@Injectable({ providedIn: 'root' })
export class AltaAdministradoresService {
  constructor(private readonly http: HttpClient) {}

  listar(): Observable<Administrador[]> {
    return this.http.get<Administrador[]>('/api/superadministracion/administradores');
  }

  crear(datos: {
    nombre: string;
    identificadorAcceso: string;
    contrasena: string;
    telefono?: string;
    correoContacto?: string;
  }): Observable<Administrador> {
    return this.http.post<Administrador>('/api/superadministracion/administradores', datos);
  }
}
