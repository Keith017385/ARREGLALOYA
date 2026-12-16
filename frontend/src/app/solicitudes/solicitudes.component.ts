import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CatalogoService } from '../catalogo/catalogo.service';
import { Categoria } from '../catalogo/categoria';
import { etiquetaEstadoReserva } from '../reservas/estado-reserva';
import { TrabajadorCatalogo } from '../trabajadores/trabajadores-catalogo.service';

interface Servicio {
  categoriaId: string;
  descripcion: string;
}

interface ServicioPublicado {
  categoriaId: string;
  descripcion: string;
  numero: number;
}

interface ServicioRelacionado {
  id: string;
  descripcion: string;
  categoriaNombre: string;
  publicadoEn: string;
  estado: string;
    trabajador: TrabajadorCatalogo | null;
}

interface Solicitud {
  id: string;
  descripcion: string;
  ubicacion: string;
  estado: string;
  creadaEn: string;
  servicios: ServicioPublicado[];
  reservaOrigenId?: string | null;
}

interface Oferta {
  ofertaId: string;
  trabajador: string;
  estadoOferta: string;
  cotizacionId: string | null;
  precio: string | null;
  venceEn: string | null;
  decision: string | null;
  disponible: boolean;
  detalleTrabajo?: string | null;
  estadoReserva?: string | null;
  estadoVisita?: string | null;
  visitaProgramada?: string | null;
}

interface ReservaInicial {
  precio: string;
  anticipo: string;
  comision: string;
  reservaId: string | null;
  estado: string | null;
}

interface Trabajador {
  id: string;
  nombre: string;
  zona: string;
  opiniones: number;
  puntuacion: string | null;
  seleccionado: boolean;
}

interface EventoSolicitud {
  registradaEn: string;
  estado: string;
  campos: string[];
}

@Component({
  selector: 'app-solicitudes',
  templateUrl: './solicitudes.component.html',
  styleUrls: ['./solicitudes.component.css'],
  styles: [`
    .solicitud-estado { display: inline-block; padding: .3rem .6rem; border-left: 3px solid #0b6e7f;
      background: #f6efe3; color: #33261c; font-weight: 600; }
    .worker-rating-empty { color: var(--muted); }
    .solicitud-lista button, .solicitud-lista a.btn { min-height: 44px; margin: .2rem .35rem .2rem 0; }
    .solicitud-lista :focus-visible { outline: 3px solid var(--deep); outline-offset: 3px; }
    .solicitud-lista, .solicitud-lista article { overflow-wrap: anywhere; }
  `],
})
export class SolicitudesComponent implements OnInit {
  @Input() categoriaInicial = '';
  @Input() trabajadorInicialId = '';
  @Input() trabajadorInicialNombre = '';
  @Input() zonaInicial = '';
  @Input() reservaRevisionInicial = '';
  @Output() solicitudCreada = new EventEmitter<void>();
    @Output() verPerfilTrabajador = new EventEmitter<TrabajadorCatalogo>();
  @Output() cotizarConTrabajador = new EventEmitter<TrabajadorCatalogo>();
  categorias: Categoria[] = [];
  zonas: Array<{ id: string; nombre: string }> = [];
  solicitudes: Solicitud[] = [];
  cargandoSolicitudes = false;
  errorSolicitudes = '';
  solicitudEditada = '';
  datosEdicion = { descripcion: '', ubicacion: '' };
  guardandoEdicion = false;
  historialId = '';
  historial: EventoSolicitud[] = [];
  errorHistorial = '';
  relacionadosClave = '';
  relacionados: ServicioRelacionado[] = [];
  errorRelacionados = '';
  cargandoRelacionados = false;
  solicitudParaTrabajadores = '';
  trabajadores: Trabajador[] = [];
  cargandoTrabajadores = false;
  guardandoSeleccion = false;
  errorSeleccion = '';
  solicitudElegida = '';
  ofertas: Oferta[] = [];
  cargandoOfertas = false;
  decidiendo = false;
  errorOfertas = '';
  cotizacionReserva = '';
  reservaInicial: ReservaInicial | null = null;
  inicioReserva = '';
  guardandoReserva = false;
  cargandoReserva = false;
  readonly etiquetaEstadoReserva = etiquetaEstadoReserva;
  errorReserva = '';
  descripcion = '';
  ubicacion = '';
  zonaId = '';
  urgente = false;
  servicios: Servicio[] = [];
  enviando = false;
  error = '';
  confirmacion = '';
  evidenciasRevision: File[] = [];
  mostrarActividad = false;

