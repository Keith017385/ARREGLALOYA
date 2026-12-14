import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';

interface AnticipoPendiente {
  cancelacion?: { motivo: string; actorId: string; fecha: string };
  tipo: 'anticipo' | 'complemento_anticipo';
  id: string;
  reservaId: string;
  cliente: string;
  servicio: string;
  importe: string;
  referencia: string | null;
  fechaTransferencia: string | null;
  solicitadaEn: string;
  comprobanteDisponible: boolean;
}

interface EventoHistorialAnticipo {
  tipo: 'anticipo' | 'complemento_anticipo';
  id: string;
  declaracionId: string;
  reservaId: string;
  cliente: string;
  actor: string;
  accion: string;
  referencia: string | null;
  fechaTransferencia: string | null;
  motivo: string | null;
  registradaEn: string;
}

@Component({
  selector: 'app-administracion-anticipos',
  template: `
    <header class="queue-heading">
      <div><span class="eyebrow">REVISIÓN FINANCIERA</span><h1>Anticipos por verificar</h1>
        <p>Revisa el comprobante y registra los datos que aparecen en él antes de acreditar el pago.</p></div>
      <button class="btn btn-outline" type="button" (click)="cargar()" [disabled]="cargando">Actualizar</button>
    </header>
    <p *ngIf="cargando" role="status">Cargando declaraciones…</p>
    <p *ngIf="error" class="feedback error" role="alert">{{ error }}</p>
    <p *ngIf="mensaje" class="feedback success" role="status">{{ mensaje }}</p>
    <section class="empty" *ngIf="!cargando && anticipos?.length === 0">No hay anticipos pendientes de verificación.</section>
    <article class="advance-review" *ngFor="let anticipo of anticipos" tabindex="-1" [id]="'aviso-verificar-anticipos-' + anticipo.id">
      <div class="review-top">
        <div><span class="eyebrow">{{ anticipo.tipo === 'complemento_anticipo' ? 'COMPLEMENTO' : 'ANTICIPO' }} · RESERVA #{{ anticipo.reservaId }} · DECLARACIÓN #{{ anticipo.id }}</span>
          <h2>{{ anticipo.cliente }}</h2><p>{{ anticipo.servicio }}</p></div>
        <strong class="amount">Bs {{ anticipo.importe }}</strong>
      </div>
      <aside *ngIf="anticipo.cancelacion as caso" class="feedback warning">
        <strong>Cancelación solicitada por #{{ caso.actorId }} el {{ caso.fecha | date:'dd/MM/yyyy HH:mm':'-0400' }}</strong>
        <p>{{ caso.motivo }}</p>
        <p>Ambas decisiones cancelan la reserva. Si el abono es incierto, deja el caso en revisión sin enviar el formulario.</p>
      </aside>
      <dl>
        <div><dt>Número interno</dt><dd>ANT-{{ anticipo.id }}</dd></div>
        <div><dt>Referencia bancaria</dt><dd>{{ anticipo.referencia || 'Pendiente: leer del comprobante' }}</dd></div>
        <div><dt>Fecha de transferencia</dt><dd>{{ anticipo.fechaTransferencia ? (anticipo.fechaTransferencia | date:'dd/MM/yyyy HH:mm':'-0400') : 'Pendiente: leer del comprobante' }}</dd></div>
        <div><dt>Reportada</dt><dd>{{ anticipo.solicitadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</dd></div>
      </dl>
      <button *ngIf="anticipo.comprobanteDisponible" class="btn btn-outline" type="button"
        (click)="verComprobante(anticipo)" [disabled]="ocupado === anticipo.id">Ver comprobante</button>
      <form (ngSubmit)="resolver(anticipo, 'acreditada')">
        <label>Referencia bancaria leída del comprobante
          <input type="text" [(ngModel)]="referencias[anticipo.id]" [name]="'referencia-' + anticipo.id" maxlength="160" autocomplete="off">
        </label>
        <label>Fecha y hora de transferencia según el comprobante
          <input type="datetime-local" [(ngModel)]="fechas[anticipo.id]" [name]="'fecha-' + anticipo.id">
        </label>
        <label>Nota de revisión (opcional)
          <textarea [(ngModel)]="motivos[anticipo.id]" [name]="'motivo-' + anticipo.id" maxlength="1000" rows="2"></textarea>
        </label>
        <p class="helper" *ngIf="!anticipo.cancelacion">El número ANT es interno y se genera automáticamente. Lee la referencia y la fecha del comprobante; al acreditar, esta revisión quedará en el historial. Si rechazas, indica qué debe corregir el cliente.</p>
        <div class="review-actions">
          <button class="btn" type="submit" [disabled]="ocupado === anticipo.id">{{ anticipo.cancelacion ? 'Cancelar con abono verificado' : 'Acreditar pago' }}</button>
          <button class="btn btn-outline reject" type="button" [disabled]="ocupado === anticipo.id"
            (click)="resolver(anticipo, 'rechazada')">{{ anticipo.cancelacion ? 'Cancelar sin abono' : 'Rechazar declaración' }}</button>
        </div>
      </form>
    </article>
    <section class="history-panel" aria-labelledby="advance-history-title">
      <div class="review-top"><div><span class="eyebrow">REGISTRO DE ACTIVIDAD</span><h2 id="advance-history-title">Historial de anticipos</h2></div>
        <button class="btn btn-outline" type="button" (click)="cargarHistorial()">Actualizar historial</button></div>
      <label class="history-search">Buscar por número ANT, referencia, reserva o cliente
        <input type="search" [(ngModel)]="busquedaHistorial" placeholder="Ej. ANT-14 o reserva 14">
      </label>
      <p *ngIf="historial.length === 0" class="helper">Todavía no hay movimientos registrados.</p>
      <p *ngIf="historial.length && historialFiltrado().length === 0" class="helper">No hay resultados para esa búsqueda.</p>
      <article class="history-row" *ngFor="let evento of historialFiltrado()" tabindex="-1"
        [attr.id]="evento.accion === 'acreditada' || evento.accion === 'rechazada' ? 'aviso-verificar-anticipos-' + evento.declaracionId : null">
        <strong>{{ evento.tipo === 'complemento_anticipo' ? 'Complemento' : 'Anticipo' }} · {{ etiquetaAccion(evento.accion) }} · ANT-{{ evento.declaracionId }}</strong>
        <span>Reserva #{{ evento.reservaId }} · {{ evento.cliente }}</span>
        <span>{{ evento.registradaEn | date:'dd/MM/yyyy HH:mm':'-0400' }} · Registrado por {{ evento.actor }}</span>
        <span *ngIf="evento.referencia">Referencia bancaria: {{ evento.referencia }}</span>
        <span *ngIf="evento.fechaTransferencia">Transferencia: {{ evento.fechaTransferencia | date:'dd/MM/yyyy HH:mm':'-0400' }}</span>
        <span *ngIf="evento.motivo">Nota: {{ evento.motivo }}</span>
      </article>
    </section>
  `,
  styles: [`
    .queue-heading, .review-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; }
    .queue-heading { margin-bottom: 1.25rem; }
    .eyebrow { color: var(--purple); font-size: .72rem; font-weight: 700; letter-spacing: .1em; }
    h1, h2 { color: var(--deep); margin: .35rem 0; }
    p { color: var(--muted); }
    .advance-review, .empty, .history-panel { margin: 1rem 0; padding: 1.25rem; border: 1px solid var(--line); border-radius: 16px; background: #fff; box-shadow: 0 6px 20px rgba(25, 58, 79, .08); }
    .history-row { display: grid; gap: .25rem; padding: .8rem 0; border-top: 1px solid #f0e7d8; color: var(--muted); }
    .history-row strong { color: var(--deep); }
    .amount { padding: .55rem .75rem; border-radius: 10px; color: var(--deep); background: var(--lavender); white-space: nowrap; }
    dl { display: grid; gap: .45rem; margin: 1rem 0; }
    dl div { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: .5rem; }
    dt { color: var(--muted); } dd { margin: 0; color: var(--deep); font-weight: 600; overflow-wrap: anywhere; }
    form { display: grid; gap: .65rem; margin-top: 1rem; }
    label { display: grid; gap: .35rem; color: var(--ink); font-weight: 600; }
    textarea { resize: vertical; padding: .65rem; border: 1px solid var(--line); border-radius: 9px; font: inherit; }
    .helper { margin: 0; font-size: .9rem; }
    .review-actions { display: flex; flex-wrap: wrap; gap: .6rem; }
    input { padding: .65rem; border: 1px solid var(--line); border-radius: 9px; font: inherit; }
    .history-search { margin: .8rem 0; }
    .reject { color: #9e334f; }
    .feedback { padding: .8rem 1rem; border-radius: 10px; }
    .feedback.error { color: #9e334f; background: #fff0f3; }
    .feedback.success { color: #245942; background: #f1faf5; }
    @media (max-width: 580px) { .queue-heading, .review-top { flex-direction: column; } dl div { grid-template-columns: 1fr; } }
  `],
})
export class AdministracionAnticiposComponent implements OnInit {
  anticipos: AnticipoPendiente[] | null = null;
  historial: EventoHistorialAnticipo[] = [];
  referencias: Record<string, string> = {};
  fechas: Record<string, string> = {};
  busquedaHistorial = '';
  motivos: Record<string, string> = {};
  cargando = false;
  ocupado = '';
  error = '';
  mensaje = '';

