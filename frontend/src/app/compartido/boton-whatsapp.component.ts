import { Component, Input } from '@angular/core';

/**
 * Enlace para escribirle por WhatsApp a la otra parte de un servicio.
 *
 * Normaliza el teléfono al formato que espera wa.me y no se dibuja si no hay
 * un número utilizable, de modo que la plantilla que lo usa no tiene que
 * comprobarlo antes. Los teléfonos bolivianos de 7 u 8 cifras reciben el
 * prefijo 591.
 */
@Component({
  selector: 'app-boton-whatsapp',
  template: `
    <a *ngIf="numero" class="whatsapp" [href]="'https://wa.me/' + numero"
      target="_blank" rel="noopener noreferrer" [attr.aria-label]="descripcion || etiqueta">
      <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
        <circle cx="16" cy="16" r="15" fill="#fff"/>
        <path fill="#25D366" d="M16 3.7c-6.8 0-12.3 5.2-12.3 11.6 0 2.3.7 4.4 1.9 6.2l-1.3 5.4 5.8-1.5c1.8.9 3.8 1.4 5.9 1.4 6.8 0 12.3-5.2 12.3-11.6S22.8 3.7 16 3.7z"/>
        <path fill="#fff" d="M21.1 18.1c-.3-.1-1.6-.8-1.9-.9-.3-.1-.5-.1-.7.2-.2.3-.7.9-.9 1.1-.2.2-.3.2-.6.1-.3-.1-1.1-.4-2.1-1.2-.8-.7-1.3-1.5-1.5-1.8-.2-.3 0-.4.1-.6l.4-.4c.1-.1.2-.3.3-.4.1-.2 0-.3 0-.5-.1-.1-.7-1.6-.9-2.1-.2-.5-.5-.4-.7-.4h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.4s1 2.8 1.1 3c.1.2 2 3 4.8 4.2.7.3 1.2.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.6-.7 1.8-1.3.2-.6.2-1.1.2-1.3-.1-.1-.3-.2-.6-.4z"/>
      </svg>{{ etiqueta }}</a>
  `,
  styles: [`
    .whatsapp { display: inline-flex; align-items: center; gap: .5rem; min-height: 44px;
      margin: 5px 7px 0 0; padding: .7rem 1rem; border: 1px solid var(--whatsapp);
      border-radius: 10px; background: var(--whatsapp); color: #fff;
      font-weight: 700; text-decoration: none; }
    .whatsapp:hover, .whatsapp:focus-visible { background: var(--whatsapp-oscuro); border-color: var(--whatsapp-oscuro); }
    .whatsapp:focus-visible { outline: 3px solid var(--primary); outline-offset: 2px; }
    .whatsapp svg { width: 1.25rem; height: 1.25rem; flex: none; }
  `],
})
export class BotonWhatsappComponent {
  /** Texto visible del enlace. */
  @Input() etiqueta = 'Contactar por WhatsApp';

  /** Nombre accesible, cuando conviene decir a quién se escribe. */
  @Input() descripcion = '';

  private digitos = '';

  @Input()
  set telefono(valor: string | null | undefined) {
    this.digitos = String(valor || '').replace(/\D/g, '');
  }

  /** Número listo para wa.me, o cadena vacía si no hay uno utilizable. */
  get numero(): string {
    const digitos = this.digitos;
    if (!digitos) return '';
    if (digitos.indexOf('00') === 0) return digitos.slice(2);
    if (digitos.indexOf('591') === 0) return digitos;
    if (digitos.charAt(0) === '0' && (digitos.length === 8 || digitos.length === 9)) {
      return '591' + digitos.slice(1);
    }
    if (digitos.length === 7 || digitos.length === 8) return '591' + digitos;
    return digitos;
  }
}