  constructor(private readonly http: HttpClient, private readonly catalogo: CatalogoService) {}

  ngOnInit(): void {
    this.servicios = [{ categoriaId: this.categoriaInicial, descripcion: '' }];
    this.zonaId = this.zonaInicial;
    const avisoValido = !!this.avisoInicial
      && /^[1-9][0-9]{0,18}$/.test(this.avisoInicial)
      && new URLSearchParams(window.location.search).get('vista') === 'solicitud';
    if (avisoValido) this.mostrarActividad = true;
    this.catalogo.buscar('').subscribe(datos => this.categorias = datos, error => this.mostrarError(error));
    this.http.get<Array<{ id: string; nombre: string }>>('/api/solicitudes/zonas')
      .subscribe(
        datos => {
          this.zonas = datos;
          if (this.zonaId && !this.zonas.some(zona => zona.id === this.zonaId)) this.zonaId = '';
        },
        error => this.mostrarError(error)
      );
    if (avisoValido) this.cargar();
  }

  mostrarMisSolicitudes(): void {
    this.mostrarActividad = true;
    this.cargar();
  }

  ocultarMisSolicitudes(): void {
    this.mostrarActividad = false;
  }

  /**
   * Deja el formulario a la vista y listo para cotizar con un trabajador.
   * Copia lo que el cliente ya escribió en la solicitud que estaba consultando
   * —el problema, la dirección, la categoría y el detalle— porque la cotización
   * nace de ese mismo trabajo: volver a teclearlo sería pedirle dos veces lo
   * mismo. La zona se toma del trabajador, que es la que garantiza que él vaya
   * a ver la solicitud. No pisa nada que el cliente haya escrito ya.
   */
  prepararCotizacion(trabajador: TrabajadorCatalogo): void {
    this.mostrarActividad = false;
    // Si ya empezó a rellenar, lo suyo manda: no se le cambia nada por detrás.
    const empezado = !!this.descripcion || !!this.ubicacion
      || this.servicios.length !== 1 || !!this.servicios[0].descripcion;
    if (empezado) return;
    // La zona solo se hereda si existe en el catálogo que devolvió el servidor.
    if (this.zonas.some(zona => zona.id === trabajador.zonaId)) this.zonaId = trabajador.zonaId;
    const consultado = this.servicioConsultado();
    if (!consultado) return;
    this.descripcion = consultado.solicitud.descripcion;
    this.ubicacion = consultado.solicitud.ubicacion;
    this.servicios[0].categoriaId = consultado.servicio.categoriaId;
    this.servicios[0].descripcion = consultado.servicio.descripcion;
  }

  /** La solicitud y el servicio cuyo panel de relacionados está abierto. */
  private servicioConsultado(): { solicitud: Solicitud; servicio: ServicioPublicado } | null {
    for (const solicitud of this.solicitudes) {
      for (const servicio of solicitud.servicios) {
        if (this.relacionadosClave === solicitud.id + '-' + servicio.numero) return { solicitud, servicio };
      }
    }
    return null;
  }

  agregarServicio(): void {
    if (this.servicios.length < 2) this.servicios.push({ categoriaId: '', descripcion: '' });
  }

