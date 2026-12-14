import { BadRequestException, Controller, Get, Header, HttpCode, Param, Post, Req, Sse } from '@nestjs/common';
import { interval, map, merge, startWith, takeUntil, timer } from 'rxjs';
import { NotificacionesService } from '../SERVICE/notificaciones.service';
import { exigirUsuario, esIdValido, SolicitudConSesion } from './autenticacion/sesion';

@Controller('notificaciones')
export class NotificacionesController {
  constructor(private readonly servicio: NotificacionesService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  listar(@Req() req: SolicitudConSesion) {
    return this.servicio.listar(exigirUsuario(req));
  }

  @Sse('eventos')
  eventos(@Req() req: SolicitudConSesion) {
    // Solo señales. El contenido siempre se consulta por HTTP con la sesión vigente.
    return merge(
      this.servicio.eventos(exigirUsuario(req)),
      interval(20000).pipe(map(() => ({ type: 'pulso', data: 'ok' }))),
    ).pipe(startWith({ data: 'actualizar' }), takeUntil(timer(300000)));
  }

  @Post(':id/lectura')
  @HttpCode(204)
  leer(@Req() req: SolicitudConSesion, @Param('id') id: string) {
    const actor = exigirUsuario(req);
    if (!esIdValido(id)) {
      throw new BadRequestException('Identificador inválido.');
    }
    return this.servicio.leer(actor, id);
  }
}
