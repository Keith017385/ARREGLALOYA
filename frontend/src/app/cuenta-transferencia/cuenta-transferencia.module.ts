import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CuentaTransferenciaComponent } from './cuenta-transferencia.component';

@NgModule({
  imports: [CommonModule, FormsModule],
  declarations: [CuentaTransferenciaComponent],
  exports: [CuentaTransferenciaComponent],
})
export class CuentaTransferenciaModule {}