  publicar(): void {
    this.enviando = true;
    this.error = '';
    this.errorSeleccion = '';
    this.confirmacion = '';
    const { descripcion, ubicacion, zonaId, urgente, servicios } = this;
    const trabajadorId = this.trabajadorInicialId;
    const trabajadorNombre = this.trabajadorInicialNombre;
    const zonaPreseleccionada = this.zonaInicial;
    const publicar = this.reservaRevisionInicial
      ? this.publicarRevision(descripcion)
      : this.http.post<{ id: string }>('/api/solicitudes', { descripcion, ubicacion, zonaId, urgente, servicios });
    publicar.subscribe(
      ({ id }) => {
        this.enviando = false;
        this.solicitudCreada.emit();
        this.descripcion = '';
        this.ubicacion = '';
        this.evidenciasRevision = [];
        this.zonaId = zonaPreseleccionada;
        this.urgente = false;
        this.servicios = [{ categoriaId: this.categoriaInicial, descripcion: '' }];
        this.confirmacion = this.reservaRevisionInicial
          ? 'Solicitud de revisión #' + id + ' enviada al trabajador del servicio original. La reserva original sigue finalizada.'
          : 'Solicitud #' + id + ' publicada.';
        this.cargar();

        if (!trabajadorId || this.reservaRevisionInicial) return;
        this.guardandoSeleccion = true;
        this.http.post('/api/solicitudes/' + id + '/seleccion', { trabajadorId }).subscribe(
          () => {
            this.guardandoSeleccion = false;
            this.confirmacion = 'Solicitud #' + id + ' publicada y vinculada a ' + trabajadorNombre + '.';
          },
          error => {
            this.guardandoSeleccion = false;
            this.errorSeleccion = error.error && error.error.message
              || 'La solicitud se publicó, pero el trabajador ya no está disponible. Puedes buscar otro desde Mis solicitudes.';
          }
        );
      },
      error => {
        this.enviando = false;
        this.mostrarError(error);
      }
    );
  }

