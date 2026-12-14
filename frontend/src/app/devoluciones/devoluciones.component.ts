import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnChanges } from '@angular/core';

interface CasoDevolucion {
  devolucionId: string; reservaId: string; estado: string; cliente?: string; trabajador?: string;
  plazoRespuestaHasta?: string; motivoCliente: string; respuestaTrabajador?: string;
  importeAutorizado?: number; motivoDecision?: string; reglaAplicada?: string; historial?: Array<{ accion: string; detalle: string; fecha: string }>;
}
interface ReservaElegible { reservaId: string; inicioProgramado: string; trabajador: string; servicio: string; }

@Component({
  selector: 'app-devoluciones',
  template: `
    <section class="refund-page">
      <header><span class="eyebrow">SEGUIMIENTO CON HISTORIAL</span>
        <h1>{{ modo === 'cliente' ? 'Mis devoluciones' : modo === 'trabajador' ? 'Respuestas a devoluciones' : 'Cancelaciones y devoluciones' }}</h1>
        <p *ngIf="modo === 'cliente'">Solicita revisión desde una reserva en curso y consulta el avance y la decisión de Administración.</p>
        <p *ngIf="modo === 'trabajador'">Si Administración solicita tu versión, tienes tres días hábiles para responder. Si no respondes, se registrará el vencimiento.</p>
        <p *ngIf="modo === 'administracion' || modo === 'superadministracion'">Revisa la versión de ambas partes, deja constancia de plazos y evidencia y fundamenta cada decisión. El silencio no aprueba el reembolso.</p>
      </header>
      <p *ngIf="error" class="error" role="alert">{{ error }}</p><p *ngIf="mensaje" class="success" role="status">{{ mensaje }}</p>
      <button class="btn btn-outline" type="button" (click)="cargar()" [disabled]="cargando">Actualizar</button>

      <form *ngIf="modo === 'cliente'" class="card form" (ngSubmit)="solicitar()">
        <h2>Solicitar revisión de una reserva en curso</h2>
        <label>Reserva en curso<select name="reserva" [(ngModel)]="reservaId" required>
          <option value="">Elige la reserva</option><option *ngFor="let reserva of reservasElegibles" [value]="reserva.reservaId">#{{ reserva.reservaId }} · {{ reserva.servicio }} · {{ reserva.trabajador }} · {{ reserva.inicioProgramado | date:'dd/MM/yyyy':'-0400' }}</option>
        </select></label>
        <label>Fecha del problema (si corresponde)<input type="datetime-local" name="incidente" [(ngModel)]="incidenteEn"></label>
        <label>Describe lo ocurrido<textarea name="motivo" [(ngModel)]="motivo" minlength="10" maxlength="4000" rows="4" required></textarea></label>
        <label>Evidencia (PDF, PNG o JPG, máximo 5 MB)<input type="file" accept="application/pdf,image/png,image/jpeg" (change)="archivoCliente=$any($event.target).files[0]"></label>
        <button class="btn" type="submit" [disabled]="guardando || motivo.trim().length < 10">Enviar a Administración</button>
      </form>

      <article class="card" *ngFor="let caso of casos">
        <div class="case-heading"><div><span class="eyebrow">CASO #{{ caso.devolucionId }} · RESERVA #{{ caso.reservaId }}</span>
          <h2>{{ etiqueta(caso.estado) }}</h2></div><strong *ngIf="caso.importeAutorizado != null">Bs {{ caso.importeAutorizado | number:'1.2-2' }}</strong></div>
        <p *ngIf="caso.cliente"><strong>Cliente:</strong> {{ caso.cliente }} · <strong>Trabajador:</strong> {{ caso.trabajador }}</p>
        <p><strong>Motivo del cliente:</strong> {{ caso.motivoCliente }}</p>
        <p *ngIf="caso.plazoRespuestaHasta"><strong>Plazo de respuesta:</strong> {{ caso.plazoRespuestaHasta | date:'dd/MM/yyyy HH:mm':'-0400' }}</p>
        <p *ngIf="caso.respuestaTrabajador"><strong>Versión del trabajador:</strong> {{ caso.respuestaTrabajador }}</p>
        <p *ngIf="caso.reglaAplicada"><strong>Regla aplicada:</strong> {{ caso.reglaAplicada }}</p>
        <p *ngIf="caso.motivoDecision"><strong>Decisión:</strong> {{ caso.motivoDecision }}</p>
        <div *ngIf="modo === 'administracion' || modo === 'superadministracion'" class="evidence-actions">
          <button class="btn btn-outline" type="button" (click)="verEvidencia(caso,'cliente')">Ver evidencia del cliente</button>
          <button class="btn btn-outline" type="button" (click)="verEvidencia(caso,'trabajador')">Ver evidencia del trabajador</button>
        </div>

        <form *ngIf="modo === 'trabajador' && caso.estado === 'esperando_trabajador'" class="form" (ngSubmit)="responder(caso)">
          <label>Tu versión<textarea [(ngModel)]="respuestas[caso.devolucionId]" [name]="'respuesta-' + caso.devolucionId" minlength="10" maxlength="4000" rows="4" required></textarea></label>
          <label>Evidencia opcional (PDF, PNG o JPG, máximo 5 MB)<input type="file" accept="application/pdf,image/png,image/jpeg" (change)="archivosTrabajador[caso.devolucionId]=$any($event.target).files[0]"></label>
          <button class="btn" type="submit" [disabled]="guardando || (respuestas[caso.devolucionId] || '').trim().length < 10">Enviar mi versión</button>
        </form>

        <div *ngIf="modo === 'administracion' && (caso.estado === 'solicitada' || caso.estado === 'en_revision')">
          <button class="btn btn-outline" type="button" (click)="pedirVersion(caso)" [disabled]="guardando">Solicitar versión al trabajador · 3 días hábiles</button>
        </div>

        <form *ngIf="(modo === 'administracion' && (caso.estado === 'respuesta_recibida' || caso.estado === 'sin_respuesta')) || (modo === 'superadministracion' && caso.estado === 'escalada')"
          class="form decision" (ngSubmit)="resolver(caso)">
          <h3>{{ caso.estado === 'escalada' ? 'Resolución de Superadministración' : 'Decisión administrativa' }}</h3>
          <label>Causal determinada<input [(ngModel)]="causales[caso.devolucionId]" [name]="'causal-' + caso.devolucionId" required maxlength="160"></label>
          <label>Regla aplicada<textarea [(ngModel)]="reglas[caso.devolucionId]" [name]="'regla-' + caso.devolucionId" required minlength="3" maxlength="1000" rows="2"></textarea></label>
          <label>Importe autorizado (Bs)<input type="number" min="0" step="0.01" [(ngModel)]="importes[caso.devolucionId]" [name]="'importe-' + caso.devolucionId" required></label>
          <label>Fundamento<textarea [(ngModel)]="motivosDecision[caso.devolucionId]" [name]="'fundamento-' + caso.devolucionId" minlength="10" maxlength="4000" rows="3" required></textarea></label>
          <label *ngIf="modo === 'administracion'" class="checkbox"><input type="checkbox" [(ngModel)]="escalar[caso.devolucionId]" [name]="'escalar-' + caso.devolucionId"> Enviar el mismo caso e historial a Superadministración</label>
          <button class="btn" type="submit" [disabled]="guardando">{{ escalar[caso.devolucionId] ? 'Escalar caso' : 'Registrar decisión' }}</button>
        </form>
        <form *ngIf="modo === 'administracion' && caso.estado === 'aprobada'" class="form" (ngSubmit)="adjuntarComprobante(caso)">
          <label>Comprobante de devolución ejecutada (obligatorio para marcar como devuelta)
            <input type="file" accept="application/pdf,image/png,image/jpeg" (change)="comprobantes[caso.devolucionId]=$any($event.target).files[0]" required>
          </label>
          <button class="btn" type="submit" [disabled]="guardando || !comprobantes[caso.devolucionId]">Registrar devolución ejecutada</button>
        </form>
        <details *ngIf="caso.historial?.length"><summary>Historial del caso</summary><ol><li *ngFor="let evento of caso.historial">{{ evento.fecha | date:'dd/MM/yyyy HH:mm':'-0400' }} · {{ evento.accion }} · {{ evento.detalle }}</li></ol></details>
      </article>
      <p *ngIf="!cargando && !casos.length" class="card">No hay casos para mostrar.</p>
    </section>
  `,
  styles: [`
    .refund-page{display:grid;gap:1rem}.refund-page header{margin-bottom:.25rem}.refund-page h1{color:var(--deep)}.eyebrow{font-size:.75rem;letter-spacing:.1em;color:var(--purple);font-weight:700}.card{display:grid;gap:.65rem;padding:1.1rem;border:1px solid var(--line);border-radius:16px;background:#fff;box-shadow:0 5px 18px rgba(25,58,79,.07)}.case-heading{display:flex;justify-content:space-between;gap:1rem;align-items:start}.case-heading h2{margin:.25rem 0}.form{display:grid;gap:.7rem}.form label{display:grid;gap:.35rem;font-weight:600;color:var(--ink)}.form input,.form textarea,.refund-page select{box-sizing:border-box;width:100%;padding:.65rem;border:1px solid var(--line);border-radius:9px;font:inherit}.form textarea{resize:vertical}.checkbox{display:flex!important;align-items:center}.checkbox input{width:auto}.decision{border-top:1px solid #eae0cf;padding-top:1rem}.error{color:#9e334f;background:#fff0f3;padding:.8rem;border-radius:9px}.success{color:#245942;background:#f1faf5;padding:.8rem;border-radius:9px}details{border-top:1px solid #eae0cf;padding-top:.7rem}li{margin:.35rem 0;color:var(--muted)}.evidence-actions{display:flex;flex-wrap:wrap;gap:.5rem}@media(max-width:600px){.case-heading{flex-direction:column}}
  `],
})
export class DevolucionesComponent implements OnChanges {
  @Input() modo: 'cliente' | 'trabajador' | 'administracion' | 'superadministracion' = 'cliente';
  casos: CasoDevolucion[] = []; reservasElegibles: ReservaElegible[] = []; cargando = false; guardando = false; error = ''; mensaje = '';
  reservaId = ''; motivo = ''; incidenteEn = ''; archivoCliente: File | null = null;
  respuestas: Record<string,string> = {}; archivosTrabajador: Record<string,File> = {};
  causales: Record<string,string> = {}; reglas: Record<string,string> = {}; importes: Record<string,number> = {};
  motivosDecision: Record<string,string> = {}; escalar: Record<string,boolean> = {}; comprobantes: Record<string,File> = {};
  constructor(private readonly http: HttpClient) {}
  ngOnChanges(): void { this.cargar(); }
  cargar(): void {
    if (this.cargando) return; this.cargando=true; this.error='';
    const url = this.modo === 'cliente' ? '/api/cliente/devoluciones'
      : this.modo === 'trabajador' ? '/api/trabajador/devoluciones' : '/api/administracion/devoluciones';
    this.http.get<CasoDevolucion[]>(url).subscribe(rows=>{this.casos=this.modo==='superadministracion'?rows.filter(x=>x.estado==='escalada'):rows;this.cargando=false;},(e:HttpErrorResponse)=>{this.error=e.error?.message||'No se pudieron cargar los casos.';this.cargando=false;});
    if (this.modo === 'cliente') this.http.get<ReservaElegible[]>('/api/cliente/devoluciones/reservas-elegibles').subscribe(rows=>{this.reservasElegibles=rows;},()=>{this.error='No se pudieron cargar las reservas en curso.';});
  }
  solicitar(): void {
    const data=new FormData(); data.append('motivo',this.motivo.trim()); if(this.incidenteEn)data.append('incidenteEn',new Date(this.incidenteEn).toISOString()); if(this.archivoCliente)data.append('evidencia',this.archivoCliente);
    this.ejecutar(this.http.post('/api/reservas/'+encodeURIComponent(this.reservaId)+'/devoluciones',data),'Solicitud enviada. Administración revisará el caso.');
  }
  responder(caso:CasoDevolucion):void { const data=new FormData(); data.append('declaracion',this.respuestas[caso.devolucionId]||''); const f=this.archivosTrabajador[caso.devolucionId]; if(f)data.append('evidencia',f); this.ejecutar(this.http.post('/api/trabajador/devoluciones/'+caso.devolucionId+'/respuesta',data),'Tu versión quedó registrada.'); }
  pedirVersion(caso:CasoDevolucion):void { this.ejecutar(this.http.post('/api/administracion/devoluciones/'+caso.devolucionId+'/solicitar-version',{}),'Se solicitó la versión del trabajador por tres días hábiles.'); }
  resolver(caso:CasoDevolucion):void { this.ejecutar(this.http.post('/api/administracion/devoluciones/'+caso.devolucionId+'/resolucion',{causal:this.causales[caso.devolucionId],regla:this.reglas[caso.devolucionId],importe:Number(this.importes[caso.devolucionId]),motivo:this.motivosDecision[caso.devolucionId],escalar:!!this.escalar[caso.devolucionId]}),this.escalar[caso.devolucionId]?'Caso e historial enviados a Superadministración.':'Decisión registrada; si corresponde un pago, queda sujeto a ejecución y comprobante.'); }
  adjuntarComprobante(caso:CasoDevolucion):void { const f=this.comprobantes[caso.devolucionId]; if(!f)return; const data=new FormData();data.append('comprobante',f);this.ejecutar(this.http.post('/api/administracion/devoluciones/'+caso.devolucionId+'/comprobante',data),'Devolución ejecutada y comprobante archivado.'); }
  verEvidencia(caso:CasoDevolucion,tipo:'cliente'|'trabajador'):void { this.http.get('/api/administracion/devoluciones/'+caso.devolucionId+'/evidencia/'+tipo,{responseType:'blob'}).subscribe(blob=>{const url=URL.createObjectURL(blob);window.open(url,'_blank','noopener');setTimeout(()=>URL.revokeObjectURL(url),60000);},(e:HttpErrorResponse)=>{this.error=e.error?.message||'No hay evidencia adjunta de esa parte.';}); }
  etiqueta(estado:string):string{const etiquetas:{[clave:string]:string}={solicitada:'Solicitada',esperando_trabajador:'Esperando respuesta del trabajador',respuesta_recibida:'Versión recibida',sin_respuesta:'Sin respuesta · decidir con la evidencia disponible',en_revision:'En revisión administrativa',escalada:'Escalada a Superadministración',aprobada:'Aprobada · pendiente de ejecución',rechazada:'No aprobada',devuelta:'Devuelta'};return etiquetas[estado]||estado;}
  private ejecutar(request:any,success:string):void {if(this.guardando)return;this.guardando=true;this.error='';this.mensaje='';request.subscribe(()=>{this.guardando=false;this.mensaje=success;this.cargar();},(e:HttpErrorResponse)=>{this.guardando=false;this.error=e.error?.message||'No se pudo completar la operación.';});}
}
