import { BadRequestException, Body, Controller, Get, Param, Post, Put, Req, UnauthorizedException, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CambiosSolicitud, NuevaSolicitud } from '../CORE/solicitudes';
import {
  ArchivoAdjunto, EVIDENCIAS_MAXIMAS, EvidenciaRevision, prepararEvidencias, TAMANO_MAXIMO_EVIDENCIA,
} from '../CORE/evidencia-revision';
import { ReservaInicialService } from '../SERVICE/reserva-inicial.service';
import { SeleccionTrabajadorService } from '../SERVICE/seleccion-trabajador.service';
import { CotizacionesService } from '../SERVICE/cotizaciones.service';
import { SolicitudesService } from '../SERVICE/solicitudes.service';
import { ServiciosRelacionadosService } from '../SERVICE/servicios-relacionados.service';

interface SolicitudAutenticada {
  user?: { usuarioId: string };
}

@Controller('solicitudes')
export class SolicitudesController {
  constructor(private readonly servicio: SolicitudesService, private readonly cotizaciones: CotizacionesService, private readonly reservas: ReservaInicialService, private readonly seleccion: SeleccionTrabajadorService, private readonly relacionados: ServiciosRelacionadosService) {}

  private cliente(req: SolicitudAutenticada): string {
    if (!req.user) throw new UnauthorizedException('Inicia sesión para continuar.');
    return req.user.usuarioId;
  }

  @Get()
  listar(@Req() req: SolicitudAutenticada) {
    return this.servicio.listar(this.cliente(req));
  }

  @Get('zonas')
  zonas(@Req() req: SolicitudAutenticada) {
    return this.servicio.opciones(this.cliente(req));
  }

  @Get(':solicitudId/historial')
  historial(@Req() req: SolicitudAutenticada, @Param('solicitudId') solicitudId: string) {
    return this.servicio.historial(this.cliente(req), solicitudId);
  }

 @Get(':solicitudId/servicios/:numero/relacionados')
  relacionadosDeServicio(
    @Req() req: SolicitudAutenticada,
    @Param('solicitudId') solicitudId: string,
    @Param('numero') numero: string,
  ) {
    return this.relacionados.consultar(this.cliente(req), solicitudId, numero);
  }

  @Put(':solicitudId')
  modificar(@Req() req: SolicitudAutenticada, @Param('solicitudId') solicitudId: string, @Body() cuerpo?: Partial<CambiosSolicitud>) {
    return this.servicio.modificar(this.cliente(req), solicitudId, cuerpo);
  }

  @Get(':solicitudId/trabajadores')
  trabajadores(@Req() req: SolicitudAutenticada, @Param('solicitudId') solicitudId: string) {
    return this.seleccion.buscar(this.cliente(req), solicitudId);
  }

  @Post(':solicitudId/seleccion')
  seleccionar(@Req() req: SolicitudAutenticada, @Param('solicitudId') solicitudId: string, @Body('trabajadorId') trabajadorId: unknown) {
    return this.seleccion.seleccionar(this.cliente(req), solicitudId, trabajadorId);
  }

  @Get(':solicitudId/ofertas')
  ofertas(@Req() req: SolicitudAutenticada, @Param('solicitudId') solicitudId: string) {
    return this.cotizaciones.listar(this.cliente(req), solicitudId);
  }

  @Post(':solicitudId/cotizaciones/:cotizacionId/decision')
  decidir(
    @Req() req: SolicitudAutenticada,
    @Param('solicitudId') solicitudId: string,
    @Param('cotizacionId') cotizacionId: string,
    @Body('decision') decision: unknown,
  ) {
    return this.cotizaciones.decidir(this.cliente(req), solicitudId, cotizacionId, decision);
  }

  @Get('cotizaciones/:cotizacionId/reserva')
  consultarReserva(@Req() req: SolicitudAutenticada, @Param('cotizacionId') cotizacionId: string) {
    return this.reservas.consultar(this.cliente(req), cotizacionId);
  }

  @Post('cotizaciones/:cotizacionId/reserva')
  crearReserva(@Req() req: SolicitudAutenticada, @Param('cotizacionId') cotizacionId: string, @Body('inicio') inicio: unknown) {
    return this.reservas.crear(this.cliente(req), cotizacionId, inicio);
  }

  @Post()
  publicar(@Req() req: SolicitudAutenticada, @Body() datos: Partial<NuevaSolicitud> | undefined) {
    return this.servicio.publicar(this.cliente(req), datos);
  }

  @Post('revision/:reservaId')
  @UseInterceptors(FilesInterceptor('evidencias', EVIDENCIAS_MAXIMAS, {
    limits: { files: EVIDENCIAS_MAXIMAS, fileSize: TAMANO_MAXIMO_EVIDENCIA },
  }))
  publicarRevision(@Req() req: SolicitudAutenticada, @Param('reservaId') reservaId: string,
    @Body() datos?: { descripcion?: unknown }, @UploadedFiles() archivos: ArchivoAdjunto[] = []) {
    let evidencias: EvidenciaRevision[];
    try {
      evidencias = prepararEvidencias(archivos);
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Las imágenes adjuntas no son válidas.');
    }
    return this.servicio.publicarRevision(this.cliente(req), reservaId, datos, evidencias);
  }
}
