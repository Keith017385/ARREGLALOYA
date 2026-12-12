import { BadRequestException, Controller, Get, Header, Query, Req, UnauthorizedException } from '@nestjs/common';
import { CatalogoTrabajadoresService } from '../SERVICE/catalogo-trabajadores.service';

function validarCategoriaId(valor: unknown): string {
  if (
    typeof valor !== 'string'
    || !/^[1-9][0-9]{0,18}$/.test(valor)
    || BigInt(valor) > 9223372036854775807n
  ) {
    throw new BadRequestException('Selecciona una categoría válida.');
  }
  return valor;
}

@Controller('catalogo')
export class CatalogoTrabajadoresController {
  constructor(private readonly servicio: CatalogoTrabajadoresService) {}

  @Get('trabajadores')
  @Header('Cache-Control', 'no-store')
  listar(@Query('categoriaId') categoriaId: unknown) {
    return this.servicio.listar(validarCategoriaId(categoriaId));
  }

  @Get('mis-trabajadores')
  @Header('Cache-Control', 'no-store')
  listarConocidos(@Req() solicitud: { user?: { usuarioId?: unknown } }) {
    const clienteId = solicitud.user?.usuarioId;
    if (typeof clienteId !== 'string' || !/^[1-9][0-9]{0,18}$/.test(clienteId)
        || BigInt(clienteId) > 9223372036854775807n) {
      throw new UnauthorizedException('Inicia sesión para ver tus trabajadores anteriores.');
    }
    return this.servicio.listarConocidos(clienteId);
  }
}
