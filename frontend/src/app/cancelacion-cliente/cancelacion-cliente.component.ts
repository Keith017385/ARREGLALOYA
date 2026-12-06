import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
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
    <section aria-labelledby="cancelacion-titulo">
      <h2 id="cancelacion-titulo">Cancelar reserva #{{ reservaId }}</h2>
      <p *ngIf="cargando" role="status">Cargando el resumen de tu cancelación…</p>
      <p *ngIf="error" role="alert">{{ error }}</p>

      <button *ngIf="error && !confirmada && !cargando && !guardando"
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
          <textarea id="motivo-cancelacion" name="motivo" rows="3"
            required [(ngModel)]="motivo" [disabled]="guardando"></textarea>
          <button class="btn" type="submit" [disabled]="guardando || !motivo.trim()">
            Revisar cancelación
          </button>
        </form>
        <div *ngIf="revisando" class="paso-confirmacion" aria-label="Confirmar la cancelación">
          <p role="status"><strong>¿Confirmas la cancelación?</strong> Esta acción no se puede deshacer desde esta pantalla.</p>
          <p><strong>Motivo:</strong> {{ motivo.trim() }}</p>
          <div class="acciones-cancelacion">
            <button class="btn btn-outline" type="button" [disabled]="guardando" (click)="revisando = false">Volver sin cancelar</button>
            <button class="btn" type="button" [disabled]="guardando" (click)="confirmar()">
              {{ guardando ? 'Registrando…' : 'Sí, cancelar reserva' }}
            </button>
          </div>
        </div>
      </ng-container>

      <div *ngIf="confirmada as resultado" role="status">
        <p>Reserva cancelada. Registro #{{ resultado.cancelacionId }}.</p>
        <p *ngIf="resultado.solicitudFinancieraId">
          Solicitud financiera #{{ resultado.solicitudFinancieraId }} pendiente de aprobación. Si corresponde un reembolso, aún no fue transferido.
        </p>
      </div>
    </section>
  `,
  styles: [`
    dl { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.5rem 1rem; max-width: 34rem; }
    dd { margin: 0; text-align: right; }
    form { display: grid; gap: 0.75rem; max-width: 34rem; }
    .paso-confirmacion { max-width: 34rem; padding: 1rem; background: #f6f5fb; border-radius: 0.5rem; overflow-wrap: anywhere; }
    .acciones-cancelacion { display: flex; flex-wrap: wrap; gap: 0.75rem; }
    textarea { box-sizing: border-box; width: 100%; font: inherit; padding: 0.65rem; resize: vertical; }
    button { justify-self: start; }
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

  constructor(private readonly api: CancelacionClienteApiService) {}

  ngOnChanges(): void {
    this.peticiones.unsubscribe();
    this.peticiones = new Subscription();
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
            this.vista = null;
          }
          this.mostrarError(error);
        },
      ));
  }

  private mostrarError(error: HttpErrorResponse): void {
    this.error = mensajeCancelacion(error.status, error.error && error.error.message);
  }
}
