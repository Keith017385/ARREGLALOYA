import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, NotFoundException, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { SoporteClienteService } from '../SERVICE/soporte-cliente.service';

interface SolicitudAutenticada { user?: { usuarioId?: unknown }; }
function actor(solicitud: SolicitudAutenticada): string {
  const id = solicitud.user?.usuarioId;
  if (typeof id !== 'string' || !/^[1-9][0-9]{0,18}$/.test(id) || BigInt(id) > 9223372036854775807n) {
    throw new UnauthorizedException('Inicia sesión para continuar.');
  }
  return id;
}
function idValido(id: string): boolean { return /^[1-9][0-9]{0,18}$/.test(id) && BigInt(id) <= 9223372036854775807n; }

@Controller()
export class SoporteClienteController {
  constructor(private readonly servicio: SoporteClienteService) {}

  @Get('cliente/quejas/reservas')
  @Header('Cache-Control', 'no-store')
  async listarReservasCliente(@Req() solicitud: SolicitudAutenticada) {
    try { return await this.servicio.listarReservasCliente(actor(solicitud)); } catch (error) { this.traducir(error); }
  }

  @Post('cliente/quejas')
  async crear(@Req() solicitud: SolicitudAutenticada, @Body() cuerpo: { reservaId?: unknown; categoria?: unknown; descripcion?: unknown } | undefined) {
    try { return await this.servicio.crear(actor(solicitud), {
      reservaId: cuerpo?.reservaId, categoria: cuerpo?.categoria, descripcion: cuerpo?.descripcion,
    }); } catch (error) { this.traducir(error); }
  }

  @Get('cliente/quejas')
  @Header('Cache-Control', 'no-store')
  async listarPropias(@Req() solicitud: SolicitudAutenticada) {
    try { return await this.servicio.listarPropias(actor(solicitud)); } catch (error) { this.traducir(error); }
  }

  @Get('administracion/quejas-clientes')
  @Header('Cache-Control', 'no-store')
  async listarAdministracion(@Req() solicitud: SolicitudAutenticada) {
    try { return await this.servicio.listarAdministracion(actor(solicitud)); } catch (error) { this.traducir(error); }
  }

  @Post('administracion/quejas-clientes/:quejaId/respuesta')
  async responder(@Req() solicitud: SolicitudAutenticada, @Param('quejaId') quejaId: string,
    @Body() cuerpo: { respuesta?: unknown; cerrar?: unknown } | undefined) {
    if (!idValido(quejaId)) throw new BadRequestException('El número de queja no es válido.');
    try { return await this.servicio.responder(actor(solicitud), quejaId, {
      respuesta: cuerpo?.respuesta, cerrar: cuerpo?.cerrar,
    }); } catch (error) { this.traducir(error); }
  }

  private traducir(error: unknown): never {
    if (error instanceof BadRequestException || error instanceof ForbiddenException
        || error instanceof NotFoundException || error instanceof UnauthorizedException) throw error;
    if (error instanceof Error) throw error;
    throw new Error('No se pudo completar la operación de soporte.');
  }
}
