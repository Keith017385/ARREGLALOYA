import { Component, OnInit } from '@angular/core';
import { CuentaTransferencia } from './cuenta-transferencia';
import { CuentaTransferenciaService } from './cuenta-transferencia.service';

/**
 * Edición de la cuenta a la que los clientes transfieren el anticipo.
 *
 * Antes vivía en el archivo de entorno del servidor y cambiarla obligaba a
 * reiniciar el backend. El QR es opcional y es lo único que decide si la
 * pantalla de pago ofrece esa vía.
 */
@Component({
  selector: 'app-cuenta-transferencia',
  templateUrl: './cuenta-transferencia.component.html',
})
export class CuentaTransferenciaComponent implements OnInit {
  cuenta: CuentaTransferencia | null = null;
  banco = '';
  titular = '';
  numeroCuenta = '';
  archivoQr: File | null = null;
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';
  /** Cambia tras cada subida para que el navegador no muestre el QR anterior. */
  versionQr = Date.now();

  constructor(private readonly cuentas: CuentaTransferenciaService) {}

  ngOnInit() { this.cargar(); }

  get configurada(): boolean {
    return Boolean(this.cuenta && this.cuenta.banco && this.cuenta.titular && this.cuenta.numeroCuenta);
  }

  get urlQr(): string {
    return '/api/cuenta-transferencia/qr?v=' + this.versionQr;
  }

  cargar() {
    this.cargando = true; this.error = '';
    this.cuentas.obtener().subscribe(
      cuenta => { this.recibir(cuenta); this.cargando = false; },
      e => { this.error = this.textoError(e, 'No pudimos cargar la cuenta.'); this.cargando = false; },
    );
  }

  guardar() {
    this.aplicar(
      this.cuentas.guardar({
        banco: this.banco.trim(),
        titular: this.titular.trim(),
        numeroCuenta: this.numeroCuenta.trim(),
      }),
      'Guardamos los datos de la cuenta.',
      'No pudimos guardar la cuenta.');
  }

  elegirQr(evento: Event) {
    const entrada = evento.target as HTMLInputElement;
    this.archivoQr = entrada.files && entrada.files.length ? entrada.files[0] : null;
    this.mensaje = '';
  }

  subirQr() {
    if (!this.archivoQr) { return; }
    this.aplicar(this.cuentas.subirQr(this.archivoQr), 'El QR ya aparece como forma de pago.',
      'No pudimos subir el QR.');
  }

  quitarQr() {
    if (!window.confirm('¿Quitar el QR? Los clientes volverán a ver solo los datos de la cuenta.')) { return; }
    this.aplicar(this.cuentas.quitarQr(), 'Quitamos el QR. La pantalla de pago queda como antes.',
      'No pudimos quitar el QR.');
  }

  private aplicar(llamada: any, exito: string, porDefecto: string) {
    this.guardando = true; this.error = ''; this.mensaje = '';
    llamada.subscribe(
      (cuenta: CuentaTransferencia) => {
        this.recibir(cuenta);
        this.archivoQr = null;
        this.versionQr = Date.now();
        this.mensaje = exito;
        this.guardando = false;
      },
      (e: any) => { this.error = this.textoError(e, porDefecto); this.guardando = false; },
    );
  }

  private recibir(cuenta: CuentaTransferencia) {
    this.cuenta = cuenta;
    this.banco = cuenta.banco || '';
    this.titular = cuenta.titular || '';
    this.numeroCuenta = cuenta.numeroCuenta || '';
  }

  private textoError(e: any, porDefecto: string): string {
    const detalle = e && e.error && e.error.message;
    // El framework contesta "Cannot GET /api/…" cuando la ruta no existe:
    // eso nombra lo de adentro y no le dice nada a quien lo lee.
    if (typeof detalle === 'string' && detalle && !/^Cannot [A-Z]+ /.test(detalle)) { return detalle; }
    if (Array.isArray(detalle) && detalle.length) { return String(detalle[0]); }
    return porDefecto;
  }
}
