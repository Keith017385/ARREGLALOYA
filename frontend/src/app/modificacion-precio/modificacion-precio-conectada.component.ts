import { Component, Input, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import {
  DecisionPrecio, EstadoCambioPrecio, ModificacionPrecioApiService, ResultadoDecisionPrecio,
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
        <p *ngIf="decision.ajuste && decision.ajuste.complementoAnticipo > 0">
          Anticipo adicional calculado: Bs {{ decision.ajuste.complementoAnticipo / 100 | number:'1.2-2' }}. Aceptar el cambio no realiza un cobro.
        </p>
      </div>
      <p *ngIf="complementoPendiente > 0 && !resultado">Anticipo adicional pendiente: Bs {{ complementoPendiente | number:'1.2-2' }}.</p>
      <button class="btn btn-outline" type="button" [disabled]="ocupado" (click)="cargar()">Actualizar estado</button>
    </section>
  `,
  styles: [`
    .change-form { display: grid; gap: .75rem; max-width: 32rem; margin-block: 1rem; }
    .change-form label { display: grid; gap: .35rem; text-align: start; }
    .change-form input, .change-form textarea { width: 100%; box-sizing: border-box; }
    .change-actions { display: flex; flex-wrap: wrap; gap: .6rem; margin-block: .8rem; }
    article { overflow-wrap: anywhere; }
  `],
})
export class ModificacionPrecioConectadaComponent implements OnInit {
  @Input() reservaId = '';
  importe = '';
  motivo = '';
  estado: EstadoCambioPrecio | null = null;
  resultado: ResultadoDecisionPrecio | null = null;
  error = '';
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
    this.complementoPendiente = 0;
    this.error = mensaje;
    this.api.consultar(this.reservaId).subscribe(
      datos => {
        this.estado = datos;
        if (datos.rol !== 'cliente' || !datos.enEjecucion) { this.cargando = false; return; }
        this.api.consultarComplemento(this.reservaId).subscribe(
          complemento => {
            const pendiente = Number(complemento.complementoPendiente);
            this.complementoPendiente = Number.isFinite(pendiente) && pendiente > 0 ? pendiente : 0;
            this.cargando = false;
          },
          () => { this.cargando = false; },
        );
      },
      e => { this.error = this.mensaje(e); this.cargando = false; },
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
