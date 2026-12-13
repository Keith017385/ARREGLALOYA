import { Body, Controller, Get, HttpCode, Post, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { UsuariosService } from '../SERVICE/usuarios.service';
import { AutenticacionService } from '../SERVICE/usuarios/autenticacion.service';
import { DatosRegistro, PerfilUsuario } from '../CORE/usuarios/usuario';
import { exigirUsuario, SolicitudConSesion } from './autenticacion/sesion';

export const NOMBRE_COOKIE_SESION = 'arreglalo.sid';

function guardarSesion(req: Request): Promise<void> {
  return new Promise((resolve, reject) => req.session.save(error => error ? reject(error) : resolve()));
}

@Controller('usuarios')
export class UsuariosController {
  constructor(
    private readonly usuariosService: UsuariosService,
    private readonly autenticacion: AutenticacionService,
  ) {}

  @Get('zonas')
  zonasRegistro() {
    return this.usuariosService.listarZonasRegistro();
  }

  @Post('sesion')
  @HttpCode(200)
  async iniciarSesion(@Req() req: Request, @Body() datos?: { identificadorAcceso?: unknown; contrasena?: unknown }) {
    const { usuarioId } = await this.autenticacion.iniciarSesion(
      datos?.identificadorAcceso,
      datos?.contrasena,
      req.ip || req.socket.remoteAddress || 'desconocida',
    );
    // Nueva sesión tras autenticar: evita la fijación de sesión.
    await new Promise<void>((resolve, reject) => req.session.regenerate(error => error ? reject(error) : resolve()));
    req.session.usuarioId = usuarioId;
    await guardarSesion(req);
    return { usuarioId };
  }

  @Post('sesion/cerrar')
  @HttpCode(204)
  async cerrarSesion(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await new Promise<void>((resolve, reject) => req.session.destroy(error => error ? reject(error) : resolve()));
    res.clearCookie(NOMBRE_COOKIE_SESION, {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
    });
  }

  @Get('perfil')
  consultarPerfil(@Req() solicitud: SolicitudConSesion) {
    return this.usuariosService.consultarPerfil(exigirUsuario(solicitud, 'No autorizado'));
  }

  @Put('perfil')
  actualizarPerfil(@Req() solicitud: SolicitudConSesion, @Body() datos?: Partial<PerfilUsuario>) {
    return this.usuariosService.actualizarPerfil(exigirUsuario(solicitud, 'No autorizado'), datos);
  }

  @Post('registro')
  registrar(@Body() datos: DatosRegistro) {
    return this.usuariosService.registrarUsuario(datos);
  }
}
