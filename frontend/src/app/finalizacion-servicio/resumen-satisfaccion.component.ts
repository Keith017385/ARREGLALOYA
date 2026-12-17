import { Component, Input, OnChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

interface Resumen { positivas: number; total: number; porcentajeSi: number | null; }

@Component({
  selector: 'app-resumen-satisfaccion',
  styleUrls: ['./satisfaccion.css'],
  template: `
    <section class="card" *ngIf="resumen | async as dato">
      <div class="row heading">
        <h2>Satisfacción de clientes</h2>
        <strong *ngIf="dato.total" class="score">{{ dato.porcentajeSi }} %</strong>
      </div>
      <ng-container *ngIf="dato.total">
        <progress max="100" [value]="dato.porcentajeSi" aria-label="Porcentaje de respuestas positivas"></progress>
        <p class="muted">{{ dato.positivas }} de {{ dato.total }} {{ dato.total === 1 ? 'respuesta positiva' : 'respuestas positivas' }} a «¿Volverías a contratar a este trabajador?»</p>
      </ng-container>
      <p class="muted" *ngIf="!dato.error && !dato.total">Aún no hay respuestas.</p>
      <p *ngIf="dato.error" role="alert">No se pudo cargar la satisfacción. <button type="button" class="btn btn-outline" (click)="cargar()">Reintentar</button></p>
    </section>`
})
export class ResumenSatisfaccionComponent implements OnChanges {
  @Input() trabajadorId = '';
  resumen!: Observable<Partial<Resumen> & { error?: boolean }>;
  constructor(private readonly http: HttpClient) {}
  ngOnChanges() { this.cargar(); }
  cargar() {
    this.resumen = this.http.get<Resumen>('/api/trabajadores/' + encodeURIComponent(this.trabajadorId) + '/encuesta-satisfaccion')
      .pipe(catchError(() => of({ error: true })));
  }
}
