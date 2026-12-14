import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { mensajeCancelacion } from '../reservas/estado-reserva';
import {
  CancelacionClienteApiService,
  CancelacionConfirmada,
  VistaPreviaCancelacion,
} from './cancelacion-cliente-api.service';

@Component({
  selector: 'app-cancelacion-cliente',
  template: `
    <section class="cancelacion-panel" aria-labelledby="cancelacion-titulo">
      <h2 id="cancelacion-titulo">Cancelar reserva #{{ reservaId }}</h2>
      <p *ngIf="cargando" role="status">Cargando el resumen de tu cancelación…</p>
      <p *ngIf="error" role="alert">{{ error }}</p>

      <button #reintento *ngIf="error && !vista && !confirmada && !cargando && !guardando"
        class="btn btn-outline" type="button" (click)="cargar()">
        Volver a consultar la reserva
      </button>

      <ng-container *ngIf="vista as datos">
        <p>Inicio programado: {{ datos.inicioProgramado | date:'dd/MM/yyyy HH:mm':'-0400' }}</p>
        <p>{{ datos.causal === 'cliente_anticipada' ? 'Cancelación anticipada' : 'Cancelación tardía' }}</p>
        <dl>
          <dt>Fondo no desembolsado</dt>
          <dd>{{ datos.fondoCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
          <dt>Reembolso estimado</dt>
          <dd>{{ datos.reembolsoCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
          <dt>Compensación al trabajador</dt>
          <dd>{{ datos.compensacionTrabajadorCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
          <dt>Parte del fondo para la plataforma</dt>
          <dd>{{ datos.repartoPlataformaCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
          <dt>Comisión que conserva la plataforma</dt>
          <dd>{{ datos.comisionCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
        </dl>

        <p *ngIf="datos.reembolsoCentavos > 0">Si confirmas, el reembolso quedará pendiente de gestión. No se hará una transferencia en este paso.</p>
        <form *ngIf="!revisando" (ngSubmit)="revisar()">
          <label for="motivo-cancelacion">Motivo de la cancelación</label>
          <textarea #campoMotivo id="motivo-cancelacion" name="motivo" rows="3"
            required [(ngModel)]="motivo" [disabled]="guardando"></textarea>
          <button class="btn" type="submit" [disabled]="guardando || !motivo.trim()">
            Revisar cancelación
          </button>
        </form>
        <div *ngIf="revisando" class="paso-confirmacion" aria-label="Confirmar la cancelación" (keydown.escape)="volverSinCancelar()">
          <p role="status"><strong>¿Confirmas la cancelación?</strong> Esta acción no se puede deshacer desde esta pantalla.</p>
          <p><strong>Motivo:</strong> {{ motivo.trim() }}</p>
          <div class="acciones-cancelacion">
            <button class="btn btn-outline" type="button" [disabled]="guardando" (click)="volverSinCancelar()" #volver>Volver sin cancelar</button>
            <button class="btn" type="button" [disabled]="guardando" (click)="confirmar()">
              {{ guardando ? 'Registrando…' : 'Sí, cancelar reserva' }}
            </button>
          </div>
        </div>
      </ng-container>

      <div class="cancelacion-resultado" *ngIf="confirmada as resultado" role="status">
        <h3 #resultadoFoco tabindex="-1">Reserva cancelada</h3>
        <p>Registro #{{ resultado.cancelacionId }}.</p>
        <p *ngIf="resultado.solicitudFinancieraId">
          Solicitud financiera #{{ resultado.solicitudFinancieraId }} pendiente de aprobación. Si corresponde un reembolso, aún no fue transferido.
        </p>
      </div>
    </section>
  `,
  styles: [`
    .cancelacion-panel { min-width: 0; background: var(--surface); border: 1px solid var(--line); border-radius: 18px; padding: clamp(1rem, 4vw, 1.7rem); box-shadow: var(--elevation-1); }
    .cancelacion-panel dl { padding: .85rem; background: var(--paper); border: 1px solid var(--line); border-radius: 12px; }
    .cancelacion-panel dt { color: var(--muted); }
    .cancelacion-panel dd { color: var(--deep); font-weight: 750; }
    .cancelacion-resultado { display: grid; gap: .4rem; padding: .85rem; color: #245942; background: #eef8f0; border: 1px solid #b7dac7; border-radius: 12px; }
    .cancelacion-resultado h3, .cancelacion-resultado p { margin: 0; }
    dl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem 1rem; max-width: 34rem; }
    dd { margin: 0; text-align: right; }
    form { display: grid; gap: 0.75rem; max-width: 34rem; }
    .paso-confirmacion { max-width: 34rem; padding: 1rem; background: #fff5eb; border: 1px solid #e5c7a7; border-radius: 12px; overflow-wrap: anywhere; }
    .acciones-cancelacion { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .acciones-cancelacion .btn:not(.btn-outline) { background: #8b2850; color: #fff; }
    .acciones-cancelacion .btn:not(.btn-outline):not(:disabled):hover { background: #6a1f3e; }
    @media (max-width: 480px) { .acciones-cancelacion .btn { width: 100%; } }
    button { min-height: 44px; }
    :focus-visible { outline: 3px solid var(--deep); outline-offset: 3px; }
    textarea { box-sizing: border-box; width: 100%; font: inherit; padding: 0.65rem; resize: vertical; }
    button { justify-self: start; }
    @media (max-width: 440px) { dl { grid-template-columns: 1fr; } dd { text-align: left; margin-bottom: .35rem; } }
  `],
})
export class CancelacionClienteComponent implements OnChanges, OnDestroy {
  @Input() reservaId = '';

