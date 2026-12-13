import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header,
  NotFoundException, Param, Post, Req, UnauthorizedException, UploadedFile, UseInterceptors,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import type { EvidenciaDevolucion } from '../../CORE/devolucion/devolucion.repository';
import { DevolucionService } from '../../SERVICE/devolucion/devolucion.service';

interface SolicitudAuth { user?: { usuarioId?: unknown }; }
interface Archivo { originalname: string; mimetype: string; buffer: Buffer; }
function idValido(value: unknown): value is string { return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n; }
function actor(req: SolicitudAuth): string {
  if (!idValido(req.user?.usuarioId)) throw new UnauthorizedException('Inicia sesión para continuar.');
  return req.user.usuarioId;
}
function id(value: string): string { if (!idValido(value)) throw new BadRequestException('El identificador no es válido.'); return value; }
function evidencia(file?: Archivo): EvidenciaDevolucion | null {
  if (!file) return null;
  const valid = file.buffer.length >= 5 && file.buffer.length <= 5 * 1024 * 1024 && (
    (file.mimetype === 'application/pdf' && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-')
    || (file.mimetype === 'image/png' && file.buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
    || (file.mimetype === 'image/jpeg' && file.buffer[0] === 0xff && file.buffer[1] === 0xd8 && file.buffer[2] === 0xff)
  );
  if (!valid) throw new BadRequestException('La evidencia debe ser un PDF, PNG o JPG válido de hasta 5 MB.');
  return { nombre: file.originalname.replace(/[\r\n\\/]/g, '_').slice(0, 180), mime: file.mimetype as EvidenciaDevolucion['mime'], contenido: file.buffer };
}
function traducir(error: unknown): never {
  if (!(error instanceof Error)) throw error;
  const msg = error.message;
  if (msg.includes('rol administrativo activo') || msg === 'Se requiere un administrador activo.'
      || msg.includes('Solo Administración') || msg.includes('Superadministración solo')) throw new ForbiddenException(msg);
  if (msg.startsWith('No se encontró')) throw new NotFoundException(msg);
  if (msg.includes('Describe') || msg.includes('fecha') || msg.includes('Escribe') || msg.includes('Registra') || msg.includes('Adjunta') || msg.includes('Indica')) throw new BadRequestException(msg);
  if (msg.includes('no corresponde') || msg.includes('no está en curso') || msg.includes('No se pudo solicitar') || msg.includes('venció') || msg.includes('ya se resolvió') || msg.includes('no venció') || msg.includes('no hay un reembolso')) throw new ConflictException(msg);
  throw error;
}

@Controller()
export class DevolucionController {
  constructor(private readonly service: DevolucionService) {}

  @Post('reservas/:reservaId/devoluciones')
  @UseInterceptors(FileInterceptor('evidencia', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async solicitar(@Req() req: SolicitudAuth, @Param('reservaId') reservaId: string,
    @Body() body: { motivo?: unknown; incidenteEn?: unknown }, @UploadedFile() file?: Archivo) {
    try { return await this.service.solicitar(id(reservaId), actor(req), body?.motivo, body?.incidenteEn, evidencia(file)); }
    catch (error) { traducir(error); }
  }

  @Get('cliente/devoluciones')
  @Header('Cache-Control', 'no-store')
  async propias(@Req() req: SolicitudAuth) { try { return await this.service.listarCliente(actor(req)); } catch (error) { traducir(error); } }

  @Get('cliente/devoluciones/reservas-elegibles')
  @Header('Cache-Control', 'no-store')
  async reservasElegibles(@Req() req: SolicitudAuth) { try { return await this.service.listarReservasElegibles(actor(req)); } catch (error) { traducir(error); } }

  @Get('trabajador/devoluciones')
  @Header('Cache-Control', 'no-store')
  async asignadas(@Req() req: SolicitudAuth) { try { return await this.service.listarTrabajador(actor(req)); } catch (error) { traducir(error); } }

  @Get('administracion/devoluciones')
  @Header('Cache-Control', 'no-store')
  async administrar(@Req() req: SolicitudAuth) { try { return await this.service.listarAdministracion(actor(req)); } catch (error) { traducir(error); } }

  @Get('administracion/devoluciones/:devolucionId/evidencia/:tipo')
  async verEvidencia(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string,
    @Param('tipo') tipo: string, @Res() response: Response) {
    const tipoValido = tipo === 'cliente' || tipo === 'trabajador' ? tipo : null;
    if (!tipoValido) throw new BadRequestException('Tipo de evidencia no válido.');
    try {
      const archivo = await this.service.obtenerEvidencia(actor(req), id(caseId), tipoValido);
      if (!archivo) throw new NotFoundException('No hay evidencia adjunta para este caso.');
      response.setHeader('Content-Type', archivo.mime);
      response.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(archivo.nombre)}"`);
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Content-Security-Policy', 'sandbox');
      response.send(archivo.contenido);
    } catch (error) { traducir(error); }
  }

  @Post('administracion/devoluciones/:devolucionId/solicitar-version')
  async solicitarVersion(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string) {
    try { return await this.service.solicitarVersionTrabajador(actor(req), id(caseId)); } catch (error) { traducir(error); }
  }

  @Post('trabajador/devoluciones/:devolucionId/respuesta')
  @UseInterceptors(FileInterceptor('evidencia', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async responder(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string,
    @Body() body: { declaracion?: unknown }, @UploadedFile() file?: Archivo) {
    try { return await this.service.responderTrabajador(actor(req), id(caseId), body?.declaracion, evidencia(file)); }
    catch (error) { traducir(error); }
  }

  @Post('administracion/devoluciones/:devolucionId/sin-respuesta')
  async sinRespuesta(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string) {
    try { return await this.service.registrarSinRespuesta(actor(req), id(caseId)); } catch (error) { traducir(error); }
  }

  @Post('administracion/devoluciones/:devolucionId/resolucion')
  async resolver(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string,
    @Body() body: { causal?: unknown; regla?: unknown; importe?: unknown; motivo?: unknown; escalar?: unknown }) {
    try { return await this.service.resolver(actor(req), id(caseId), body?.causal, body?.regla, body?.importe, body?.motivo, body?.escalar); }
    catch (error) { traducir(error); }
  }

  @Post('administracion/devoluciones/:devolucionId/comprobante')
  @UseInterceptors(FileInterceptor('comprobante', { limits: { fileSize: 5 * 1024 * 1024 } }))
  async comprobante(@Req() req: SolicitudAuth, @Param('devolucionId') caseId: string, @UploadedFile() file?: Archivo) {
    try { return await this.service.registrarDevolucionEjecutada(actor(req), id(caseId), evidencia(file)); }
    catch (error) { traducir(error); }
  }
}
