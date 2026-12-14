import { Component, Input, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';

interface Fondo { reserva: string; trabajador: string; disponible: string; }
interface Caso {
  id: string;
  trabajador: string;
  reserva: string;
  motivo: string;
  importe: string | null;
  saldo: string;
  fundamento: string;
  bloqueada: boolean;
  quejas: {id: string; texto: string}[];
  abonos: {importe: string; reserva: string | null; referencia: string; fecha: string}[];
}

@Component({
  selector: 'app-multas',
  template: `
    <section aria-label="Multas y retenciones">
      <h2>{{ personal ? 'Mis multas' : 'Multas y retenciones de anticipos' }}</h2>
      <button type="button" class="btn btn-outline" (click)="cargar()" [disabled]="ocupado">Actualizar</button>
      <p role="status">{{ mensaje }}</p>
      <p *ngIf="error" role="alert">{{ error }}</p>
      <p *ngIf="!ocupado && !error && !casos.length">Sin registros para mostrar.</p>
      <article *ngFor="let caso of casos">
        <strong>Sanción #{{ caso.id }} · Reserva #{{ caso.reserva }} · Trabajador #{{ caso.trabajador }}</strong>
        <p>{{ caso.motivo }}</p>
        <ng-container *ngIf="caso.importe">
          <p>{{ caso.fundamento }}</p>
          <b>Multa de Bs {{ caso.importe }} · Saldo Bs {{ caso.saldo }}</b>
          <p *ngFor="let abono of caso.abonos">
            {{ abono.fecha | date:'dd/MM/yyyy' }} · {{ abono.reserva ? 'Retención de reserva #' + abono.reserva : 'Pago del trabajador' }}
            · Bs {{ abono.importe }} · Ref. {{ abono.referencia }}
          </p>
        </ng-container>
        <p *ngIf="caso.bloqueada">Cobro bloqueado por apelación pendiente o aprobada.</p>
        <ng-container *ngIf="!personal && !caso.bloqueada">
          <p *ngIf="!caso.importe && !caso.quejas.length">Falta una queja del cliente vinculada a esta reserva.</p>
          <button class="btn" *ngIf="!caso.importe && caso.quejas.length" (click)="abrir(caso,'multa')" [disabled]="ocupado">Evaluar multa</button>
          <ng-container *ngIf="+caso.saldo > 0">
            <button class="btn" (click)="abrir(caso,'retencion')" [disabled]="ocupado">Retener anticipo</button>
            <button class="btn btn-outline" (click)="abrir(caso,'pago')" [disabled]="ocupado">Registrar pago verificado</button>
          </ng-container>
          <form *ngIf="actual === caso" (ngSubmit)="guardar(caso)">
            <label *ngIf="tipo === 'multa'">Queja del cliente
              <select required [(ngModel)]="queja" name="queja"><option value="">Elige la queja</option>
                <option *ngFor="let q of caso.quejas" [value]="q.id">#{{ q.id }} · {{ q.texto }}</option>
              </select>
            </label>
            <label *ngIf="tipo === 'retencion'">Anticipo disponible de un servicio finalizado
              <select required [(ngModel)]="reserva" name="reserva"><option value="">Selecciona la reserva</option>
                <option *ngFor="let f of disponibles" [value]="f.reserva">#{{ f.reserva }} · Bs {{ f.disponible }}</option>
              </select>
              <small *ngIf="!disponibles.length">Sin fondos disponibles para este trabajador.</small>
            </label>
            <label>Importe en Bs<input required type="number" min="0.01" step="0.01" name="importe" [(ngModel)]="importe"></label>
            <label>{{ tipo === 'multa' ? 'Fundamento y pruebas revisadas (10 a 1000 caracteres)' : 'Referencia única del recibo o retención (4 a 100 caracteres)' }}
              <input required name="detalle" [(ngModel)]="detalle" [maxlength]="tipo === 'multa' ? 1000 : 100">
            </label>
            <label><input type="checkbox" name="verificado" [(ngModel)]="verificado"> Confirmo los datos y el importe de esta operación.</label>
            <button type="submit" class="btn" [disabled]="ocupado || !verificado || !importe || !detalle || (tipo==='retencion' && !reserva) || (tipo==='multa' && !queja)">
              {{ tipo === 'multa' ? 'Imponer multa' : tipo === 'pago' ? 'Confirmar pago recibido' : 'Aplicar retención' }}
            </button>
            <button type="button" class="btn btn-outline" [disabled]="ocupado" (click)="actual=null">Cancelar</button>
            <p *ngIf="error" role="alert">{{ error }}</p>
          </form>
        </ng-container>
      </article>
    </section>`,
  styles: [`
    section { margin: 2rem 0; }
    article { margin: 1rem 0; border: 1px solid #d8d2e7; border-radius: 16px; padding: 1rem; background:white; color:#281c40; overflow-wrap:anywhere; }
    label,b { display:block; margin: .85rem 0; }
    input:not([type=checkbox]),select { display:block; width:100%; padding:.8rem; border:1px solid #837594; border-radius:10px; }
    button { margin:.3rem; }
    [role=alert] { color:#9c2444; }
  `]
})
export class MultasComponent implements OnInit {
  @Input() personal = false;
  casos: Caso[] = [];
  fondos: Fondo[] = [];
  disponibles: Fondo[] = [];
  actual: Caso | null = null;
  ocupado = false;
  verificado = false;
  importe: number | null = null;
  tipo = '';
  queja = '';
  reserva = '';
  detalle = '';
  mensaje = '';
  error = '';

  constructor(private http: HttpClient) {}
  ngOnInit() { this.cargar(); }

  cargar() {
    this.ocupado = true;
    this.actual = null;
    this.error = '';
    this.http.get<{casos: Caso[]; fondos: Fondo[]}>('/api/multas' + (this.personal ? '/propias' : '')).subscribe(
      datos => {
        this.casos = datos.casos;
        this.fondos = datos.fondos;
        this.ocupado = false;
      }, () => {
        this.ocupado = false;
        this.error = 'No se pudieron consultar las multas.';
      });
  }

  abrir(caso: Caso, tipo: string) {
    this.actual = caso;
    this.tipo = tipo;
    this.importe = null;
    this.verificado = false;
    this.mensaje = this.error = this.queja = this.reserva = this.detalle = '';
    this.disponibles = this.fondos.filter(f => f.trabajador === caso.trabajador);
  }

  guardar(caso: Caso) {
    if (this.ocupado || !this.verificado) return;
    this.ocupado = true;
    this.http.post<{saldo: string}>('/api/multas/' + caso.id, {
      tipo: this.tipo, detalle: this.detalle, importe: String(this.importe), reserva: this.reserva, queja: this.queja
    }).subscribe(datos => {
      this.mensaje = 'Operación registrada. Saldo de la sanción #' + caso.id + ': Bs ' + datos.saldo;
      this.cargar();
    }, e => {
      this.ocupado = false;
      this.error = e.error?.message || 'Consulta el historial antes de reintentar.';
    });
  }
}
