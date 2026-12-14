import { Component, Input, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ComplementoAnticipoPendiente, SolicitudComplementoAnticipo, DecisionPrecio, EstadoCambioPrecio, ModificacionPrecioApiService, ResultadoDecisionPrecio,
} from './modificacion-precio-api.service';

@Component({
  selector: 'app-modificacion-precio-conectada',
  template: `
    <section class="empty-state" aria-label="Cambios de precio">
      <h2>Cambios de precio</h2>
      <p>Reserva #{{ reservaId }}</p>
      <p *ngIf="cargando" role="status">Consultando la reserva…</p>
      <p *ngIf="error" role="alert">{{ error }}</p>
      <ng-container *ngIf="estado as datos">
        <p><strong>Precio vigente:</strong> Bs {{ datos.precioVigente / 100 | number:'1.2-2' }}</p>
        <p *ngIf="!datos.enEjecucion">Solo se puede proponer un cambio mientras el servicio está en ejecución.</p>
        <ng-container *ngIf="datos.enEjecucion">
          <article *ngIf="datos.pendiente as propuesta">
            <h3>Propuesta pendiente</h3>
            <p><strong>Nuevo total:</strong> Bs {{ propuesta.precioPropuesto / 100 | number:'1.2-2' }}</p>
            <p><strong>Motivo:</strong> {{ propuesta.motivo }}</p>
            <p>El precio no cambia hasta que el cliente acepte.</p>
            <div class="change-actions" *ngIf="datos.rol === 'cliente'">
              <button class="btn" type="button" [disabled]="ocupado" (click)="decidir('ACEPTADA')">Aceptar nuevo total</button>
              <button class="btn btn-outline" type="button" [disabled]="ocupado" (click)="decidir('RECHAZADA')">Rechazar cambio</button>
            </div>
            <p *ngIf="datos.rol === 'trabajador'">Esperando la respuesta del cliente.</p>
          </article>
          <form *ngIf="datos.rol === 'trabajador' && !datos.pendiente" (ngSubmit)="proponer()" class="change-form">
            <label>Nuevo total en bolivianos
              <input name="nuevoTotal" inputmode="decimal" [(ngModel)]="importe" placeholder="Ej. 240,00" [disabled]="ocupado" required>
            </label>
            <label>Motivo del cambio
              <textarea name="motivo" [(ngModel)]="motivo" [disabled]="ocupado" required></textarea>
            </label>
            <button class="btn" type="submit" [disabled]="ocupado">Enviar propuesta al cliente</button>
          </form>
          <p *ngIf="datos.rol === 'cliente' && !datos.pendiente && !resultado">No hay cambios pendientes.</p>
        </ng-container>
      </ng-container>
      <div *ngIf="resultado as decision" role="status">
        <p>{{ decision.decision === 'ACEPTADA' ? 'Aceptaste el nuevo total' : 'El precio se mantiene' }}: <strong>Bs {{ decision.precioVigente / 100 | number:'1.2-2' }}</strong>.</p>
      </div>
      <article *ngIf="fondo as detalle">
        <h3>Anticipo de la reserva</h3>
        <p>Objetivo Bs {{ detalle.anticipoObjetivo | number:'1.2-2' }} · Acreditado Bs {{ detalle.anticipoRecibido | number:'1.2-2' }}</p>
        <ng-container *ngIf="complementoPendiente > 0">
          <p>Complemento pendiente <strong>Bs {{ complementoPendiente | number:'1.2-2' }}</strong></p>
          <p>Si ya transferiste, solicita la conciliación antes de volver a pagar.</p>
          <p *ngIf="estado?.pendiente">Primero responde al cambio de precio pendiente.</p>
          <p *ngIf="detalle.estadoComprobante === 'pendiente'" role="status">Comprobante en revisión. No repitas la transferencia.</p>
          <p *ngIf="detalle.motivoRechazo" role="alert">Comprobante rechazado. {{ detalle.motivoRechazo }}</p>
          <p *ngIf="!detalle.instrucciones.configurado">Administración debe configurar la cuenta de destino.</p>
          <button *ngIf="!estado?.pendiente && !solicitud && detalle.estadoComprobante !== 'pendiente' && detalle.instrucciones.configurado" type="button" class="btn" [disabled]="ocupado" (click)="solicitar()">
            Solicitar complemento
          </button>
          <p *ngIf="solicitud as registro" role="status">
            Solicitud #{{ registro.solicitudId }} {{ registro.reutilizada ? 'ya existente' : 'registrada' }}
            por Bs {{ registro.importeSolicitado | number:'1.2-2' }}. Esta solicitud no cobra ni acredita dinero.
          </p>
          <div *ngIf="solicitud && !avisoFondo && detalle.instrucciones.configurado">
            <p *ngIf="detalle.instrucciones.modoDemo" role="alert">Demostración. No realices transferencias reales.</p>
            <p>Banco {{ detalle.instrucciones.banco }} · Titular {{ detalle.instrucciones.beneficiario }} · Cuenta {{ detalle.instrucciones.cuenta }}</p>
            <img *ngIf="detalle.instrucciones.tieneQr" class="payment-qr" src="/api/cuenta-transferencia/qr"
                 alt="Código QR para transferir el complemento" width="180" height="180">
            <label>Comprobante de transferencia (PDF, PNG o JPEG, máximo 5 MB)
              <input type="file" #archivo accept="application/pdf,image/png,image/jpeg" [disabled]="ocupado">
            </label>
            <button class="btn" type="button" [disabled]="ocupado" (click)="adjuntar(archivo.files)">
              {{ procesando ? 'Enviando…' : 'Enviar a revisión' }}
            </button>
          </div>
        </ng-container>
        <p *ngIf="detalle.estadoComprobante === 'acreditada' && complementoPendiente === 0" role="status">
          Complemento acreditado. No queda anticipo pendiente.
        </p>
      </article>
      <p *ngIf="avisoFondo" role="alert">{{ avisoFondo }}</p>
      <button class="btn btn-outline" type="button" [disabled]="ocupado" (click)="resultado = null; cargar()">Actualizar estado</button>
    </section>
  `,
  styles: [`
    .change-form { display: grid; gap: .75rem; max-width: 32rem; margin-block: 1rem; }
    .change-form label { display: grid; gap: .35rem; text-align: start; }
    .change-form input, .change-form textarea { width: 100%; box-sizing: border-box; }
    .change-actions { display: flex; flex-wrap: wrap; gap: .6rem; margin-block: .8rem; }
    article { overflow-wrap: anywhere; } article input { display: block; max-width: 100%; margin: .75rem 0; }
  `],
})
export class ModificacionPrecioConectadaComponent implements OnInit {
  @Input() reservaId = '';
  importe = '';
  motivo = '';
  estado: EstadoCambioPrecio | null = null;
  resultado: ResultadoDecisionPrecio | null = null;
  error = '';
  fondo: ComplementoAnticipoPendiente | null = null;
  solicitud: SolicitudComplementoAnticipo | null = null;
  avisoFondo = '';
  complementoPendiente = 0;
  cargando = false;
  procesando = false;

