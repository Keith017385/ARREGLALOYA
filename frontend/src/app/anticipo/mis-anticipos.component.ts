import { HttpClient } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';

interface AnticipoCliente {
  calificaciones?: { id: string; puntuacion: number; tieneOpinion: boolean }[];
  reservaId: string;
  estadoReserva: string;
  importe: string;
  pagoAcreditado: boolean;
  declaracion: null | { estado: string; solicitadaEn: string; motivoRevision: string | null };
}

@Component({
  selector: 'app-mis-anticipos',
  template: `
    <header class="page-heading">
      <div><span class="eyebrow">TUS SERVICIOS</span><h1>Mis reservas y pagos</h1>
        <p>Consulta el anticipo, las verificaciones y el avance de cada servicio.</p></div>
      <button class="btn btn-outline" type="button" (click)="cargar()" [disabled]="cargando">Actualizar</button>
    </header>
    <p *ngIf="cargando" role="status">Cargando tus reservas…</p>
    <div class="notice error" *ngIf="error" role="alert">{{ error }}</div>
    <div class="empty" *ngIf="!cargando && !error && reservas.length === 0">
      <h2>Todavía no tienes reservas</h2>
      <p>Cuando aceptes una cotización y se registre una reserva, aquí verás el importe y cada paso del anticipo.</p>
    </div>
    <article class="reservation" *ngFor="let reserva of reservas" tabindex="-1" [id]="'aviso-mis-anticipos-' + reserva.reservaId">
      <div class="reservation-heading">
        <div><span class="eyebrow">RESERVA #{{ reserva.reservaId }}</span>
          <h2>{{ nombreEstado(reserva) }}</h2>
          <p *ngIf="reserva.declaracion?.estado === 'pendiente'">Transferencia reportada; esperando revisión.</p>
          <p *ngIf="reserva.declaracion?.estado === 'rechazada'">La declaración necesita corrección.</p>
          <p *ngIf="reserva.pagoAcreditado">Anticipo acreditado.</p>
          <p *ngIf="!reserva.declaracion && !reserva.pagoAcreditado && reserva.estadoReserva === 'pendiente_anticipo'">Esperando el anticipo.</p>
        </div>
        <strong class="amount">Bs {{ reserva.importe }}</strong>
      </div>
      <button class="btn" type="button" (click)="alternar(reserva.reservaId)">
        {{ reservaAbierta === reserva.reservaId ? 'Ocultar seguimiento' : 'Ver pago y seguimiento' }}
      </button>
      <a *ngIf="reserva.estadoReserva === 'en_ejecucion'" class="btn btn-outline"
        [href]="'?finalizarReserva=' + reserva.reservaId">Confirmar finalización del servicio</a>
      <a *ngIf="reserva.estadoReserva === 'finalizada'" class="btn btn-outline"
        [href]="'?reserva=' + reserva.reservaId">Pago final y encuesta</a>
      <a *ngIf="reserva.estadoReserva === 'finalizada'" class="btn btn-outline"
        [href]="'?calificarReserva=' + reserva.reservaId">Calificar el servicio</a>
      <a *ngFor="let nota of reserva.calificaciones" class="btn btn-outline"
        [href]="'?opinionCalificacion=' + nota.id">
        #{{ nota.id }} · {{ nota.puntuacion }}/5 · {{ nota.tieneOpinion ? 'Ver opinión y reportar' : 'Ver calificación y reportar' }}
      </a>
      <a *ngIf="reserva.estadoReserva === 'finalizada'" class="btn btn-outline"
        [href]="'?revisionReserva=' + reserva.reservaId">Solicitar revisión o mantenimiento</a>
      <app-proceso-anticipo *ngIf="reservaAbierta === reserva.reservaId" [reservaId]="reserva.reservaId"></app-proceso-anticipo>
    </article>
  `,
  styles: [`
    .page-heading, .reservation-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
    .page-heading { margin-bottom: 1.25rem; }
    .eyebrow { color: var(--purple); font-size: .72rem; font-weight: 700; letter-spacing: .1em; }
    h1, h2 { color: var(--deep); margin: .35rem 0; }
    p { color: var(--muted); }
    .reservation, .empty { margin: 1rem 0; padding: 1.25rem; border: 1px solid var(--line); border-radius: 16px; background: var(--surface-gradient); box-shadow: var(--elevation-panel); }
    .amount { padding: .55rem .75rem; border-radius: 10px; color: var(--deep); background: linear-gradient(115deg, var(--lavender), var(--secondary-container)); white-space: nowrap; }
    .notice { padding: .85rem 1rem; border-radius: 10px; }
    .error { color: #9e334f; background: #fff0f3; }
    @media (max-width: 580px) { .page-heading, .reservation-heading { flex-direction: column; } }
  `],
})
export class MisAnticiposComponent implements OnInit {
  reservas: AnticipoCliente[] = [];
  reservaAbierta = '';
  cargando = false;
  error = '';

  constructor(private readonly http: HttpClient) {}

  ngOnInit(): void { this.cargar(); }

  cargar(): void {
    if (this.cargando) return;
    this.cargando = true;
    this.error = '';
    this.http.get<AnticipoCliente[]>('/api/cliente/anticipos').subscribe(
      reservas => { this.reservas = reservas; this.cargando = false; },
      error => {
        this.cargando = false;
        this.error = error.status === 401 ? 'Inicia sesión para consultar tus reservas.'
          : error.error?.message || 'No se pudieron cargar tus reservas. Intenta actualizar.';
      },
    );
  }

  alternar(reservaId: string): void {
    this.reservaAbierta = this.reservaAbierta === reservaId ? '' : reservaId;
  }

  nombreEstado(reserva: AnticipoCliente): string {
    if (reserva.estadoReserva === 'cancelada') return 'Reserva cancelada';
    if (reserva.estadoReserva === 'finalizada') return 'Servicio terminado';
    if (reserva.estadoReserva === 'en_ejecucion') return 'Servicio en curso';
    if (reserva.pagoAcreditado) return 'Reserva confirmada';
    if (reserva.declaracion?.estado === 'pendiente') return 'Pago en verificación';
    if (reserva.declaracion?.estado === 'rechazada') return 'Pago por corregir';
    return 'Anticipo pendiente';
  }
}
