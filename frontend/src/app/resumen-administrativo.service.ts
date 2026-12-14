import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

export interface ResumenPendientes { [modulo: string]: number | null; }
type Fila = { estado?: string };
type Filtro = (fila: Fila) => boolean;

/** Consulta y normaliza los contadores que muestran los paneles administrativos. */
@Injectable({ providedIn: 'root' })
export class ResumenAdministrativoService {
  constructor(private readonly http: HttpClient) {}
  cargar(area: string): Observable<ResumenPendientes> {
    const superadmin = area === 'panel-superadministracion';
    const claves = superadmin
      ? ['gestion-devoluciones-super', 'revisiones-asistencia', 'candidatos-asistencia']
      : ['documentacion-trabajador', 'quejas-clientes', 'gestion-reclamos', 'revision-pagos', 'verificar-anticipos', 'incidentes', 'apelaciones-administracion', 'aprobacion-desembolsos', 'gestion-devoluciones'];
    const consultas = superadmin ? [
      this.contar('/api/administracion/devoluciones', undefined, fila => fila.estado === 'escalada'),
      this.contar('/api/superadministracion/revisiones-asistencia'),
      this.contar('/api/superadministracion/candidatos-escalamiento/asistencia'),
    ] : [
      forkJoin([
        this.contar('/api/administracion/documentacion-trabajadores', { estado: 'pendiente' }),
        this.contar('/api/administracion/perfiles-trabajador-pendientes'),
      ]).pipe(map(c => c[0] === null || c[1] === null ? null : Number(c[0]) + Number(c[1]))),
      this.contar('/api/administracion/quejas-clientes', undefined, fila => fila.estado !== 'cerrada'),
      this.contar('/api/administracion/reclamos', { estado: 'todos' }, fila => fila.estado !== 'resuelto'),
      this.http.get<{ total: number }>('/api/administracion/discrepancias-pago/pendientes').pipe(map(r => r.total), catchError(() => of(null))),
      this.contar('/api/administracion/anticipos-pendientes'),
      this.http.get<{ total: number }>('/api/administracion/incidentes/pendientes').pipe(map(r => r.total), catchError(() => of(null))),
      this.contar('/api/administracion/apelaciones-sanciones'),
      this.contar('/api/administracion/desembolsos'),
      this.contar('/api/administracion/devoluciones', undefined, fila => ['solicitada', 'esperando_trabajador', 'respuesta_recibida', 'sin_respuesta', 'en_revision'].includes(fila.estado || '')),
    ];
    return forkJoin(consultas).pipe(map(valores => {
      const resumen: ResumenPendientes = {};
      claves.forEach((clave, i) => { resumen[clave] = valores[i]; });
      return resumen;
    }), catchError(() => {
      const resumen: ResumenPendientes = {};
      claves.forEach(clave => { resumen[clave] = null; });
      return of(resumen);
    }));
  }
  private contar(ruta: string, params?: { [clave: string]: string }, filtro?: Filtro): Observable<number | null> {
    const opciones = params ? { params: new HttpParams({ fromObject: params }) } : {};
    return this.http.get<Fila[]>(ruta, opciones).pipe(
      map(filas => {
        if (!Array.isArray(filas)) { throw new Error('Respuesta inválida'); }
        return filtro ? filas.filter(filtro).length : filas.length;
      }),
      catchError(() => of(null)),
    );
  }
}