  constructor(private readonly http: HttpClient) {}

  ngOnInit(): void { this.cargar(); this.cargarHistorial(); }

  cargar(): void {
    if (this.cargando || this.ocupado) return;
    this.cargando = true;
    this.error = '';
    this.http.get<AnticipoPendiente[]>('/api/administracion/anticipos-pendientes').subscribe(
      anticipos => {
        this.anticipos = anticipos;
        anticipos.forEach(a => {
          if (a.referencia && !this.referencias[a.id]) this.referencias[a.id] = a.referencia;
          if (a.fechaTransferencia && !this.fechas[a.id]) this.fechas[a.id] = this.valorFechaLocal(a.fechaTransferencia);
        });
        this.cargando = false;
      },
      error => {
        this.cargando = false;
        this.anticipos = null;
        this.error = error.status === 403 ? 'Esta bandeja requiere una cuenta de administrador activa.'
          : error.status === 401 ? 'Inicia sesión para revisar anticipos.'
            : error.error?.message || 'No se pudo cargar la bandeja de anticipos.';
      },
    );
  }

  cargarHistorial(): void {
    this.http.get<EventoHistorialAnticipo[]>('/api/administracion/anticipos-historial').subscribe(
      historial => { this.historial = historial; },
      () => { this.error = 'No se pudo cargar el historial de anticipos.'; },
    );
  }