  constructor(private readonly api: ModificacionPrecioApiService) {}
  ngOnInit(): void { this.cargar(); }
  get ocupado(): boolean { return this.cargando || this.procesando; }

  cargar(mensaje = ''): void {
    if (this.ocupado || !this.reservaId) return;
    this.cargando = true;
    this.estado = null;
    this.fondo = null;
    this.solicitud = null;
    this.avisoFondo = '';
    this.complementoPendiente = 0;
    this.error = mensaje;
    this.api.consultar(this.reservaId).subscribe(
      datos => {
        this.estado = datos;
        if (datos.rol !== 'cliente' || !datos.enEjecucion) { this.cargando = false; return; }
        this.api.consultarComplemento(this.reservaId).subscribe(
          complemento => {
            const pendiente = Number(complemento.complementoPendiente);
            if (Number.isFinite(pendiente) && pendiente >= 0 &&
                Math.round(Number(complemento.precioFinal) * 100) === datos.precioVigente) {
              this.fondo = complemento;
              this.complementoPendiente = pendiente;
            } else {
              this.avisoFondo = 'Los importes no coinciden. Actualiza el estado antes de continuar.';
            }
            this.cargando = false;
          },
          () => { this.avisoFondo = 'No se pudo verificar el anticipo. Actualiza el estado.'; this.cargando = false; },
        );
      },
      e => { this.error = this.mensaje(e); this.cargando = false; },
    );
  }

