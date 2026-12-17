import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';

interface EstadoEncuesta { disponible: boolean; respuesta: boolean | null; }

@Component({
  selector: 'app-encuesta-satisfaccion',
  styleUrls: ['./satisfaccion.css'],
  template: `
    <section class="card question" *ngIf="estado?.disponible" aria-label="Encuesta de satisfacción">
      <h3>¿Volverías a contratar a este trabajador?</h3>
      <div class="row actions" *ngIf="estado.respuesta === null">
        <button class="btn" type="button" [disabled]="enviando" (click)="responder(true)">Sí</button>
        <button class="btn btn-outline" type="button" [disabled]="enviando" (click)="responder(false)">No</button>
      </div>
      <p class="row actions" role="status" *ngIf="estado.respuesta !== null"><span class="answer" [class.answer-negative]="estado.respuesta === false"><span aria-hidden="true">{{ estado.respuesta ? '✓' : '✕' }}</span> {{ estado.respuesta ? 'Sí' : 'No' }}</span> Gracias por compartir tu experiencia.</p>
    </section>
    <p *ngIf="error" role="alert">{{ error }} <button class="btn btn-outline" (click)="cargar()">Reintentar</button></p>`
})
export class EncuestaSatisfaccionComponent implements OnChanges, OnDestroy {
  @Input() reservaId = '';
  estado: EstadoEncuesta | null = null;
  enviando = false;
  error = '';
  private peticion = Subscription.EMPTY;
  constructor(private readonly http: HttpClient) {}
  private get ruta() { return '/api/reservas/' + encodeURIComponent(this.reservaId) + '/encuesta-satisfaccion'; }
  ngOnChanges() { this.cargar(); }
  ngOnDestroy() { this.peticion.unsubscribe(); }
  cargar() {
    this.peticion.unsubscribe();
    this.estado = null;
    this.error = '';
    this.enviando = false;
    this.peticion = this.http.get<EstadoEncuesta>(this.ruta).subscribe(
      estado => this.estado = estado,
      e => { if (![401,403,404].includes(e.status)) this.error = 'No se pudo cargar la encuesta.'; });
  }
  responder(valor: boolean) {
    if (this.enviando || !this.estado || this.estado.respuesta !== null) return;
    this.enviando = true;
    this.peticion = this.http.post(this.ruta, { volveriaAContratar: valor }).subscribe(
      () => { this.estado = { disponible: true, respuesta: valor }; this.enviando = false; },
      () => { this.error = 'No se pudo confirmar tu respuesta. Consulta su estado.'; });
  }
}
