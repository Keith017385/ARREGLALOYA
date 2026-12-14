import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { BotonWhatsappComponent } from './boton-whatsapp.component';
import { EstrellasComponent } from './estrellas.component';
import { SelectorEstrellasComponent } from './selector-estrellas.component';

/**
 * Piezas de interfaz que aparecen en más de una pantalla.
 *
 * Reúne lo que antes estaba copiado en varias plantillas: la escala de
 * estrellas del catálogo, del detalle de la solicitud y del formulario de
 * calificación, y el botón de WhatsApp del panel del trabajador. Así el aspecto
 * y el comportamiento se corrigen en un solo sitio.
 */
@NgModule({
  imports: [CommonModule],
  declarations: [EstrellasComponent, SelectorEstrellasComponent, BotonWhatsappComponent],
  exports: [EstrellasComponent, SelectorEstrellasComponent, BotonWhatsappComponent],
})
export class CompartidoModule {}
