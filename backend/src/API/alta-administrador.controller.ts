import { Body, Controller, ForbiddenException, Get, HttpCode, Post, Req } from '@nestjs/common';

import { AltaAdministradorService } from '../SERVICE/alta-administrador.service';
import { DatosAltaAdministrador } from '../CORE/usuarios/alta-administrador';
import { SolicitudConSesion, exigirUsuario } from './autenticacion/sesion';

const SIN_PERMISO = 'Se requiere un superadministrador activo.';

/**
 * Alta de administradores, solo para superadministracion.
 *
 * El servicio devuelve null cuando quien pide no es un superadministrador
 * activo, y aqui eso se traduce a 403. Sin sesion, exigirUsuario corta antes
 * con un 401.
 */
@Controller('superadministracion/administradores')
export class AltaAdministradorController {
  constructor(private readonly servicio: AltaAdministradorService) {}

  @Get()
  async listar(@Req() solicitud: SolicitudConSesion) {
    const actorId = exigirUsuario(solicitud);
    const lista = await this.servicio.listar(actorId);
    if (lista === null) throw new ForbiddenException(SIN_PERMISO);
    return lista;
  }

  @Post()
  @HttpCode(201)
  async crear(@Req() solicitud: SolicitudConSesion, @Body() datos: DatosAltaAdministrador) {
    const actorId = exigirUsuario(solicitud);
    const creado = await this.servicio.crear(actorId, datos);
    if (creado === null) throw new ForbiddenException(SIN_PERMISO);
    return creado;
  }
}
