import { Component, EventEmitter, Output } from '@angular/core';
import { CuentaApiService } from './cuenta-api.service';

@Component({
  selector: 'app-baja',
  styles: [`
    :host { display:block; margin-top:2rem; border-top:1px solid #ddd; padding-top:1rem }
    form { max-width:34rem; line-height:1.5 }
    input { display:block; width:100%; box-sizing:border-box; padding:.75rem; margin:.5rem 0 }
    .peligro { background:#962143; color:white }
  `],
  template: `
    <button *ngIf="!abierta" class="btn btn-outline" (click)="abierta=true">Dar de baja mi cuenta</button>
    <form *ngIf="abierta" (ngSubmit)="confirmar()">
      <h3>Baja definitiva</h3>
      <p>Perderás el acceso a todos tus perfiles. Se conserva el historial de operaciones.
      Se cancelarán tus solicitudes abiertas y citas sin cobro y se avisará a la otra parte.
      Si tienes trabajos o pagos pendientes, primero debes resolverlos.</p>
      <label>Contraseña actual<input type="password" autocomplete="current-password"
        name="clave" required [(ngModel)]="clave"></label>
      <p *ngIf="error" role="alert">{{ error }}</p>
      <div class="actions">
        <button type="button" class="btn btn-outline" [disabled]="enviando"
          (click)="abierta=false; clave=''; error=''">Conservar mi cuenta</button>
        <button class="btn peligro" [disabled]="enviando || !clave">Confirmar baja definitiva</button>
      </div>
    </form>`
})
export class BajaComponent {
  @Output() completada = new EventEmitter<void>();
  abierta = false;
  enviando = false;
  clave = '';
  error = '';

  constructor(private readonly api: CuentaApiService) {}

  confirmar() {
    if (!this.clave || this.enviando) return;
    this.enviando = true;
    this.api.baja(this.clave).subscribe(
      () => this.completada.emit(),
      e => {
        this.enviando = false;
        this.error = e.error?.message || 'No se pudo confirmar la baja.';
      });
    this.clave = '';
  }
}
