import { Component, Input, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Component({
 selector: 'app-moderacion-opiniones',
 template: `
 <section>
 <h2>{{ calificacionId ? 'Reportar calificación' : 'Moderación de opiniones' }}</h2>
 <p role="alert" *ngIf="error">{{ error }}</p>
 <p role="status" *ngIf="mensaje">{{ mensaje }}</p>
 <form *ngIf="calificacionId" (ngSubmit)="reportar()">
 <label>Motivo del reporte <textarea name="motivo" [(ngModel)]="motivo" required maxlength="2000"></textarea></label>
 <button class="btn" [disabled]="ocupado || enviado || !motivo.trim()">Enviar reporte</button>
 </form>
 <ng-container *ngIf="!calificacionId">
 <div class="filtros">
 <label>Estado del reporte
 <select [(ngModel)]="seleccion" (ngModelChange)="cargar($event)" [disabled]="ocupado">
 <option value="pendiente">Pendientes</option>
 <option value="en_revision">En revisión</option>
 <option value="resuelto">Resueltos</option>
 </select></label>
 <button class="btn" (click)="cargar()" [disabled]="ocupado">Actualizar reportes</button></div>
 <p role="status" *ngIf="ocupado">Procesando…</p>
 <p *ngIf="!error && !ocupado && !reportes.length">No hay reportes en este estado.</p>
 <article *ngFor="let r of reportes; trackBy: identificar">
 <h3>Calificación #{{ r.calificacionId }} · Reporte #{{ r.id }}</h3>
 <small>Registrado el {{ r.creadoEn | date:"dd/MM/yyyy HH:mm" }}</small>
 <p>Puntuación {{ r.puntuacion }} · {{ r.opinion }}</p>
 <p>Motivo del reporte · {{ r.motivo }}</p>
 <p *ngIf="r.decision">Decisión · {{ r.decision }}. {{ r.fundamento }}</p>
 <button class="btn" *ngIf="r.estado === 'pendiente'" [disabled]="ocupado" (click)="accion(r, 'revision')">Iniciar revisión</button>
 <form *ngIf="r.estado === 'en_revision'" (ngSubmit)="accion(r, 'resolucion')">
 <label>Decisión <select name="decision" [(ngModel)]="r.nuevaDecision" required>
 <option value="" disabled>Selecciona una decisión</option><option value="conservar">Conservar calificación</option><option value="invalidar">Invalidar calificación</option>
 </select></label>
 <label>Fundamento <textarea name="fundamento" [(ngModel)]="r.nuevoFundamento" required maxlength="2000"></textarea></label>
 <button class="btn" [disabled]="ocupado || !r.nuevaDecision || !r.nuevoFundamento || !r.nuevoFundamento.trim()">Guardar resolución</button>
 </form>
 <p *ngIf="r.reputacion">Reputación vigente · {{ r.reputacion.promedio === null ? 'Sin calificaciones válidas' : r.reputacion.promedio }} ({{ r.reputacion.cantidad }})</p>
 </article>
 <button class="btn" *ngIf="hayMas" [disabled]="ocupado" (click)="cargar(estado, true)">Ver más reportes</button>
 </ng-container>
 </section>`,
 styles: ['section {overflow-wrap:anywhere} .filtros {display:flex;align-items:center;gap:1rem;flex-wrap:wrap} .filtros label {flex:1 1 14rem} select,textarea {padding:.65rem;border:1px solid var(--line);border-radius:.6rem;background:var(--surface);color:var(--ink);font:inherit} article {background:var(--surface-gradient);border:1px solid var(--line);border-radius:1rem;margin:1rem 0;box-shadow:var(--elevation-panel)} small {color:var(--muted)} select,textarea {min-width:0;width:100%;box-sizing:border-box} button,select {min-height:44px} article {padding: 1rem; border-bottom: 1px solid var(--line)} label {display: grid; margin: 1rem 0} textarea {min-height: 5rem; font: inherit}']
})
export class ModeracionOpinionesComponent implements OnInit {
 @Input() calificacionId = '';
 motivo = ''; error = ''; mensaje = ''; ocupado = false; enviado = false;
 reportes: any[] = [];
 estado = 'pendiente';
 seleccion = this.estado;
 hayMas = false;
 private borradores = new Map<string, {nuevaDecision:string; nuevoFundamento:string}>();
 identificar(_: number, reporte: {id:string}) { return reporte.id; }
 constructor(private http: HttpClient) {}
 ngOnInit() { if (!this.calificacionId) this.cargar(); }
 fallo(e: any) { this.seleccion = this.estado; this.ocupado = false; this.error = e.error && e.error.message || 'No se pudo completar la operación.'; }
 cargar(estado = this.estado, mas = false, aviso = '') {
   if (this.ocupado) return;
   this.error = ''; this.mensaje = aviso; this.ocupado = true;
   const params: {[key:string]:string} = {estado};
   if (mas && this.reportes.length) params.antes = this.reportes[this.reportes.length - 1].id;
   this.http.get<any[]>('/api/administracion/reportes-opiniones', {params}).subscribe(rows => {
     for (const r of this.reportes) {
       if (r.estado === 'en_revision') {
         this.borradores.set(r.id, {nuevaDecision:r.nuevaDecision, nuevoFundamento:r.nuevoFundamento});
       }
     }
     this.estado = this.seleccion = estado;
     this.hayMas = rows.length === 20;
     if (mas && !rows.length) this.mensaje = "Llegaste al final de la lista.";
     const pagina = rows.map(r => ({...r, nuevaDecision:'', nuevoFundamento:'', ...this.borradores.get(r.id)}));
     this.reportes = mas ? this.reportes.concat(pagina) : pagina;
     this.ocupado = false;
   }, e => this.fallo(e));
 }
 reportar() {
 if (this.ocupado || this.enviado || !this.motivo.trim()) return;
 this.ocupado = true; this.error = '';
 this.http.post('/api/calificaciones/' + this.calificacionId + '/reportes', {motivo: this.motivo}).subscribe(() => {
 this.ocupado = false; this.enviado = true; this.mensaje = 'Reporte enviado para revisión.';
 }, e => this.fallo(e));
 }
 accion(r: any, tipo: string) {
 if (this.ocupado || (tipo === 'resolucion' && (!r.nuevaDecision || !r.nuevoFundamento.trim()))) return;
 this.ocupado = true; this.error = '';
 this.http.post('/api/administracion/reportes-opiniones/' + r.id + '/' + tipo,
 {decision: r.nuevaDecision, fundamento: r.nuevoFundamento}).subscribe(() => {
   this.ocupado = false;
   this.reportes = this.reportes.filter(item => item.id !== r.id);
   this.borradores.delete(r.id);
   const inicio = tipo === 'revision';
   this.cargar(inicio ? 'en_revision' : 'resuelto', false,
     'Reporte #' + r.id + (inicio ? ' en revisión.' : ' resuelto.'));
 }, e => this.fallo(e));
 }
}
