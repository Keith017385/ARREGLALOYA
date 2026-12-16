import { BadRequestException, Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { esIdValido, exigirUsuario, SolicitudConSesion } from './autenticacion/sesion';
import { EncuestaSatisfaccionService } from '../SERVICE/encuesta-satisfaccion.service';

@Controller()
export class EncuestaSatisfaccionController {
  constructor(private readonly servicio: EncuestaSatisfaccionService) {}

  @Get('reservas/:id/encuesta-satisfaccion')
  estado(@Req() solicitud: SolicitudConSesion, @Param('id') id: string) {
    const cliente = exigirUsuario(solicitud);
    if (!esIdValido(id)) throw new BadRequestException('Reserva inválida.');
    return this.servicio.estado(id, cliente);
  }

  @Post('reservas/:id/encuesta-satisfaccion')
  responder(@Req() solicitud: SolicitudConSesion, @Param('id') id: string,
            @Body() cuerpo?: { volveriaAContratar?: unknown }) {
    const clienteId = exigirUsuario(solicitud);
    if (!esIdValido(id)) throw new BadRequestException('Reserva inválida.');
    if (typeof cuerpo?.volveriaAContratar !== 'boolean') {
      throw new BadRequestException('Indica si volverías a contratar al trabajador con un valor booleano.');
    }
    return this.servicio.responder(id, clienteId, cuerpo.volveriaAContratar);
  }

  @Get('trabajadores/:id/encuesta-satisfaccion')
  resumen(@Param('id') id: string) {
    if (!esIdValido(id)) throw new BadRequestException('Trabajador inválido.');
    return this.servicio.resumen(id);
  }
}
