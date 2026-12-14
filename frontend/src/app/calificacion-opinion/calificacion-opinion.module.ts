import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CalificacionOpinionComponent } from './calificacion-opinion.component';
import { CompartidoModule } from '../compartido/compartido.module';

@NgModule({
  imports: [CommonModule, FormsModule, CompartidoModule],
  declarations: [CalificacionOpinionComponent],
  exports: [CalificacionOpinionComponent],
})
export class CalificacionOpinionModule {}
