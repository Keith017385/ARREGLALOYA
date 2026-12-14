import { Component, Input } from '@angular/core';
import { ESCALA_ESTRELLAS, estrellasRedondeadas } from './puntuacion';

/**
 * Muestra una puntuación sobre cinco estrellas.
 *
 * Solo presenta: no consulta la API ni decide cuándo mostrarse. Las estrellas
 * se ocultan a los lectores de pantalla y el valor viaja en el `aria-label`,
 * porque cinco caracteres «★» repetidos no se leen como una nota.
 */
@Component({
  selector: 'app-estrellas',
  template: `
    <span class="estrellas" [attr.aria-label]="puntuacion + ' de 5 estrellas'">
      <span *ngFor="let estrella of escala"
        [class.llena]="estrella <= llenas" aria-hidden="true">★</span>
    </span>
  `,
  styles: [`
    .estrellas { display: inline-flex; gap: .08em; color: var(--rating-off); letter-spacing: .02em; }
    .estrellas .llena { color: var(--rating-on); }
  `],
})
export class EstrellasComponent {
  readonly escala = ESCALA_ESTRELLAS;

  /** Promedio tal como llega de la API. */
  @Input() puntuacion: string | number | null = null;

  get llenas(): number {
    return estrellasRedondeadas(this.puntuacion);
  }
}
