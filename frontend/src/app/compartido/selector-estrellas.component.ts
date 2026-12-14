import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ESCALA_ESTRELLAS } from './puntuacion';

/**
 * Permite elegir una puntuación entera de 1 a 5.
 *
 * Cada estrella es un botón propio, así que se alcanza con el tabulador y se
 * activa con Enter o la barra espaciadora sin JavaScript adicional. `aria-pressed`
 * dice cuál está elegida; el objetivo táctil es de 44 px, el mínimo recomendado.
 */
@Component({
  selector: 'app-selector-estrellas',
  template: `
    <div class="selector" role="group" [attr.aria-label]="etiqueta">
      <button *ngFor="let estrella of escala" type="button"
        [class.elegida]="valor !== null && estrella <= valor"
        [attr.aria-label]="estrella + (estrella === 1 ? ' estrella' : ' estrellas')"
        [attr.aria-pressed]="valor === estrella"
        [disabled]="deshabilitado"
        (click)="elegir(estrella)">★</button>
    </div>
  `,
  styles: [`
    .selector { display: flex; gap: .35rem; }
    .selector button { min-width: 44px; min-height: 44px; border: 0; background: transparent;
      color: var(--rating-off); font-size: 2rem; line-height: 1; cursor: pointer; }
    .selector button.elegida { color: var(--rating-on); }
    .selector button[disabled] { cursor: default; opacity: .6; }
    .selector button:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; border-radius: 6px; }
  `],
})
export class SelectorEstrellasComponent {
  readonly escala = ESCALA_ESTRELLAS;

  @Input() valor: number | null = null;
  @Input() deshabilitado = false;
  @Input() etiqueta = 'Puntuación de 1 a 5 estrellas';
  @Output() valorChange = new EventEmitter<number>();

  elegir(estrella: number): void {
    if (this.deshabilitado) return;
    this.valor = estrella;
    this.valorChange.emit(estrella);
  }
}
