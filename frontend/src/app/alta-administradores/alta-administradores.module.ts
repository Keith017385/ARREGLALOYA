import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AltaAdministradoresComponent } from './alta-administradores.component';

@NgModule({
  imports: [CommonModule, FormsModule],
  declarations: [AltaAdministradoresComponent],
  exports: [AltaAdministradoresComponent],
})
export class AltaAdministradoresModule {}
