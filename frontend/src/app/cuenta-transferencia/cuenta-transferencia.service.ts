import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CuentaTransferencia } from './cuenta-transferencia';

@Injectable({ providedIn: 'root' })
export class CuentaTransferenciaService {
  constructor(private readonly http: HttpClient) {}

  obtener(): Observable<CuentaTransferencia> {
    return this.http.get<CuentaTransferencia>('/api/superadministracion/cuenta-transferencia');
  }

  guardar(datos: { banco: string; titular: string; numeroCuenta: string }): Observable<CuentaTransferencia> {
    return this.http.put<CuentaTransferencia>('/api/superadministracion/cuenta-transferencia', datos);
  }

  subirQr(archivo: File): Observable<CuentaTransferencia> {
    const cuerpo = new FormData();
    cuerpo.append('qr', archivo, archivo.name);
    return this.http.post<CuentaTransferencia>('/api/superadministracion/cuenta-transferencia/qr', cuerpo);
  }

  quitarQr(): Observable<CuentaTransferencia> {
    return this.http.delete<CuentaTransferencia>('/api/superadministracion/cuenta-transferencia/qr');
  }
}
