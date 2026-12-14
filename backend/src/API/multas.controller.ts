import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { exigirUsuario, esIdValido, SolicitudConSesion } from './autenticacion/sesion';
import { MultasService } from '../SERVICE/multas.service';

@Controller('multas')
export class MultasController {
  constructor(private readonly multas: MultasService) {}

  @Get()
  listar(@Req() req: SolicitudConSesion) {
    return this.multas.listar(exigirUsuario(req), false);
  }

  @Get('propias')
  propias(@Req() req: SolicitudConSesion) {
    return this.multas.listar(exigirUsuario(req), true);
  }

  @Post(':sancion')
  guardar(@Req() req: SolicitudConSesion, @Param('sancion') id: string, @Body() datos: Record<string, unknown>) {
    const actor = exigirUsuario(req);
    if (!esIdValido(id)) throw new BadRequestException('Sanción inválida.');
    return this.multas.guardar(actor,id,datos);
  }
}
