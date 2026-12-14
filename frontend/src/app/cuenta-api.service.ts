import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface PerfilCuenta {
  usuarioId: string; estado: string; roles: string[]; nombre: string;
  telefono: string | null; correoContacto: string | null; direccion: string | null;
  zonaId: string | null; zonaNombre: string | null;
}
export interface ZonaRegistro { id: string; nombre: string; }
export interface DatosPerfil { nombre: string; telefono: string; correoContacto: string; direccion: string; zonaId: string; }
export interface CredencialesCuenta {
  nombre: string; identificadorAcceso: string; contrasena: string;
  rol: 'cliente' | 'trabajador'; zonaId: string; telefono: string;
  correoContacto: string; direccion: string;
}
export type DatosInicioSesion = Pick<CredencialesCuenta, 'identificadorAcceso' | 'contrasena'>;

/** Adaptador entre la interfaz y los endpoints de cuenta y sesión. */
@Injectable({ providedIn: 'root' })
export class CuentaApiService {
  private readonly ruta = '/api/usuarios';
  constructor(private readonly http: HttpClient) {}
  obtenerPerfil(): Observable<PerfilCuenta> { return this.http.get<PerfilCuenta>(this.ruta + '/perfil'); }
  obtenerZonas(): Observable<ZonaRegistro[]> { return this.http.get<ZonaRegistro[]>(this.ruta + '/zonas'); }
  actualizarPerfil(datos: DatosPerfil): Observable<PerfilCuenta> { return this.http.put<PerfilCuenta>(this.ruta + '/perfil', datos); }
  registrar(datos: CredencialesCuenta): Observable<void> { return this.http.post<void>(this.ruta + '/registro', datos); }
  iniciarSesion(datos: DatosInicioSesion): Observable<void> { return this.http.post<void>(this.ruta + '/sesion', datos); }
  baja(password: string): Observable<void> { return this.http.post<void>(this.ruta + '/baja', { password }); }
  cerrarSesion(): Observable<void> { return this.http.post<void>(this.ruta + '/sesion/cerrar', {}); }
}
