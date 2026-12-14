import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { etiquetaEstadoReserva, mensajeCancelacion } from '../reservas/estado-reserva';
import {
  CancelacionTrabajadorApiService,
  CancelacionTrabajadorConfirmada,
  VistaPreviaCancelacionTrabajador,
} from './cancelacion-trabajador-api.service';

@Component({
  selector: 'app-cancelacion-trabajador',
  template: `
    <section class="cancelacion-panel cu15" aria-labelledby="cu15-titulo">
      <h2 id="cu15-titulo">Cancelar servicio reservado</h2>
      <p class="cu15-intro">
        Revisa qué pasará con la reserva y el anticipo antes de tomar una decisión.
      </p>

      <p *ngIf="cargando" role="status">Consultando la reserva y sus importes…</p>
      <p class="cu15-error" *ngIf="error" role="alert">{{ error }}</p>

      <button #reintento *ngIf="error && !vista && !confirmada && !cargando && !guardando"
        class="btn btn-outline" type="button" (click)="cargar()">
        Volver a consultar
      </button>

      <ng-container *ngIf="vista as datos">
        <div class="cu15-resumen">
          <p><strong>Reserva:</strong> #{{ datos.reservaId }}</p>
          <p><strong>Estado actual:</strong> {{ etiquetaEstadoReserva(datos.estado) }}</p>
          <p><strong>Inicio programado:</strong>
            {{ datos.inicioProgramado | date:'dd/MM/yyyy HH:mm':'-0400' }}
          </p>
        </div>

        <h3>Tratamiento financiero estimado</h3>
        <dl>
          <dt>Reembolso previsto al cliente</dt>
          <dd>{{ datos.reembolsoCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
          <dt>Desembolsos previos que se registrarán como deuda</dt>
          <dd>{{ datos.desembolsosPreviosCentavos / 100 | currency:'BOB':'Bs ' }}</dd>
        </dl>

        <p class="cu15-aviso">
          Si corresponde un reembolso, se registrará para que Administración lo revise. No se hará una transferencia en este paso.
        </p>

        <form *ngIf="!revisando" (ngSubmit)="revisar()">
          <label for="cu15-motivo">Motivo de la cancelación</label>
          <textarea #campoMotivo id="cu15-motivo" name="motivo" rows="4" required
            [(ngModel)]="motivo" [disabled]="guardando"
            placeholder="Describe por qué no podrás realizar el servicio."></textarea>
          <button class="btn" type="submit"
            [disabled]="guardando || !motivo.trim()">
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

      <div class="cancelacion-resultado cu15-confirmacion" *ngIf="confirmada as resultado" role="status">
        <h3 #resultadoFoco tabindex="-1">Cancelación registrada</h3>
        <p>La reserva #{{ resultado.reservaId }} cambió de
          <strong>{{ etiquetaEstadoReserva(resultado.estadoAnterior) }}</strong> a <strong>cancelada</strong>.</p>
        <p>Registro de cancelación: #{{ resultado.cancelacionId }}.</p>
        <p>Incidente para revisión administrativa: #{{ resultado.incidenteId }}.</p>
        <p *ngIf="resultado.solicitudFinancieraId">
          Solicitud de reembolso: #{{ resultado.solicitudFinancieraId }}. Pendiente de revisión
          y ejecución por el procedimiento financiero.
        </p>
        <p *ngIf="!resultado.solicitudFinancieraId">
          No se creó una solicitud de reembolso.
        </p>
        <p><strong>Importe a devolver:</strong>
          {{ resultado.reembolsoCentavos / 100 | currency:'BOB':'Bs ' }}
        </p>
        <p><strong>Desembolsos registrados como deuda:</strong>
          {{ resultado.desembolsosPreviosCentavos / 100 | currency:'BOB':'Bs ' }}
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
    .cu15 { max-width: 48rem; }
    .cu15-intro { max-width: 42rem; color: #555; }
    .cu15-resumen, .cu15-aviso { margin: 1rem 0; padding: 1rem; background: #fff5eb; border: 1px solid #e5c7a7; border-radius: 12px; }
    .cu15-confirmacion { margin-top: 1rem; }
    .cu15-resumen p { margin: 0.35rem 0; }
    .cu15-error { color: #a12626; }
    dl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.6rem 1rem; max-width: 42rem; }
    dd { margin: 0; text-align: right; font-weight: 600; }
    form { display: grid; gap: 0.75rem; max-width: 42rem; }
    .paso-confirmacion { max-width: 34rem; padding: 1rem; background: #fff5eb; border: 1px solid #e5c7a7; border-radius: 12px; overflow-wrap: anywhere; }
    .acciones-cancelacion { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    .acciones-cancelacion .btn:not(.btn-outline) { background: #8b2850; color: #fff; }
    .acciones-cancelacion .btn:not(.btn-outline):not(:disabled):hover { background: #6a1f3e; }
    @media (max-width: 480px) { .acciones-cancelacion .btn { width: 100%; } }
    button { min-height: 44px; }
    :focus-visible { outline: 3px solid var(--deep); outline-offset: 3px; }
    textarea { box-sizing: border-box; width: 100%; padding: 0.7rem; font: inherit; resize: vertical; }
    form button { justify-self: start; }
    @media (max-width: 600px) { dl { grid-template-columns: 1fr; } dd { text-align: left; margin-bottom: 0.35rem; } }
  `],
})
export class CancelacionTrabajadorComponent implements OnChanges, OnDestroy {
  @Input() reservaId = '';

  vista: VistaPreviaCancelacionTrabajador | null = null;
  confirmada: CancelacionTrabajadorConfirmada | null = null;
  motivo = '';
  error = '';
  cargando = false;
  guardando = false;
  revisando = false;
  readonly etiquetaEstadoReserva = etiquetaEstadoReserva;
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

  constructor(private readonly api: CancelacionTrabajadorApiService) {}

  ngOnChanges(): void {
    this.peticiones.unsubscribe();
    this.peticiones = new Subscription();
    this.enfocarMotivo = this.enfocarReintento = false;
    this.vista = null;
    this.confirmada = null;
    this.motivo = '';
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
