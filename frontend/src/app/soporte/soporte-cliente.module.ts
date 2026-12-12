import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { CentroAyudaComponent } from './centro-ayuda.component';
import { SoporteAdministracionComponent } from './soporte-administracion.component';

@NgModule({ declarations: [CentroAyudaComponent, SoporteAdministracionComponent], imports: [CommonModule, FormsModule], exports: [CentroAyudaComponent, SoporteAdministracionComponent] })
export class SoporteClienteModule {}
