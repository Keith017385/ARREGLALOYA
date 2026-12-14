import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

export interface EstadoFotoPerfil {
  tieneFoto: boolean;
  /** Verdadero cuando el rol de la persona exige foto. */
  obligatoria: boolean;
  cargadaEn: string | null;
}

@Injectable({ providedIn: 'root' })
export class FotoPerfilService {
  constructor(private readonly http: HttpClient) {}

  estado(): Observable<EstadoFotoPerfil> {
    return this.http.get<EstadoFotoPerfil>('/api/perfil/foto/estado');
  }

  subir(archivo: File): Observable<EstadoFotoPerfil> {
    const cuerpo = new FormData();
    cuerpo.append('foto', archivo, archivo.name);
    return this.http.post<EstadoFotoPerfil>('/api/perfil/foto', cuerpo);
  }

  quitar(): Observable<EstadoFotoPerfil> {
    return this.http.delete<EstadoFotoPerfil>('/api/perfil/foto');
  }
}
