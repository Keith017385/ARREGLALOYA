import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { QuejaCliente, ReservaTrabajadorQueja, SoporteClienteApiService } from './soporte-cliente-api.service';

@Component({
  selector: 'app-centro-ayuda',
  template: `
    <section class="support-page" aria-labelledby="support-title">
      <header><span class="eyebrow">ATENCIÓN AL CLIENTE</span><h1 id="support-title">Ayuda y quejas</h1>
        <p>Cuéntale a Administración cualquier problema con un trabajador, pago, reserva, cuenta o la plataforma.</p></header>
      <p *ngIf="error" class="notice error" role="alert">{{ error }}</p>
      <p *ngIf="mensaje" class="notice success" role="status">{{ mensaje }}</p>
      <form (ngSubmit)="enviar()">
        <h2>Contactar a Administración</h2>
        <label>Motivo
          <select name="categoria" [ngModel]="categoria" (ngModelChange)="cambiarCategoria($event)" required>
            <option value="trabajador">Problema con un trabajador</option><option value="pago">Pago</option>
            <option value="reserva">Reserva o servicio</option><option value="cuenta">Mi cuenta</option>
            <option value="plataforma">Problema técnico</option><option value="otro">Otro</option>
          </select>
        </label>
        <label *ngIf="requiereReserva() || categoria === 'plataforma'">{{ categoria === 'plataforma' ? 'Técnico relacionado (opcional)' : 'Reserva relacionada' }}
          <select name="reservaId" [(ngModel)]="reservaId" [required]="requiereReserva()">
            <option value="">{{ categoria === 'plataforma' ? 'Es un problema general de la plataforma' : 'Selecciona una reserva' }}</option>
            <option *ngFor="let reserva of reservasParaSeleccionar()" [value]="reserva.reservaId">
              Reserva #{{ reserva.reservaId }} · {{ reserva.trabajadorNombre }} · {{ etiquetaReserva(reserva.estado) }} · {{ reserva.inicioProgramado | date:'dd/MM/yyyy':'-0400' }}
            </option>
          </select>
        </label>
        <p *ngIf="reservaSeleccionada() as servicio" class="helper" role="status">
          Reserva #{{ servicio.reservaId }} · {{ servicio.trabajadorNombre }} · {{ etiquetaReserva(servicio.estado) }} · {{ servicio.inicioProgramado | date:'dd/MM/yyyy':'-0400' }}
        </p>
        <p *ngIf="requiereReserva() && !cargandoReservas && !errorReservas && reservas.length === 0" class="helper" role="status">
          No encontramos reservas en tu cuenta para relacionar con el caso.
        </p>
        <p *ngIf="categoria === 'plataforma' && !cargandoReservas && !errorReservas && reservasParaSeleccionar().length === 0" class="helper" role="status">
          No tienes técnicos asignados a servicios reservados o en curso.
        </p>
        <ng-container *ngIf="requiereReserva() || categoria === 'plataforma'">
          <p *ngIf="cargandoReservas" class="helper" role="status">Cargando tus reservas…</p>
          <div *ngIf="errorReservas && !cargandoReservas" role="alert">
            <p class="helper warning">{{ errorReservas }}</p>
            <button type="button" class="btn" (click)="cargarReservas()">Reintentar carga</button>
          </div>
        </ng-container>
        <label>Describe lo ocurrido<textarea name="descripcion" [(ngModel)]="descripcion" aria-describedby="ayuda-descripcion" required minlength="10" maxlength="3000" rows="5"></textarea></label>
        <small id="ayuda-descripcion">Mínimo 10 caracteres · {{ descripcion.trim().length }} de 3000</small>
        <button class="btn" type="submit" [disabled]="enviando || descripcion.trim().length < 10 || (requiereReserva() && !reservaId)">{{ enviando ? 'Enviando…' : 'Enviar a Administración' }}</button>
      </form>
      <section class="support-history" aria-labelledby="support-history-title">
        <h2 id="support-history-title">Mis consultas</h2>
        <p *ngIf="cargando" role="status">Cargando tus consultas…</p>
        <p *ngIf="!cargando && quejas.length === 0">Todavía no enviaste una queja.</p>
        <article *ngFor="let queja of quejas" tabindex="-1" [id]="'aviso-centro-ayuda-' + queja.id">
          <div class="history-heading"><strong>Queja #{{ queja.id }} · {{ etiquetaEstado(queja.estado) }}</strong>
            <time>{{ queja.presentadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</time></div>
          <p>{{ etiquetaCategoria(queja.categoria) }}<span *ngIf="queja.trabajadorNombre"> · {{ queja.trabajadorNombre }}</span><span *ngIf="queja.reservaId"> · Reserva #{{ queja.reservaId }}</span></p>
          <p class="description">{{ queja.descripcion }}</p>
          <div *ngIf="queja.respuesta" class="reply"><strong>Respuesta de Administración</strong><p>{{ queja.respuesta }}</p></div>
        </article>
      </section>
    </section>
  `,
  styles: [`
    .support-page{max-width:58rem;margin:auto}.eyebrow{color:var(--purple);font-size:.72rem;font-weight:700;letter-spacing:.1em}
    h1,h2{color:var(--deep);margin:.4rem 0 .8rem}header p{color:var(--muted)}
    form,.support-history{display:grid;gap:.8rem;margin:1.2rem 0;padding:1.2rem;border:1px solid var(--line);border-radius:14px;background:#fff}
    label{display:grid;gap:.35rem;color:var(--ink);font-weight:600}input,select,textarea{box-sizing:border-box;width:100%;padding:.65rem;border:1px solid var(--line);border-radius:9px;font:inherit}textarea{resize:vertical}.helper{margin:0;color:var(--muted);font-size:.92rem}.warning{color:#9e334f}
    .support-history article{padding:1rem 0;border-top:1px solid #efe6d7}.history-heading{display:flex;justify-content:space-between;gap:1rem}.history-heading strong{color:var(--deep)}.history-heading time,.support-history>p{color:var(--muted)}
    .description{white-space:pre-wrap;overflow-wrap:anywhere}.reply{padding:.8rem;border-radius:9px;background:#f1faf5;color:#245942}.reply p{white-space:pre-wrap;margin:.35rem 0 0}
    .notice{padding:.75rem;border-radius:9px}.error{color:#9e334f;background:#fff0f3}.success{color:#245942;background:#f1faf5}
    form, .support-history, label { grid-template-columns: minmax(0, 1fr); overflow-wrap: anywhere; }
    select, textarea { min-width: 0; }
    @media(max-width:520px){
      .history-heading{flex-direction:column;gap:.25rem}
      form, .support-history { padding: .85rem; }
      select, textarea, button { min-height: 44px; font-size: 1rem; }
      button { white-space: normal; }
    }
  `],
})
export class CentroAyudaComponent implements OnInit {
  quejas: QuejaCliente[] = [];
  reservas: ReservaTrabajadorQueja[] = [];
  categoria = 'otro'; reservaId = ''; descripcion = ''; error = ''; mensaje = ''; cargando = false; enviando = false;
  cargandoReservas = false; errorReservas = '';
  constructor(private readonly api: SoporteClienteApiService) {}
  ngOnInit(): void { this.cargar(); this.cargarReservas(); }
  requiereReserva(): boolean { return ['trabajador', 'pago', 'reserva'].indexOf(this.categoria) >= 0; }
  reservasParaSeleccionar(): ReservaTrabajadorQueja[] {
    return this.categoria === 'plataforma'
      ? this.reservas.filter(reserva => ['reservada', 'en_ejecucion'].indexOf(reserva.estado) >= 0)
      : this.reservas;
  }
  reservaSeleccionada(): ReservaTrabajadorQueja | undefined {
    return this.reservaId ? this.reservas.find(item => item.reservaId === this.reservaId) : undefined;
  }
  cambiarCategoria(categoria: string): void {
    const categoriaAnterior = this.categoria;
    this.categoria = categoria;
    if (!this.requiereReserva() || categoria === 'plataforma' || categoriaAnterior === 'plataforma') this.reservaId = '';
  }
  cargarReservas(): void {
    this.cargandoReservas = true;
    this.api.listarReservasCliente().subscribe(items => {
      this.reservas = items;
      this.errorReservas = '';
      this.cargandoReservas = false;
    }, () => {
      this.errorReservas = 'No pudimos cargar tus servicios. Vuelve a intentarlo en unos momentos.';
      this.cargandoReservas = false;
    });
  }
  cargar(): void {
    this.cargando = true;
    this.api.listarPropias().subscribe(items => { this.quejas = items; this.cargando = false; }, () => { this.error = 'No pudimos cargar tus quejas.'; this.cargando = false; });
  }
  enviar(): void {
    const texto = this.descripcion.trim();
    if (texto.length < 10 || this.enviando || (this.requiereReserva() && !this.reservaSeleccionada())) return;
    this.enviando = true; this.error = ''; this.mensaje = '';
    this.api.crear({ reservaId: this.reservaId.trim() || null, categoria: this.categoria, descripcion: texto }).subscribe(
      queja => { this.quejas = [queja, ...this.quejas]; this.descripcion = ''; this.reservaId = ''; this.mensaje = `Tu queja #${queja.id} llegó a Administración.`; this.enviando = false; },
      (error: HttpErrorResponse) => { this.error = error.error?.message || 'No se pudo enviar tu queja.'; this.enviando = false; },
    );
  }
  etiquetaEstado(estado: string): string { return ({ abierta: 'Abierta', en_revision: 'En revisión', respondida: 'Respondida', cerrada: 'Cerrada' } as any)[estado] || estado; }
  etiquetaReserva(estado: string): string { return ({ pendiente_anticipo: 'Pendiente de anticipo', reservada: 'Reservada', en_ejecucion: 'En curso', finalizada: 'Finalizada', cancelada: 'Cancelada' } as any)[estado] || estado; }
  etiquetaCategoria(categoria: string): string { return ({ trabajador: 'Trabajador', pago: 'Pago', reserva: 'Reserva o servicio', cuenta: 'Cuenta', plataforma: 'Plataforma', otro: 'Otro' } as any)[categoria] || categoria; }
}
