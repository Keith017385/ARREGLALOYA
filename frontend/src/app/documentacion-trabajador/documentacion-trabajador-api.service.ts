import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';

export type ResultadoDocumento = 'aprobado' | 'rechazado' | 'requiere_informacion';
export interface DocumentoTrabajador { documentoId: string; trabajadorId: string; trabajadorNombre: string; tipo: string; referenciaArchivo: string; presentadoEn: string; resultado: ResultadoDocumento | null; motivoRevision: string | null; revisadoEn: string | null; revisorNombre: string | null; }
export interface PerfilTrabajadorPendiente { revisionId: string; trabajadorId: string; nombre: string | null; telefono: string | null; correoContacto: string | null; direccion: string | null; zonaId: string | null; zona: string | null; presentadoEn: string; }
export interface DatosEdicionPerfil { nombre: string; telefono: string; correoContacto: string; direccion: string; zonaId: string; }
export interface ZonaPerfil { id: string; nombre: string; }

@Injectable({ providedIn: 'root' })
export class DocumentacionTrabajadorApiService {
  private readonly base = '/api/administracion';
  constructor(private readonly http: HttpClient) {}
  listarDocumentos(estado: string) { return this.http.get<DocumentoTrabajador[]>(`${this.base}/documentacion-trabajadores`, { params: new HttpParams().set('estado', estado) }); }
  revisarDocumento(documentoId: string, resultado: ResultadoDocumento, motivo: string) { return this.http.post(`${this.base}/documentacion-trabajadores/${encodeURIComponent(documentoId)}/revision`, { resultado, motivo }); }
  listarPerfilesPendientes() { return this.http.get<PerfilTrabajadorPendiente[]>(`${this.base}/perfiles-trabajador-pendientes`); }
  listarZonas() { return this.http.get<ZonaPerfil[]>('/api/usuarios/zonas'); }
  actualizarPerfilPendiente(revisionId: string, datos: DatosEdicionPerfil) { return this.http.put<PerfilTrabajadorPendiente>(`${this.base}/perfiles-trabajador/${encodeURIComponent(revisionId)}`, datos); }
  resolverPerfil(revisionId: string, decision: 'aprobado' | 'rechazado', motivo: string) { return this.http.post(`${this.base}/perfiles-trabajador/${encodeURIComponent(revisionId)}/resolucion`, { decision, motivo }); }
}
