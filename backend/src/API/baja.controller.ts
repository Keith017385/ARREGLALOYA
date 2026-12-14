import { Body, Controller, HttpCode, Post, Req } from '@nestjs/common';
import { exigirUsuario, SolicitudConSesion } from './autenticacion/sesion';
import { BajaService } from '../SERVICE/baja.service';

@Controller('usuarios')
export class BajaController {
  constructor(private readonly servicio: BajaService) {}

  @Post('baja')
  @HttpCode(204)
  async baja(@Req() req: SolicitudConSesion, @Body('password') password: unknown) {
    await this.servicio.solicitar(exigirUsuario(req), password);
  }
}