  etiquetaAccion(accion: string): string {
    if (accion === 'comprobante_recibido') return 'Comprobante recibido';
    if (accion === 'comprobante_consultado') return 'Comprobante consultado';
    if (accion === 'acreditada') return 'Pago acreditado';
    if (accion === 'rechazada') return 'Declaración rechazada';
    return accion;
  }

  historialFiltrado() {
    const termino = this.busquedaHistorial.trim().toLowerCase().replace(/^ant-/, '');
    if (!termino) return this.historial;
    return this.historial.filter(evento => [evento.declaracionId, evento.reservaId,
      evento.referencia || '', evento.cliente, evento.actor, evento.accion]
      .some(valor => valor.toLowerCase().includes(termino)));
  }

  private valorFechaLocal(fecha: string): string {
    const valor = new Date(fecha);
    const local = new Date(valor.getTime() - valor.getTimezoneOffset() * 60_000);
    return local.toISOString().slice(0, 16);
  }

  resolver(anticipo: AnticipoPendiente, decision: 'acreditada' | 'rechazada'): void {
    const motivo = (this.motivos[anticipo.id] || '').trim();
    if (decision === 'rechazada' && !motivo) {
      this.error = 'Escribe un motivo para que el cliente sepa qué corregir.';
      return;
    }
    const referencia = (this.referencias[anticipo.id] || '').trim();
    const fechaLocal = this.fechas[anticipo.id] || '';
    if (decision === 'acreditada' && (!referencia || !fechaLocal)) {
      this.error = 'Lee del comprobante la referencia bancaria y la fecha de transferencia antes de acreditar.';
      return;
    }
    const fechaTransferencia = fechaLocal ? new Date(fechaLocal).toISOString() : null;
    this.ocupado = anticipo.id;
    this.error = '';
    this.mensaje = '';
    this.http.post('/api/administracion/anticipos/' + encodeURIComponent(anticipo.id) + '/resolucion', {
      decision, motivo, referencia: referencia || null, fechaTransferencia, conciliarCancelacion: !!anticipo.cancelacion,
    }).subscribe(
      () => {
        this.ocupado = '';
        this.mensaje = anticipo.cancelacion ? 'Reserva cancelada. Se registró la conciliación bancaria.' : decision === 'acreditada'
          ? (anticipo.tipo === 'complemento_anticipo'
            ? `Complemento acreditado. La reserva #${anticipo.reservaId} conserva su estado.`
            : `Pago acreditado. La reserva #${anticipo.reservaId} quedó confirmada.`)
          : `Declaración rechazada. El motivo aparecerá en el seguimiento de la reserva #${anticipo.reservaId}.`;
        this.cargar();
        this.cargarHistorial();
      },
      (error: HttpErrorResponse) => {
        this.ocupado = '';
        this.error = error.status === 403 ? 'Esta operación requiere un administrador activo.'
          : error.error?.message || 'No se pudo guardar la resolución. Actualiza la bandeja.';
      },
    );
  }

  verComprobante(anticipo: AnticipoPendiente): void {
    this.ocupado = anticipo.id;
    this.error = '';
    this.http.get('/api/administracion/anticipos/' + encodeURIComponent(anticipo.id) + '/comprobante', {
      responseType: 'blob',
    }).subscribe(
      archivo => {
        this.ocupado = '';
        const url = URL.createObjectURL(archivo);
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      },
      error => {
        this.ocupado = '';
        this.error = error.error?.message || 'No se pudo abrir el comprobante.';
      },
    );
  }
}
