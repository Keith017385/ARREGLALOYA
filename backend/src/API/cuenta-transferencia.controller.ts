import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Header,
  NotFoundException,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';

import { CuentaTransferenciaService } from '../SERVICE/cuenta-transferencia.service';
import { ArchivoAdjunto, TAMANO_MAXIMO_IMAGEN } from '../CORE/imagen-adjunta';
import { SolicitudConSesion, exigirUsuario } from './autenticacion/sesion';

const SIN_PERMISO = 'Se requiere un superadministrador activo.';

/** Traduce el incumplimiento de una regla de CORE al código HTTP que le toca. */
function traducirRegla(error: unknown): never {
  if (error instanceof BadRequestException) throw error;
  if (error instanceof Error && !('status' in error)) throw new BadRequestException(error.message);
  throw error;
}

function enviarImagen(respuesta: Response, imagen: { mimeType: string; nombreArchivo: string; contenido: Buffer }) {
  respuesta.setHeader('Content-Type', imagen.mimeType);
  respuesta.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(imagen.nombreArchivo)}"`);
  respuesta.setHeader('X-Content-Type-Options', 'nosniff');
  respuesta.setHeader('Content-Security-Policy', 'sandbox');
  respuesta.send(imagen.contenido);
}

/**
 * El QR que ve el cliente en la pantalla de pago. Exige sesión, pero no un rol
 * concreto: es el mismo dato que ya se le muestra para transferir.
 */
@Controller('cuenta-transferencia')
export class CuentaTransferenciaPublicaController {
  constructor(private readonly servicio: CuentaTransferenciaService) {}

  @Get('qr')
  @Header('Cache-Control', 'private, no-store')
  async qr(@Req() solicitud: SolicitudConSesion, @Res() respuesta: Response) {
    exigirUsuario(solicitud);
    const imagen = await this.servicio.leerQr();
    if (!imagen) throw new NotFoundException('La plataforma no tiene un QR de pago cargado.');
    enviarImagen(respuesta, imagen);
  }
}

/** Edición de la cuenta. Solo un superadministrador activo. */
@Controller('superadministracion/cuenta-transferencia')
export class CuentaTransferenciaController {
  constructor(private readonly servicio: CuentaTransferenciaService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async consultar(@Req() solicitud: SolicitudConSesion) {
    const cuenta = await this.servicio.consultarParaEdicion(exigirUsuario(solicitud));
    if (!cuenta) throw new ForbiddenException(SIN_PERMISO);
    return cuenta;
  }

  @Put()
  async guardar(@Req() solicitud: SolicitudConSesion, @Body() cuerpo: unknown) {
    const actor = exigirUsuario(solicitud);
    try {
      const cuenta = await this.servicio.guardar(actor, cuerpo);
      if (!cuenta) throw new ForbiddenException(SIN_PERMISO);
      return cuenta;
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      traducirRegla(error);
    }
  }

  @Post('qr')
  @UseInterceptors(FileInterceptor('qr', { limits: { files: 1, fileSize: TAMANO_MAXIMO_IMAGEN } }))
  async subirQr(@Req() solicitud: SolicitudConSesion, @UploadedFile() archivo?: ArchivoAdjunto) {
    const actor = exigirUsuario(solicitud);
    if (!archivo) throw new BadRequestException('Adjunta la imagen del QR.');
    try {
      const cuenta = await this.servicio.guardarQr(actor, archivo);
      if (!cuenta) throw new ForbiddenException(SIN_PERMISO);
      return cuenta;
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      traducirRegla(error);
    }
  }

  @Delete('qr')
  async quitarQr(@Req() solicitud: SolicitudConSesion) {
    const cuenta = await this.servicio.quitarQr(exigirUsuario(solicitud));
    if (!cuenta) throw new ForbiddenException(SIN_PERMISO);
    return cuenta;
  }
}