  vista: VistaPreviaCancelacion | null = null;
  confirmada: CancelacionConfirmada | null = null;
  motivo = '';
  error = '';
  cargando = false;
  guardando = false;
  revisando = false;
  private peticiones = new Subscription();
  private enfocarMotivo = false;
  private enfocarReintento = false;

  @ViewChild('volver') set botonVolver(boton: ElementRef<HTMLButtonElement> | undefined) {
    if (boton) boton.nativeElement.focus();
  }
  @ViewChild('campoMotivo') set campoMotivo(campo: ElementRef<HTMLTextAreaElement> | undefined) {
    if (campo && this.enfocarMotivo) {
      this.enfocarMotivo = false;
      campo.nativeElement.focus();
    }
  }
  @ViewChild('reintento') set botonReintento(boton: ElementRef<HTMLButtonElement> | undefined) {
    if (boton && this.enfocarReintento) {
      this.enfocarReintento = false;
      boton.nativeElement.focus();
    }
  }
  @ViewChild('resultadoFoco') set resultadoFoco(resultado: ElementRef<HTMLElement> | undefined) {
    if (resultado) resultado.nativeElement.focus();
  }

  constructor(private readonly api: CancelacionClienteApiService) {}

  ngOnChanges(): void {
    this.peticiones.unsubscribe();
    this.peticiones = new Subscription();
    this.enfocarMotivo = this.enfocarReintento = false;
    this.confirmada = null;
    this.motivo = '';
    this.revisando = false;
    this.vista = null;
    this.error = '';
    this.cargar();
  }

  ngOnDestroy(): void {
    this.peticiones.unsubscribe();
  }

  cargar(): void {
    if (!this.reservaId || this.cargando || this.guardando || this.confirmada) {
      return;
    }

    this.vista = null;
    this.revisando = false;
    this.error = '';
    this.cargando = true;
    this.peticiones.add(this.api.consultar(this.reservaId)
      .pipe(finalize(() => { this.cargando = false; }))
      .subscribe(
        (vista) => { this.vista = vista; },
        (error: HttpErrorResponse) => { this.mostrarError(error); },
      ));
  }

  revisar(): void {
    if (!this.vista || !this.motivo.trim() || this.guardando) return;
    this.error = '';
    this.revisando = true;
  }

  volverSinCancelar(): void {
    if (!this.revisando || this.guardando) return;
    this.enfocarMotivo = true;
    this.revisando = false;
  }

  confirmar(): void {
    const vista = this.vista;
    const motivo = this.motivo.trim();
    if (!this.revisando || !vista || !motivo || this.guardando) {
      return;
    }

    this.error = '';
    this.guardando = true;
    this.peticiones.add(this.api.confirmar(this.reservaId, motivo, vista)
      .pipe(finalize(() => { this.guardando = false; }))
      .subscribe(
        (resultado) => {
          this.vista = null;
          this.revisando = false;
          this.confirmada = resultado;
        },
        (error: HttpErrorResponse) => {
          this.revisando = false;
          if (error.status !== 400) {
            this.enfocarReintento = true;
            this.vista = null;
          } else {
            this.enfocarMotivo = true;
          }
          this.mostrarError(error);
        },
      ));
  }

  private mostrarError(error: HttpErrorResponse): void {
    this.error = mensajeCancelacion(error.status, error.error && error.error.message);
  }
}
