import { Component, Input, OnChanges } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError } from 'rxjs/operators';

interface Resumen { total: number; porcentajeSi: number | null; }

@Component({
  selector: 'app-resumen-satisfaccion',
  template: `<div *ngIf="resumen | async as dato">
    <strong>Satisfacción de clientes</strong>
    <p *ngIf="dato.error" role="alert">No se pudo cargar la satisfacción. <button (click)="cargar()">Reintentar</button></p>
    <p *ngIf="!dato.error && !dato.total">Aún no hay respuestas.</p>
    <p *ngIf="dato.total">{{ dato.porcentajeSi }} % volvería a contratarlo · {{ dato.total }} {{ dato.total === 1 ? 'respuesta' : 'respuestas' }}</p>
  </div>`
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
