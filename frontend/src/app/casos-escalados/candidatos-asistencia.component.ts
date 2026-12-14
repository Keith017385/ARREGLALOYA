import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

interface CandidatoAsistencia {
  respuestaId: string;
  asistenciaId: string;
  reservaId: string;
  reservaEstado: string;
  servicio: string;
  clienteNombre: string;
  trabajadorNombre: string;
  inicioProgramado: string | null;
  rechazadaEn: string;
  fechaVencimientoBolivia: string;
  diasVencidos: number;
}

@Component({
  selector: 'app-candidatos-asistencia',
  template: `
    <h1>Candidatos a escalamiento</h1>
    <p>Este reporte identifica rechazos de asistencia cuyo plazo de revisión administrativa venció.
       Sirve para ubicar los casos que podrían necesitar seguimiento global.</p>

    <aside class="aclaracion" aria-label="Qué hace este reporte">
      <strong>Solo consulta:</strong> abrir o actualizar esta pantalla no cambia la reserva,
      no sanciona a nadie y no aprueba ni rechaza pagos. Aquí todavía no se registra una decisión.
      La tabla muestra los datos asociados que existen en la reserva; el sistema registra el rechazo
      y su fecha, pero no guarda un motivo escrito para ese rechazo.
    </aside>

    <p *ngIf="cargando" role="status">Consultando candidatos…</p>
    <p *ngIf="error" role="alert">{{ error }}</p>

    <ng-container *ngIf="candidatos as lista">
      <p *ngIf="lista.length === 0">No hay rechazos de asistencia con el plazo vencido.</p>
      <p *ngIf="lista.length === 50">Se muestran los 50 rechazos vencidos más antiguos.</p>

      <div *ngIf="lista.length > 0" class="casos">
        <article *ngFor="let caso of lista" class="caso">
          <header>
            <div>
              <p class="etiqueta">CASO DE ASISTENCIA · #{{ caso.respuestaId }}</p>
              <h2>Reserva #{{ caso.reservaId }} · {{ caso.servicio }}</h2>
            </div>
            <span class="vencimiento">{{ caso.diasVencidos }} días vencido{{ caso.diasVencidos === 1 ? '' : 's' }}</span>
          </header>
          <dl>
            <div><dt>Cliente</dt><dd>{{ caso.clienteNombre }}</dd></div>
            <div><dt>Trabajador</dt><dd>{{ caso.trabajadorNombre }}</dd></div>
            <div><dt>Estado de reserva</dt><dd>{{ caso.reservaEstado }}</dd></div>
            <div><dt>Inicio programado</dt><dd>{{ caso.inicioProgramado ? (caso.inicioProgramado | date:'dd/MM/yyyy HH:mm':'-0400') : 'No registrado' }}</dd></div>
            <div><dt>Declaración de asistencia</dt><dd>#{{ caso.asistenciaId }}</dd></div>
            <div><dt>Respuesta rechazada</dt><dd>#{{ caso.respuestaId }}</dd></div>
            <div><dt>Rechazo registrado</dt><dd>{{ caso.rechazadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</dd></div>
            <div><dt>Plazo vencido</dt><dd>{{ caso.fechaVencimientoBolivia }}</dd></div>
          </dl>
          <p class="limite">El vencimiento indica que pasó el plazo de revisión; por sí solo no determina quién tiene razón.</p>
        </article>
      </div>
    </ng-container>

    <button class="btn btn-outline" type="button" [disabled]="cargando" (click)="cargar()">
      Actualizar reporte
    </button>
  `,
  styles: [`
    .aclaracion { margin: 1rem 0; padding: 1rem; border: 1px solid #dfc98d; border-radius: 0.75rem; background: #fff9e9; line-height: 1.55; }
    .casos { display: grid; gap: 1rem; margin: 1rem 0; }
    .caso { border: 1px solid #dfd1be; border-radius: 0.9rem; padding: 1.1rem; background: #fff; }
    .caso header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
    .caso h2 { margin: 0.2rem 0 0; font-size: 1.2rem; }
    .etiqueta { margin: 0; font-size: 0.75rem; letter-spacing: 0.08em; font-weight: 700; color: var(--purple); }
    .vencimiento { flex: 0 0 auto; padding: 0.45rem 0.65rem; border-radius: 999px; background: #fff0e9; color: #9b3e1f; font-weight: 700; }
    dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 0.9rem; margin: 1rem 0; }
    dl div { min-width: 0; }
    dt { font-size: 0.8rem; color: var(--muted); }
    dd { margin: 0.2rem 0 0; font-weight: 600; overflow-wrap: anywhere; }
    .limite { margin: 0; color: var(--muted); }
    @media (max-width: 600px) { .caso header { display: block; } .vencimiento { display: inline-block; margin-top: 0.7rem; } }
  `],
})
export class CandidatosAsistenciaComponent implements OnInit, OnDestroy {
  candidatos: CandidatoAsistencia[] | null = null;
  cargando = false;
  error = '';
  private consulta = Subscription.EMPTY;

  constructor(private readonly http: HttpClient) {}

  ngOnInit(): void {
    this.cargar();
  }

  ngOnDestroy(): void {
    this.consulta.unsubscribe();
  }

  cargar(): void {
    if (this.cargando) {
      return;
    }

    this.candidatos = null;
    this.error = '';
    this.cargando = true;

    const ruta = '/api/superadministracion/candidatos-escalamiento/asistencia';
    this.consulta = this.http.get<CandidatoAsistencia[]>(ruta)
      .pipe(finalize(() => { this.cargando = false; }))
      .subscribe(
        (candidatos) => { this.candidatos = candidatos; },
        (error: HttpErrorResponse) => {
          if (error.status === 401) {
            this.error = 'Inicia sesión para consultar los candidatos a escalamiento.';
          } else if (error.status === 403) {
            this.error = 'Se requiere una cuenta de superadministrador activa.';
          } else {
            this.error = 'No se pudo consultar el reporte de asistencia.';
          }
        },
      );
  }
}
