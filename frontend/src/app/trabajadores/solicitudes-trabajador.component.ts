import { Component, Input, OnChanges } from '@angular/core';
import { OfertaTrabajador, SolicitudDisponible } from './solicitudes-trabajador';
import { SolicitudesTrabajadorService } from './solicitudes-trabajador.service';
import { PerfilTrabajadorService } from './perfil-trabajador.service';

@Component({
  selector: 'app-solicitudes-trabajador',
  templateUrl: './solicitudes-trabajador.component.html',
  styleUrls: ['./solicitudes-trabajador.component.css']
})
export class SolicitudesTrabajadorComponent implements OnChanges {
  @Input() usuarioId = '';

  solicitudes: SolicitudDisponible[] = [];
  solicitudesCargadas = false;
  ofertas: OfertaTrabajador[] = [];
  ofertasCargadas = false;
  usuarioIdValido = false;
  cargandoOfertas = false;
  falloCargaOfertas = false;
  ofertaEditada = '';
  reprogramando = false;
  fecha = '';
  manoObra = '';
  materiales = '0';
  transporte = '0';
  detalleTrabajo = '';
  enviando = false;
  aviso = '';
  errorOferta = '';
  cargando = false;
  error = '';
  perfilAprobado = false;
  perfilRechazado = false;

  constructor(private solicitudesService: SolicitudesTrabajadorService, private perfiles: PerfilTrabajadorService) {}

  ngOnChanges(): void {
    this.usuarioIdValido = /^[1-9][0-9]{0,18}$/.test(this.usuarioId);
    if (!this.usuarioIdValido) {
      this.solicitudes = [];
      this.solicitudesCargadas = false;
      this.ofertas = [];
      this.ofertasCargadas = false;
      this.cargando = false;
      this.cargandoOfertas = false;
      this.falloCargaOfertas = false;
      return;
    }
    this.cargarSolicitudes();
    this.cargarOfertas();
    this.perfiles.obtenerPerfil(this.usuarioId).subscribe(perfil => {
      this.perfilAprobado = perfil.habilitado;
      this.perfilRechazado = perfil.verificacionEstado === 'rechazado';
    }, () => { this.perfilAprobado = false; });
  }

  cargarSolicitudes(): void {
    if (!this.usuarioIdValido) return;
    this.cargando = true;
    this.error = '';
    this.solicitudesCargadas = false;
    this.solicitudes = [];

    this.solicitudesService.listar(this.usuarioId).subscribe({
      next: (datos) => {
        this.solicitudes = datos;
        this.solicitudesCargadas = true;
        this.cargando = false;
      },
      error: (err) => {
        console.error('Error al cargar solicitudes:', err);
        this.error = 'No pudimos cargar las solicitudes. Intenta nuevamente.';
        this.cargando = false;
      }
    });
  }

  presentar(solicitud: string): void {
    this.enviar('solicitudes/' + solicitud + '/oferta', {}, 'Oferta presentada.');
  }

  puedeCotizar(oferta: OfertaTrabajador): boolean {
    return !oferta.cotizacionId && (oferta.estadoVisita === 'realizada'
      || (!!oferta.revisionReservaId && oferta.estadoVisita === 'programada'));
  }

  visitaVencida(oferta: OfertaTrabajador): boolean {
    return !!oferta.revisionReservaId && !oferta.cotizacionId && oferta.estadoVisita === 'programada'
      && !!oferta.visitaProgramada && Date.parse(oferta.visitaProgramada) <= Date.now();
  }

  abrirOferta(id: string, reprogramar = false): void {
    this.reprogramando = reprogramar;
    this.ofertaEditada = id;
    this.fecha = '';
    this.manoObra = '';
    this.materiales = '0';
    this.transporte = '0';
    this.detalleTrabajo = '';
  }

  programar(oferta: string): void {
    const fecha = this.fechaValida();
    if (fecha) this.enviar('ofertas/' + oferta + '/visita', { fecha }, 'Visita programada.');
  }

  realizar(oferta: string): void {
    this.enviar('ofertas/' + oferta + '/visita/realizar', {}, 'Visita realizada registrada.');
  }

  cotizar(oferta: string): void {
    const venceEn = this.fechaValida();
    if (!venceEn) return;
    const manoObra = this.manoObra.replace(',', '.');
    const materiales = this.materiales.replace(',', '.');
    const transporte = this.transporte.replace(',', '.');
    this.enviar('ofertas/' + oferta + '/cotizacion', { detalleTrabajo: this.detalleTrabajo, manoObra, materiales, transporte, venceEn }, 'Cotización enviada.');
  }

  private fechaValida(): string | null {
    const fecha = new Date(this.fecha);
    if (Number.isFinite(fecha.getTime())) return fecha.toISOString();
    this.errorOferta = 'Selecciona una fecha y hora válidas.';
    return null;
  }

  cargarOfertas(): void {
    if (!this.usuarioIdValido) return;
    this.cargandoOfertas = true;
    this.falloCargaOfertas = false;
    this.errorOferta = '';
    this.ofertasCargadas = false;
    this.ofertas = [];
    this.solicitudesService.ofertas(this.usuarioId).subscribe(
      ofertas => {
        this.ofertas = Array.isArray(ofertas) ? ofertas : [];
        this.ofertasCargadas = true;
        this.cargandoOfertas = false;
      },
      error => {
        this.cargandoOfertas = false;
        this.falloCargaOfertas = true;
        this.errorOferta = error.error && error.error.message || 'No se pudieron cargar las ofertas.';
      },
    );
  }

  private enviar(operacion: string, datos: object, aviso: string): void {
    if (!this.usuarioIdValido || this.enviando) return;
    this.enviando = true;
    this.aviso = '';
    this.errorOferta = '';
    this.solicitudesService.enviar(this.usuarioId, operacion, datos).subscribe(
      () => {
        this.enviando = false;
        this.aviso = aviso;
        this.ofertaEditada = '';
        this.cargarSolicitudes();
        this.cargarOfertas();
      },
      error => {
        this.enviando = false;
        this.errorOferta = error.error && error.error.message || 'No se pudo completar la operación.';
      },
    );
  }

  get trabajosReservados(): OfertaTrabajador[] {
    const estadosVisibles = ['pendiente_anticipo', 'reservada', 'en_ejecucion'];
    return this.ofertas.filter(oferta => !!oferta.reservaId && estadosVisibles.indexOf(oferta.estadoReserva || '') >= 0);
  }

  get ofertasEnSeguimiento(): OfertaTrabajador[] {
    const reservasActivas = this.trabajosReservados.map(trabajo => trabajo.reservaId);
    return this.ofertas.filter(oferta => !oferta.reservaId || reservasActivas.indexOf(oferta.reservaId) < 0);
  }

  etiquetaEstadoReserva(estado: string | null): string {
    return ({ pendiente_anticipo: 'Anticipo pendiente', reservada: 'Reservado', en_ejecucion: 'En curso' } as any)[estado || ''] || 'Estado pendiente';
  }
  evidenciaUrl(solicitudId: string, evidenciaId: string): string {
    return '/api/trabajadores/' + encodeURIComponent(this.usuarioId) + '/solicitudes/' + encodeURIComponent(solicitudId) + '/evidencias/' + encodeURIComponent(evidenciaId);
  }
  trackBySolicitud(index: number, solicitud: SolicitudDisponible): string {
    return solicitud.solicitudId;
  }
}