  agregarEvidencias(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivos = Array.from(input.files || []);
    if (archivos.length > 3 || archivos.some(file => !['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      this.error = 'Adjunta hasta 3 imágenes JPG o PNG, de máximo 5 MB cada una.';
      input.value = '';
      return;
    }
    this.error = '';
    this.evidenciasRevision = archivos;
  }

  private publicarRevision(descripcion: string) {
    const datos = new FormData();
    datos.append('descripcion', descripcion);
    this.evidenciasRevision.forEach(archivo => datos.append('evidencias', archivo, archivo.name));
    return this.http.post<{ id: string }>('/api/solicitudes/revision/' + this.reservaRevisionInicial, datos);
  }

  private consultaActual = 0;
  private avisoInicial = new URLSearchParams(window.location.search).get('aviso');

  consultarOfertas(solicitudId: string, aceptada = ''): void {
    const consulta = ++this.consultaActual;
    this.solicitudElegida = solicitudId;
    this.cotizacionReserva = '';
    this.reservaInicial = null;
    this.cargandoReserva = false;
    this.inicioReserva = '';
    this.ofertas = [];
    this.errorOfertas = '';
    this.cargandoOfertas = true;
    this.http.get<Oferta[]>('/api/solicitudes/' + solicitudId + '/ofertas').subscribe(
      datos => {
        if (consulta !== this.consultaActual || this.solicitudElegida !== solicitudId) return;
        this.ofertas = datos;
        if (aceptada && datos.some(o => o.cotizacionId === aceptada && o.decision === 'aceptada')) {
          this.consultarReserva(aceptada);
        }
        this.cargandoOfertas = false;
      },
      error => {
        if (consulta !== this.consultaActual || this.solicitudElegida !== solicitudId) return;
        this.errorOfertas = error.error && error.error.message || 'No se pudieron cargar las ofertas.';
        this.cargandoOfertas = false;
      },
    );
  }

  decidirOferta(solicitudId: string, cotizacionId: string, decision: 'aceptada' | 'rechazada'): void {
    if (this.decidiendo || this.solicitudElegida !== solicitudId ||
        !this.ofertas.some(o => o.cotizacionId === cotizacionId && o.disponible)) return;
    this.decidiendo = true;
    this.errorOfertas = '';
    const ruta = '/api/solicitudes/' + solicitudId + '/cotizaciones/' + cotizacionId + '/decision';
    this.http.post(ruta, { decision }).subscribe(
      () => {
        this.decidiendo = false;
        this.cargar();
        this.consultarOfertas(solicitudId, decision === 'aceptada' ? cotizacionId : '');
      },
      error => {
        this.decidiendo = false;
        if (error.status === 409) {
          this.ofertas = this.ofertas.map(o => o.cotizacionId === cotizacionId ? {...o, disponible:false} : o);
        }
        this.errorOfertas = error.error && error.error.message || 'No se pudo registrar la decisión.';
      },
    );
  }

  consultarReserva(cotizacionId: string): void {
    if (!cotizacionId || this.guardandoReserva || this.cargandoReserva) return;
    if (this.cotizacionReserva !== cotizacionId) this.inicioReserva = '';
    this.cotizacionReserva = cotizacionId;
    this.reservaInicial = null;
    this.errorReserva = '';
    this.cargandoReserva = true;
    this.http.get<ReservaInicial>('/api/solicitudes/cotizaciones/' + cotizacionId + '/reserva').subscribe(
      resumen => {
        if (this.cotizacionReserva !== cotizacionId) return;
        this.reservaInicial = resumen;
        const oferta = this.ofertas.find(item => item.cotizacionId === cotizacionId);
        if (oferta?.visitaProgramada && this.solicitudes.find(s => s.id === this.solicitudElegida)?.reservaOrigenId) {
          const fecha = new Date(oferta.visitaProgramada);
          const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60000);
          this.inicioReserva = local.toISOString().slice(0, 16);
        }
        this.cargandoReserva = false;
      },
      (error: HttpErrorResponse) => {
        if (this.cotizacionReserva !== cotizacionId) return;
        this.cargandoReserva = false;
        this.errorReserva = error.status === 401
          ? 'Vuelve a iniciar sesión para consultar la reserva.'
          : 'No pudimos cargar la reserva. Pulsa «Ver reserva y anticipo» para intentarlo de nuevo.';
      },
    );
  }

  crearReserva(formulario: string): void {
    if (this.guardandoReserva || this.cargandoReserva ||
        !this.cotizacionReserva || !this.reservaInicial || this.reservaInicial.reservaId) return;
    const inicio = new Date(formulario);
    if (!Number.isFinite(inicio.getTime()) || inicio.getTime() <= Date.now()) {
      this.errorReserva = 'Elige una fecha y hora futuras para la visita.';
      return;
    }
    this.guardandoReserva = true;
    this.errorReserva = '';
    const id = this.cotizacionReserva;
    this.http.post<ReservaInicial>('/api/solicitudes/cotizaciones/' + id + '/reserva', { inicio: inicio.toISOString() }).subscribe(
      resumen => {
        this.guardandoReserva = false;
        if (this.cotizacionReserva === id) this.reservaInicial = resumen;
      },
      (error: HttpErrorResponse) => {
        this.guardandoReserva = false;
        if (this.cotizacionReserva !== id) return;
        if (error.status === 400 || error.status === 422) {
          const detalle = error.error && error.error.message;
          this.errorReserva = typeof detalle === 'string' ? detalle : 'Revisa la fecha y hora de la visita.';
        } else {
          // No permitir otro POST con un resumen que podría estar desactualizado.
          this.reservaInicial = null;
          this.errorReserva = error.status === 401
            ? 'Vuelve a iniciar sesión y consulta la reserva antes de continuar.'
            : 'No pudimos confirmar el registro. Pulsa «Ver reserva y anticipo» para comprobar su estado antes de intentarlo otra vez.';
        }
      },
    );
  }

  consultarTrabajadores(id: string): void {
    this.solicitudParaTrabajadores = id;
    this.trabajadores = [];
    this.errorSeleccion = '';
    this.cargandoTrabajadores = true;
    this.http.get<Trabajador[]>('/api/solicitudes/' + id + '/trabajadores').subscribe(
      trabajadores => {
        if (this.solicitudParaTrabajadores !== id) return;
        this.trabajadores = trabajadores;
        this.cargandoTrabajadores = false;
      },
      error => {
        if (this.solicitudParaTrabajadores !== id) return;
        this.errorSeleccion = error.error && error.error.message || 'No se pudo buscar trabajadores.';
        this.cargandoTrabajadores = false;
      },
    );
  }

  seleccionarTrabajador(id: string, trabajadorId: string): void {
    this.guardandoSeleccion = true;
    this.errorSeleccion = '';
    this.http.post('/api/solicitudes/' + id + '/seleccion', { trabajadorId }).subscribe(
      () => { this.guardandoSeleccion = false; this.consultarTrabajadores(id); },
      error => {
        this.guardandoSeleccion = false;
        this.errorSeleccion = error.error && error.error.message || 'No se pudo guardar la selección.';
      },
    );
  }

  editarSolicitud(solicitud: Solicitud): void {
    this.solicitudEditada = solicitud.id;
    this.datosEdicion = { descripcion: solicitud.descripcion, ubicacion: solicitud.ubicacion };
    this.errorHistorial = '';
  }

  guardarSolicitud(id: string): void {
    this.guardandoEdicion = true;
    this.errorHistorial = '';
    this.http.put('/api/solicitudes/' + id, this.datosEdicion).subscribe(
      () => {
        this.guardandoEdicion = false;
        this.solicitudEditada = '';
        this.cargar();
        this.consultarHistorial(id);
      },
      error => {
        this.guardandoEdicion = false;
        this.errorHistorial = error.error && error.error.message || 'No se pudo actualizar la solicitud.';
      },
    );
  }

  consultarHistorial(id: string): void {
    this.historialId = id;
    this.historial = [];
    this.errorHistorial = '';
    this.http.get<EventoSolicitud[]>('/api/solicitudes/' + id + '/historial').subscribe(
      eventos => { if (this.historialId === id) this.historial = eventos; },
      error => { if (this.historialId === id) this.errorHistorial = error.error && error.error.message || 'No se pudo consultar el historial.'; },
    );
  }

  consultarRelacionados(solicitudId: string, numero: number): void {
    const clave = solicitudId + '-' + numero;
    // El mismo botón cierra el panel si ya estaba abierto.
    if (this.relacionadosClave === clave) {
      this.relacionadosClave = '';
      this.relacionados = [];
      this.errorRelacionados = '';
      return;
    }
    this.relacionadosClave = clave;
    this.relacionados = [];
    this.errorRelacionados = '';
    this.cargandoRelacionados = true;
    const url = '/api/solicitudes/' + solicitudId + '/servicios/' + numero + '/relacionados';
    this.http.get<ServicioRelacionado[]>(url).subscribe(
      servicios => {
        // Si abrió otro panel mientras llegaba la respuesta, esta ya no vale.
        if (this.relacionadosClave !== clave) return;
        this.cargandoRelacionados = false;
        this.relacionados = servicios;
      },
      error => {
        if (this.relacionadosClave !== clave) return;
        this.cargandoRelacionados = false;
        this.errorRelacionados = error.error && error.error.message || 'No se pudieron consultar los servicios relacionados.';
      },
    );
  }
  
  panelAbierto(solicitudId: string, numero: number): boolean {
    return this.relacionadosClave === solicitudId + '-' + numero;
  }
  cargar(): void {
    if (!this.mostrarActividad || this.cargandoSolicitudes) return;
    this.cargandoSolicitudes = true;
    this.errorSolicitudes = '';
    this.http.get<Solicitud[]>('/api/solicitudes').subscribe(
      datos => {
        this.solicitudes = datos;
        this.cargandoSolicitudes = false;
        const id = this.avisoInicial;
        this.avisoInicial = null;
        if (id && datos.some(item => String(item.id) === id) &&
            new URLSearchParams(window.location.search).get('vista') === 'solicitud') this.consultarOfertas(id);
      },
      (error: HttpErrorResponse) => {
        this.cargandoSolicitudes = false;
        this.errorSolicitudes = this.mensajeDeError(error, 'consultar tus solicitudes',
          'No pudimos actualizar tus solicitudes. Puedes volver a consultar.');
      },
    );
  }

  etiquetaSolicitud(estado: string): string {
    if (estado === 'publicada') return 'Solicitud publicada';
    if (estado === 'cerrada') return 'Solicitud cerrada';
    if (estado === 'cancelada') return 'Solicitud cancelada';
    return String(estado || 'Estado no disponible').replace(/_/g, ' ');
  }

  private mostrarError(error: HttpErrorResponse): void {
    this.error = this.mensajeDeError(error, 'guardar la solicitud',
      (error.error && error.error.message) || 'No se pudo completar la operación.');
  }

  /**
   * Traduce un fallo HTTP a una frase que diga qué hacer a continuación.
   * `accion` nombra lo que se intentaba, para el caso del 5xx, y `respaldo`
   * es el texto cuando el propio servidor explica el motivo.
   */
  private mensajeDeError(error: HttpErrorResponse, accion: string, respaldo: string): string {
    if (error.status === 0) {
      return 'No hay conexión con el backend. Comprueba que siga iniciado e inténtalo de nuevo.';
    }
    if (error.status === 404) {
      return 'El backend no tiene la ruta actualizada. Reconstrúyelo y vuelve a iniciarlo.';
    }
    if (error.status >= 500) {
      return 'El servidor no pudo ' + accion + '. Comprueba que la migración 23 esté aplicada'
        + ' en la base que usa el backend y vuelve a iniciarlo.';
    }
    return respaldo;
  }
}
