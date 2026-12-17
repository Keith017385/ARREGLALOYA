import { EncuestaSatisfaccionComponent } from './encuesta-satisfaccion.component';
import { ResumenSatisfaccionComponent } from './resumen-satisfaccion.component';
import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FinalizacionServicioComponent } from './finalizacion-servicio.component';

@NgModule({
  declarations: [FinalizacionServicioComponent, EncuestaSatisfaccionComponent, ResumenSatisfaccionComponent],
  imports: [CommonModule, FormsModule],
  exports: [FinalizacionServicioComponent, EncuestaSatisfaccionComponent, ResumenSatisfaccionComponent],
})
export class FinalizacionServicioModule {}