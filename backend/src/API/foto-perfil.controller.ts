import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { FotoPerfilService } from '../SERVICE/foto-perfil.service';
import { ArchivoAdjunto, TAMANO_MAXIMO_IMAGEN } from '../CORE/imagen-adjunta';
import { SolicitudConSesion, esIdValido, exigirUsuario } from './autenticacion/sesion';

const SIN_PERFIL = 'No encontramos el perfil de esta persona.';

@Controller('perfil')
export class FotoPerfilController {
  constructor(private readonly servicio: FotoPerfilService) {}

  /** Lo que la pantalla de perfil necesita: si hay foto y si el rol la exige. */
  @Get('foto/estado')
  @Header('Cache-Control', 'private, no-store')
  estado(@Req() solicitud: SolicitudConSesion) {
    return this.servicio.estado(exigirUsuario(solicitud));
  }

  /**
   * La foto de cualquier persona, para quien tenga sesión: cliente y
   * trabajador se ven la cara al coordinar un servicio.
   */
  @Get(':usuarioId/foto')
  @Header('Cache-Control', 'private, max-age=60')
  async foto(
    @Req() solicitud: SolicitudConSesion,
    @Param('usuarioId') usuarioId: string,
    @Res() respuesta: Response,
  ) {
    exigirUsuario(solicitud);
    if (!esIdValido(usuarioId)) throw new BadRequestException('El identificador de usuario no es válido.');
    const imagen = await this.servicio.leer(usuarioId);
    if (!imagen) throw new NotFoundException('Esta persona no tiene foto de perfil.');
    respuesta.setHeader('Content-Type', imagen.mimeType);
    respuesta.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(imagen.nombreArchivo)}"`);
    respuesta.setHeader('X-Content-Type-Options', 'nosniff');
    respuesta.setHeader('Content-Security-Policy', 'sandbox');
    respuesta.send(imagen.contenido);
  }

  @Post('foto')
  @UseInterceptors(FileInterceptor('foto', { limits: { files: 1, fileSize: TAMANO_MAXIMO_IMAGEN } }))
  async subir(@Req() solicitud: SolicitudConSesion, @UploadedFile() archivo?: ArchivoAdjunto) {
    const usuarioId = exigirUsuario(solicitud);
    if (!archivo) throw new BadRequestException('Adjunta la imagen.');
    try {
      const estado = await this.servicio.guardar(usuarioId, archivo);
      if (!estado) throw new NotFoundException(SIN_PERFIL);
      return estado;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (error instanceof Error && !('status' in error)) throw new BadRequestException(error.message);
      throw error;
    }
  }

  @Delete('foto')
  async quitar(@Req() solicitud: SolicitudConSesion) {
    const usuarioId = exigirUsuario(solicitud);
    try {
      const estado = await this.servicio.quitar(usuarioId);
      if (!estado) throw new NotFoundException(SIN_PERFIL);
      return estado;
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      if (error instanceof Error && !('status' in error)) throw new BadRequestException(error.message);
      throw error;
    }
  }
}