  solicitar(): void {
    const datos = this.estado;
    if (this.ocupado || !datos || datos.rol !== 'cliente' || datos.pendiente ||
        !this.fondo || this.complementoPendiente <= 0 || this.solicitud) return;
    this.procesando = true;
    this.error = '';
    this.api.solicitarCobroComplemento(this.reservaId).subscribe(
      registro => {
        this.procesando = false;
        this.solicitud = registro;
        if (Number(registro.importeSolicitado) !== this.complementoPendiente) {
          this.avisoFondo = 'El importe cambió. Actualiza el estado antes de transferir.';
        }
      },
      e => this.recuperar(e),
    );
  }

  adjuntar(archivos: FileList | null): void {
    if (this.ocupado || !this.solicitud || this.avisoFondo) return;
    const archivo = archivos && archivos.item(0);
    if (!archivo || archivo.size > 5 * 1024 * 1024 || !['application/pdf', 'image/png', 'image/jpeg'].includes(archivo.type)) {
      this.error = 'Selecciona un PDF, PNG o JPEG de hasta 5 MB.';
      return;
    }
    this.error = '';
    this.procesando = true;
    this.api.adjuntarComprobante(this.reservaId, this.solicitud.solicitudId, archivo).subscribe(
      () => { this.procesando = false; this.cargar(); },
      e => this.recuperar(e),
    );
  }

  proponer(): void {
    const datos = this.estado;
    if (this.ocupado || !datos || datos.rol !== 'trabajador' || !datos.enEjecucion || datos.pendiente) return;
    const importe = this.importe.trim().replace(',', '.');
    const centavos = /^\d+(?:\.\d{1,2})?$/.test(importe) ? Math.round(Number(importe) * 100) : NaN;
    if (!Number.isSafeInteger(centavos) || centavos <= 0 || centavos === datos.precioVigente || !this.motivo.trim()) {
      this.error = 'Indica un total positivo distinto del vigente y el motivo del cambio.';
      return;
    }
    this.procesando = true;
    this.error = '';
    this.api.proponer(this.reservaId, centavos - datos.precioVigente, this.motivo.trim(), datos.precioVigente).subscribe(
      () => { this.importe = ''; this.motivo = ''; this.procesando = false; this.cargar(); },
      e => this.recuperar(e),
    );
  }

  decidir(decision: DecisionPrecio): void {
    const datos = this.estado;
    if (this.ocupado || !datos || datos.rol !== 'cliente' || !datos.enEjecucion || !datos.pendiente) return;
    this.procesando = true;
    this.error = '';
    this.resultado = null;
    this.api.decidir(this.reservaId, datos.pendiente.id, decision, datos.precioVigente).subscribe(
      resultado => { this.resultado = resultado; this.procesando = false; this.cargar(); },
      e => this.recuperar(e),
    );
  }

  private recuperar(error: HttpErrorResponse): void {
    this.procesando = false;
    this.cargar(this.mensaje(error));
  }

  private mensaje(error: HttpErrorResponse): string {
    if (error.status === 401) return 'Inicia sesión para continuar.';
    if (error.status === 404) return 'No encontramos esta reserva en tu cuenta.';
    if (error.status === 0 || error.status >= 500) return 'No se pudo confirmar la operación. Actualiza el estado antes de volver a intentar.';
    return typeof error.error?.message === 'string' ? error.error.message : 'No se pudo completar la operación.';
  }
}
