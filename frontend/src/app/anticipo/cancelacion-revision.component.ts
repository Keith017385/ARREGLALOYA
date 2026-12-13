import { Component, Input, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { finalize } from 'rxjs/operators';

interface Caso {
  disponible?: boolean;
  solicitadaEn?: string;
  resultado?: 'con_abono' | 'sin_abono';
  reembolso?: string;
}

@Component({
  selector: 'app-cancelacion-revision',
  template: `
    <p role="status" *ngIf="cargando">Consultando el estado del anticipo…</p>
    <p role="alert" *ngIf="error">{{ error }}</p>
    <section *ngIf="caso as actual">
      <span class="eyebrow">RESERVA #{{ reservaId }}</span>
      <ng-container *ngIf="actual.disponible; else seguimiento">
        <h2>Cancelar durante la revisión del anticipo</h2>
        <p>Administración comprobará si llegó la transferencia antes de cerrar la reserva.
          Si se recibió dinero, la devolución dependerá de quién solicita cancelar y de la hora de la solicitud.</p>
        <label>Motivo de la cancelación
          <textarea rows="4" maxlength="1000" [(ngModel)]="motivo" [disabled]="cargando"></textarea>
        </label>
        <p>Escribe al menos 10 caracteres. Se conservará la primera solicitud.</p>
        <button class="btn" [disabled]="cargando || motivo.trim().length < 10" (click)="consultar(true)">Solicitar cancelación</button>
      </ng-container>
      <ng-template #seguimiento>
        <h2>{{ actual.resultado ? 'Reserva cancelada' : 'Cancelación en revisión' }}</h2>
        <p>Solicitada el {{ actual.solicitadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</p>
        <p *ngIf="!actual.resultado">La confirmación de la reserva está suspendida. No vuelvas a transferir.</p>
        <p *ngIf="actual.resultado === 'sin_abono'">No se recibió el abono. No se cobra comisión ni corresponde devolución.</p>
        <p *ngIf="actual.resultado === 'con_abono'">Reembolso calculado para el cliente <strong>Bs {{ actual.reembolso | number:'1.2-2' }}</strong>. Este resultado no acredita una transferencia de devolución.</p>
      </ng-template>
    </section>
    <button class="btn btn-outline" *ngIf="error || caso?.solicitadaEn" [disabled]="cargando" (click)="consultar()">Actualizar estado</button>
    <ng-container *ngIf="normal">
      <app-cancelacion-trabajador *ngIf="trabajador" [reservaId]="reservaId"></app-cancelacion-trabajador>
      <app-cancelacion-cliente *ngIf="!trabajador" [reservaId]="reservaId"></app-cancelacion-cliente>
    </ng-container>
  `,
  styles: [`
    section { max-width: 42rem; margin: 1rem 0; padding: clamp(1rem, 4vw, 2rem); background: var(--surface); border: 1px solid var(--line); border-radius: 18px; }
    textarea { display:block; margin-top:.5rem; padding:.8rem; width:100%; border:1px solid var(--primary); border-radius:10px; font:inherit; }
  `],
})
export class CancelacionRevisionComponent implements OnInit {
  @Input() reservaId = '';
  @Input() trabajador = false;
  caso: Caso | null = null;
  motivo = '';
  error = '';
  normal = false;
  cargando = false;

  constructor(private http: HttpClient) {}
  ngOnInit(): void { this.consultar(); }

  consultar(enviar = false): void {
    if (this.cargando) return;
    this.cargando = true;
    this.error = '';
    const ruta = '/api/reservas/' + encodeURIComponent(this.reservaId) + '/cancelacion-anticipo';
    const peticion = enviar ? this.http.post<Caso>(ruta, { motivo: this.motivo.trim() }) : this.http.get<Caso>(ruta);
    peticion.pipe(finalize(() => this.cargando = false)).subscribe(
      caso => { this.caso = caso; this.normal = !caso; },
      e => { this.error = e.error?.message || 'No se pudo verificar la cancelación. Actualiza el estado.'; },
    );
  }
}
