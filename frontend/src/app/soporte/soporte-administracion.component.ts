import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit } from '@angular/core';
import { QuejaCliente, SoporteClienteApiService } from './soporte-cliente-api.service';

@Component({
  selector: 'app-soporte-administracion',
  template: `
    <section aria-labelledby="admin-support-title"><header class="support-heading"><div><span class="eyebrow">ATENCIÓN AL CLIENTE</span><h1 id="admin-support-title">Quejas y consultas</h1><p>Revisa los casos enviados por los clientes y registra tu respuesta.</p></div><button class="btn btn-outline" type="button" (click)="cargar()" [disabled]="cargando">Actualizar</button></header>
      <p *ngIf="error" class="notice error" role="alert">{{ error }}</p><p *ngIf="mensaje" class="notice success" role="status">{{ mensaje }}</p>
      <p *ngIf="cargando" role="status">Cargando casos…</p><p *ngIf="!cargando && quejas.length === 0">No hay casos registrados.</p>
      <article class="case-card" *ngFor="let queja of quejas" tabindex="-1" [id]="'aviso-quejas-clientes-' + queja.id"><div class="case-heading"><div><span class="eyebrow">QUEJA #{{ queja.id }} · {{ etiquetaEstado(queja.estado) }}</span><h2>{{ queja.cliente }}</h2></div><time>{{ queja.presentadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</time></div>
        <p><strong>Motivo:</strong> {{ etiquetaCategoria(queja.categoria) }}<span *ngIf="queja.trabajadorNombre"> · Trabajador: {{ queja.trabajadorNombre }}<span *ngIf="queja.trabajadorId"> (#{{ queja.trabajadorId }})</span></span><span *ngIf="queja.reservaId"> · Reserva #{{ queja.reservaId }}</span></p><p class="description">{{ queja.descripcion }}</p>
        <div *ngIf="queja.respuesta" class="reply"><strong>Respuesta anterior:</strong> {{ queja.respuesta }}</div>
        <form *ngIf="queja.estado !== 'cerrada'" (ngSubmit)="responder(queja, false)">
          <label>Respuesta para el cliente
            <textarea [(ngModel)]="respuestas[queja.id]" [name]="'respuesta-' + queja.id"
              [disabled]="ocupada === queja.id" required minlength="5" maxlength="3000" rows="3"
              [attr.aria-describedby]="'limite-' + queja.id"></textarea>
          </label>
          <small [id]="'limite-' + queja.id">Mínimo 5 caracteres · {{ (respuestas[queja.id] || '').trim().length }} de 3000</small>
          <p *ngIf="ocupada === queja.id" role="status">Enviando respuesta…</p>
          <div class="actions" *ngIf="confirmarCierre !== queja.id; else cierre">
            <button class="btn" type="submit" [disabled]="!puedeResponder(queja)">Responder</button>
            <button class="btn btn-outline" type="button" (click)="confirmarCierre = queja.id"
              [disabled]="!puedeResponder(queja)">Responder y cerrar</button>
          </div>
          <ng-template #cierre>
            <p role="status">Al cerrar la queja #{{ queja.id }} ya no podrás enviar más respuestas.</p>
            <div class="actions">
              <button class="btn btn-outline" type="button" [disabled]="!!ocupada" (click)="confirmarCierre = ''">Volver a editar</button>
              <button class="btn" type="button" [disabled]="!puedeResponder(queja)" (click)="responder(queja, true)">Confirmar cierre</button>
            </div>
          </ng-template>
        </form>
      </article>
    </section>
  `,
  styles: [`
    .support-heading,.case-heading{display:flex;justify-content:space-between;gap:1rem;align-items:flex-start}.support-heading{margin-bottom:1rem}.eyebrow{color:var(--purple);font-size:.72rem;font-weight:700;letter-spacing:.1em}h1,h2{color:var(--deep);margin:.35rem 0}.case-card{margin:1rem 0;padding:1.2rem;border:1px solid var(--line);border-radius:14px;background:#fff}.case-card p{color:var(--muted)}.description{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--deep)!important}.case-heading time{color:var(--muted)}.reply{padding:.8rem;border-radius:9px;background:#f1faf5;color:#245942;white-space:pre-wrap}form{display:grid;gap:.7rem;margin-top:1rem}label{display:grid;gap:.4rem;color:var(--ink);font-weight:600}textarea{box-sizing:border-box;width:100%;padding:.65rem;border:1px solid var(--line);border-radius:9px;font:inherit;resize:vertical}.actions{display:flex;gap:.6rem;flex-wrap:wrap}.notice{padding:.75rem;border-radius:9px}.error{color:#9e334f;background:#fff0f3}.success{color:#245942;background:#f1faf5}@media(max-width:520px){.support-heading,.case-heading{flex-direction:column}}
    .case-card, .notice { overflow-wrap: anywhere; }
    form, label { grid-template-columns: minmax(0, 1fr); }
    textarea { min-width: 0; }
    @media(max-width:520px) {
      .case-card { padding: .8rem; }
      .actions { display: grid; grid-template-columns: minmax(0, 1fr); }
      button, textarea { min-height: 44px; font-size: 1rem; white-space: normal; }
      textarea { white-space: pre-wrap; }
    }
  `],
})
export class SoporteAdministracionComponent implements OnInit {
  quejas: QuejaCliente[] = []; respuestas: Record<string, string> = {}; error = ''; mensaje = ''; cargando = false; ocupada = '';
  constructor(private readonly api: SoporteClienteApiService) {}
  ngOnInit(): void { this.cargar(); }
  cargar(): void { this.cargando = true; this.error = ''; this.api.listarAdministracion().subscribe(items => { this.quejas = items; this.cargando = false; }, (error: HttpErrorResponse) => { this.error = error.status === 403 ? 'Solo Administración puede consultar esta sección.' : error.error?.message || 'No se pudieron cargar los casos.'; this.cargando = false; }); }
  confirmarCierre = '';
  puedeResponder(queja: QuejaCliente): boolean {
    const longitud = (this.respuestas[queja.id] || '').trim().length;
    return !this.ocupada && !this.cargando && queja.estado !== 'cerrada' && longitud >= 5 && longitud <= 3000;
  }
  responder(queja: QuejaCliente, cerrar: boolean): void {
    if (!this.puedeResponder(queja) || cerrar !== (this.confirmarCierre === queja.id)) return;
    const respuesta = (this.respuestas[queja.id] || '').trim();
    this.confirmarCierre = '';
    this.ocupada = queja.id; this.error = ''; this.mensaje = '';
    this.api.responder(queja.id, respuesta, cerrar).subscribe(() => { this.ocupada = ''; this.mensaje = `Se actualizó la queja #${queja.id}.`; this.respuestas[queja.id] = ''; this.cargar(); }, (error: HttpErrorResponse) => { this.ocupada = ''; this.error = error.error?.message || 'No se pudo responder la queja.'; });
  }
  etiquetaEstado(estado: string): string { return ({ abierta: 'Abierta', en_revision: 'En revisión', respondida: 'Respondida', cerrada: 'Cerrada' } as any)[estado] || estado; }
  etiquetaCategoria(categoria: string): string { return ({ trabajador: 'Trabajador', pago: 'Pago', reserva: 'Reserva o servicio', cuenta: 'Cuenta', plataforma: 'Plataforma', otro: 'Otro' } as any)[categoria] || categoria; }
}
