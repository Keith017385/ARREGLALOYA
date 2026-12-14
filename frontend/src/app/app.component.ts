import { AfterViewChecked, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { forkJoin, Observable, of, Subscription } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { Categoria } from './catalogo/categoria';
import { CatalogoService } from './catalogo/catalogo.service';

interface TrabajadorCatalogo {
  id: string;
  nombre: string;
  zonaId: string;
  zona: string;
  opiniones: number;
  puntuacion: string | null;
  trabajosCompletados: number;
}
interface TrabajadorConocido extends TrabajadorCatalogo {
  reservasCompartidas: number;
  ultimoServicio: string | null;
  categoriaId: string | null;
  categoriaNombre: string | null;
  disponible: boolean;
}
interface PerfilCuenta {
  usuarioId: string;
  estado: string;
  roles: string[];
  nombre: string;
  telefono: string | null;
  correoContacto: string | null;
  direccion: string | null;
  zonaId: string | null;
  zonaNombre: string | null;
}

interface ZonaRegistro { id: string; nombre: string; }
interface SeccionPanel { vista: string; titulo: string; detalle: string; navTitulo?: string; sinPendientes?: boolean; }
interface CredencialesCuenta {
  nombre: string;
  identificadorAcceso: string;
  contrasena: string;
  rol: 'cliente' | 'trabajador';
  zonaId: string;
  telefono: string;
  correoContacto: string;
  direccion: string;
}

@Component({ selector: 'app-root', templateUrl: './app.component.html' })
export class AppComponent implements OnInit, OnDestroy, AfterViewChecked {
  vista = 'inicio'; q = ''; categorias: Categoria[] = [];
  catalogoCompleto: Categoria[] = [];
  private consulta?: Subscription;
  private consultaTrabajadores?: Subscription;
  cargando = false; error = ''; filtros = false; categoriaActiva = '';
  seleccion = 'Plomería'; modal = ''; menuAbierto = false;
  sugerenciasAbiertas = false; sugerenciaActiva = -1;
  private categoriaIdActiva = '';
  trabajador: TrabajadorCatalogo = { id: '', nombre: '', zonaId: '', zona: '', opiniones: 0, puntuacion: null, trabajosCompletados: 0 };
  trabajadorElegido: TrabajadorCatalogo | null = null;
  trabajadores: TrabajadorCatalogo[] = [];
  trabajadoresCargando = false;
  errorTrabajadores = '';
  trabajadoresConocidos: TrabajadorConocido[] = [];
  private consultaConocidos?: Subscription;
  trabajadoresConocidosCargando = false;
  errorTrabajadoresConocidos = '';
  private solicitudPendienteAcceso = false;
  // Vistas de casos de uso: cada API valida permisos en el servidor.
  tipoOperacion = '';
  reservaIdOperacion = '';
  reservaRevisionInicial = '';
  reservaIdConsulta = '';
  calificacionIdParaOpinion = '';
  rolFinalizacion: 'cliente' | 'trabajador' = 'cliente';
  propuestaIdConsulta = '';

  cuenta: PerfilCuenta | null = null;
  private destinoInicialEspecifico = false;
  datosPerfil = { nombre: '', telefono: '', correoContacto: '', direccion: '', zonaId: '' };
  credenciales: CredencialesCuenta = {
    nombre: '', identificadorAcceso: '', contrasena: '', rol: 'cliente', zonaId: '', telefono: '', correoContacto: '', direccion: '',
  };
  errorCuenta = '';
  guardandoCuenta = false;
  mensajeCuenta = '';
  zonasRegistro: ZonaRegistro[] = [];
  errorZonasRegistro = '';
  cargandoZonasRegistro = false;

  moduloAdministrativo = 'documentacion-trabajador';
  adminPendientes: { [vista: string]: number | null } = {};
  resumenAdminCargando = false;
  private consultaResumenAdmin?: Subscription;
  readonly seccionesPorPanel: { [panel: string]: SeccionPanel[] } = {
    'panel-administracion': [
      { vista: 'documentacion-trabajador', titulo: 'Documentación de trabajadores', navTitulo: 'Trabajadores', detalle: 'Revisa los documentos y registra el resultado.' },
      { vista: 'moderacion-opiniones', titulo: 'Moderación de opiniones', navTitulo: 'Opiniones', detalle: 'Revisa reportes y resuelve calificaciones.' },
      { vista: 'quejas-clientes', titulo: 'Quejas y consultas de clientes', navTitulo: 'Quejas', detalle: 'Responde y da seguimiento a los problemas reportados por clientes.' },
      { vista: 'gestion-reclamos', titulo: 'Reclamos formales', navTitulo: 'Reclamos', detalle: 'Analiza los antecedentes y resuelve casos.' },
      { vista: 'revision-pagos', titulo: 'Discrepancias de pago', navTitulo: 'Pagos', detalle: 'Revisa declaraciones de pago en disputa.' },
      { vista: 'verificar-anticipos', titulo: 'Verificar anticipos', navTitulo: 'Anticipos', detalle: 'Verifica transferencias y confirma las reservas.' },
      { vista: 'gestion-devoluciones', titulo: 'Cancelaciones y devoluciones', navTitulo: 'Devoluciones', detalle: 'Revisa versiones, vencimientos, decisiones y comprobantes.' },
      { vista: 'incidentes', titulo: 'Incidentes y sanciones', navTitulo: 'Incidentes', detalle: 'Registra incidentes confirmados y aplica medidas.' },
      { vista: 'apelaciones-administracion', titulo: 'Apelaciones de sanciones', navTitulo: 'Apelaciones', detalle: 'Revisa evidencias y registra decisiones fundamentadas.' },
      { vista: 'aprobacion-desembolsos', titulo: 'Aprobación de desembolsos', navTitulo: 'Desembolsos', detalle: 'Consulta respaldos y registra una decisión.' },
    ],
    'panel-superadministracion': [
      { vista: 'gestion-devoluciones-super', titulo: 'Devoluciones escaladas', navTitulo: 'Devoluciones', detalle: 'Revisa el mismo expediente e historial que Administración escaló.' },
      { vista: 'revisiones-asistencia', titulo: 'Revisión de casos escalados', navTitulo: 'Revisiones', detalle: 'Resuelve revisiones excepcionales de asistencia.' },
      { vista: 'candidatos-asistencia', titulo: 'Casos para escalar', navTitulo: 'Escalamientos', detalle: 'Supervisa casos que requieren intervención global.' },
      { vista: 'cuenta-transferencia', titulo: 'Cuenta de transferencia', navTitulo: 'Cuenta', detalle: 'Edita los datos y el QR con que los clientes pagan el anticipo.', sinPendientes: true },
    ],
  };
  readonly seccionesTrabajador: SeccionPanel[] = [
    { vista: 'solicitudes-trabajador', titulo: 'Solicitudes y ofertas', navTitulo: 'Solicitudes', detalle: 'Encuentra trabajos y envía tus propuestas.' },
    { vista: 'mis-servicios', titulo: 'Mis servicios', navTitulo: 'Mis servicios', detalle: 'Administra por separado las categorías de trabajo que ofreces.' },
    { vista: 'documentos-trabajador', titulo: 'Mis documentos', navTitulo: 'Documentos', detalle: 'Presenta y consulta el estado de tus documentos.' },
    { vista: 'apelaciones-trabajador', titulo: 'Apelar una sanción', navTitulo: 'Apelaciones', detalle: 'Presenta evidencias y consulta el estado de tu apelación.' },
    { vista: 'cuenta-trabajador', titulo: 'Mi cuenta de trabajador', navTitulo: 'Mi cuenta', detalle: 'Consulta el estado y administra tu cuenta.' },
      { vista: 'responder-devoluciones', titulo: 'Devoluciones', navTitulo: 'Devoluciones', detalle: 'Responde los casos que Administración te solicite.' },
  ];

  @ViewChild('fastenerVideo') private fastenerVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('fastenerCanvas') private fastenerCanvas?: ElementRef<HTMLCanvasElement>;
  private chromaVideo: HTMLVideoElement | null = null;
  private chromaCanvas: HTMLCanvasElement | null = null;
  private chromaContext: CanvasRenderingContext2D | null = null;
  private chromaFrame = 0;
  private lastChromaTime = -1;

  constructor(private readonly catalogo: CatalogoService, private readonly http: HttpClient, private readonly zone: NgZone) {}

  cargarCuenta(abrirAreaInicial = false): void {
    this.http.get<PerfilCuenta>('/api/usuarios/perfil').subscribe(
      perfil => {
        this.cuenta = perfil;
        // Un enlace directo puede llegar antes de que se recupere la sesión.
        const panel = this.panelParaModulo(this.vista);
        if (panel && this.acceso(panel)) {
          this.navegar(this.vista);
        } else if (abrirAreaInicial && !this.destinoInicialEspecifico) {
          this.navegar(perfil.estado === 'activo' ? this.panelPrincipal : 'mi-cuenta');
        }
      },
      () => { this.cuenta = null; }
    );
  }

  abrirPerfil(): void {
    if (!this.cuenta) return;
    const { nombre, telefono, correoContacto, direccion, zonaId } = this.cuenta;
    this.datosPerfil = { nombre, telefono: telefono || '', correoContacto: correoContacto || '', direccion: direccion || '', zonaId: zonaId || '' };
    this.errorCuenta = '';
    this.modal = 'editar-perfil';
    if (this.tieneRol('cliente') && !this.tieneRol('trabajador') && !this.zonasRegistro.length && !this.cargandoZonasRegistro) {
      this.cargandoZonasRegistro = true;
      this.errorZonasRegistro = '';
      this.http.get<ZonaRegistro[]>('/api/usuarios/zonas').subscribe(
        zonas => {
          this.zonasRegistro = zonas || [];
          this.cargandoZonasRegistro = false;
          if (!this.zonasRegistro.length) this.errorZonasRegistro = 'No hay zonas disponibles.';
        },
        () => {
          this.cargandoZonasRegistro = false;
          this.errorZonasRegistro = 'No pudimos cargar las zonas. Intenta de nuevo.';
        }
      );
    }
  }

  guardarPerfil(): void {
    this.errorCuenta = '';
    this.guardandoCuenta = true;
    this.http.put<PerfilCuenta>('/api/usuarios/perfil', this.datosPerfil).subscribe(
      perfil => {
        this.guardandoCuenta = false;
        this.cuenta = perfil;
        this.modal = '';
      },
      error => {
        this.guardandoCuenta = false;
        this.errorCuenta = (error.error && error.error.message) || 'No se pudo guardar el perfil.';
      }
    );
  }

  tieneRol(rol: string): boolean {
    return !!this.cuenta && this.cuenta.roles.includes(rol);
  }

  claveVisible = false;

  private limpiarClave(): void {
    this.claveVisible = false;
    this.credenciales.contrasena = '';
  }

  enviarCuenta(): void {
    if (this.guardandoCuenta) return;
    const registro = this.modal === 'registro';
    this.errorCuenta = '';
    this.mensajeCuenta = '';
    if (registro && this.credenciales.rol === 'trabajador' && !this.credenciales.zonaId) {
      this.errorCuenta = 'Selecciona tu zona de atención.';
      return;
    }
    this.guardandoCuenta = true;
    const datos = registro ? this.credenciales : {
      identificadorAcceso: this.credenciales.identificadorAcceso,
      contrasena: this.credenciales.contrasena,
    };
    this.http.post('/api/usuarios/' + (registro ? 'registro' : 'sesion'), datos).subscribe(
      () => {
        this.guardandoCuenta = false;
        this.limpiarClave();
        if (registro) {
          this.modal = 'sesion';
          this.mensajeCuenta = 'Cuenta creada. Ahora inicia sesión con tu correo y contraseña.';
          return;
        }
        this.modal = '';
        const continuarSolicitud = this.solicitudPendienteAcceso;
        this.solicitudPendienteAcceso = false;
        this.cargarCuenta(!continuarSolicitud);
        if (continuarSolicitud) { this.navegar('solicitud'); }
      },
      error => {
        this.guardandoCuenta = false;
        this.errorCuenta = (error.error && error.error.message) || 'No se pudo completar la operación.';
      }
    );
  }

  abrirSesion(): void {
    this.limpiarClave();
    this.modal = 'sesion';
    this.errorCuenta = '';
    this.mensajeCuenta = '';
    this.menuAbierto = false;
  }

  abrirRegistro(): void {
    this.limpiarClave();
    this.modal = 'registro';
    this.errorCuenta = '';
    this.mensajeCuenta = '';
    this.credenciales.nombre = '';
    this.credenciales.rol = 'cliente';
    this.credenciales.zonaId = '';
    this.credenciales.telefono = '';
    this.credenciales.correoContacto = '';
    this.credenciales.direccion = '';
    this.menuAbierto = false;
    this.errorZonasRegistro = '';
  }

  alternarAcceso(): void {
    if (this.modal === 'sesion') { this.abrirRegistro(); }
    else { this.abrirSesion(); }
  }

  cerrarModal(): void {
    this.limpiarClave();
    this.modal = '';
    this.errorCuenta = '';
    this.mensajeCuenta = '';
  }

  cambiarRolRegistro(rol: string): void {
    this.credenciales.rol = rol === 'trabajador' ? 'trabajador' : 'cliente';
    this.credenciales.zonaId = '';
    this.credenciales.telefono = '';
    this.credenciales.correoContacto = '';
    this.credenciales.direccion = '';
    this.errorZonasRegistro = '';
    if (this.credenciales.rol !== 'trabajador') { return; }
    this.cargandoZonasRegistro = true;
    this.http.get<ZonaRegistro[]>('/api/usuarios/zonas').subscribe(
      zonas => {
        this.zonasRegistro = zonas || [];
        this.cargandoZonasRegistro = false;
        if (!this.zonasRegistro.length) { this.errorZonasRegistro = 'No hay zonas disponibles para el registro.'; }
      },
      () => {
        this.zonasRegistro = [];
        this.cargandoZonasRegistro = false;
        this.errorZonasRegistro = 'No pudimos cargar las zonas. Intenta de nuevo.';
      }
    );
  }

  cerrarSesion(): void {
    this.http.post('/api/usuarios/sesion/cerrar', {}).subscribe(
      () => {
        this.limpiarHistorial();
        this.cuenta = null;
        this.destinoInicialEspecifico = false;
        this.navegar('inicio');
      },
      () => { this.errorCuenta = 'No se pudo cerrar la sesión.'; }
    );
  }

  private tieneDestinoInicial(parametros: URLSearchParams): boolean {
    const clavesReserva = ['reserva', 'calificarReserva', 'reclamoReserva', 'asistenciaReserva',
      'cancelarReserva', 'cancelarServicio', 'modificarReserva', 'finalizarReserva', 'revisionReserva'];
    if (clavesReserva.some(clave => {
      const id = parametros.get(clave);
      return !!id && /^[1-9][0-9]{0,18}$/.test(id);
    })) { return true; }

    const opinion = parametros.get('opinionCalificacion');
    if (opinion && /^[1-9][0-9]{0,18}$/.test(opinion)) { return true; }
    if (['avisosCancelacion', 'revisionPagos', 'incidentes', 'revisionesAsistencia', 'candidatosAsistencia']
      .some(clave => parametros.get(clave) === '1')) { return true; }

    const pantallas = ['solicitud', 'perfil-trabajador', 'mis-servicios', 'solicitudes-trabajador', 'cuenta-trabajador', 'desembolso-trabajador',
      'moderacion-opiniones', 'documentacion-trabajador', 'gestion-reclamos', 'aprobacion-desembolsos', 'mis-anticipos', 'verificar-anticipos', 'centro-ayuda', 'quejas-clientes'];
    const pantalla = parametros.get('vista');
    return !!pantalla && pantallas.includes(pantalla);
  }

  ngOnInit(): void {
    const parametros = new URLSearchParams(window.location.search);
    this.destinoInicialEspecifico = this.tieneDestinoInicial(parametros);
    const reservaRevision = parametros.get('revisionReserva');
    this.reservaRevisionInicial = reservaRevision && /^[1-9][0-9]{0,18}$/.test(reservaRevision) ? reservaRevision : '';
    if (this.reservaRevisionInicial) this.navegar('solicitud');
    this.cargarCuenta(true);
    const casosReserva: Array<[string, string]> = [
      ['reserva', 'pago'],
      ['calificarReserva', 'calificacion'],
      ['reclamoReserva', 'reclamo'],
      ['asistenciaReserva', 'asistencia'],
      ['cancelarReserva', 'cancelacion'],
      ['cancelarServicio', 'cancelacion-trabajador'],
      ['modificarReserva', 'modificacion'],
      ['finalizarReserva', 'finalizacion'],
    ];
    for (const [clave, operacion] of casosReserva) {
      const id = parametros.get(clave);
      if (id && /^[1-9][0-9]{0,18}$/.test(id)) {
        this.reservaIdOperacion = id;
        this.reservaIdConsulta = id;
        this.tipoOperacion = operacion;
        if (operacion === 'finalizacion') {
          this.rolFinalizacion = parametros.get('rol') === 'trabajador' ? 'trabajador' : 'cliente';
        }
        this.navegar('solicitud');
        break;
      }
    }
    const calificacion = parametros.get('opinionCalificacion');
    if (calificacion && /^[1-9][0-9]{0,18}$/.test(calificacion)) {
      this.calificacionIdParaOpinion = calificacion;
      this.navegar('opinion-servicio');
    } else if (parametros.get('avisosCancelacion') === '1') {
      this.navegar('avisos-cancelacion');
    } else if (parametros.get('revisionPagos') === '1') {
      this.navegar('revision-pagos');
    } else if (parametros.get('incidentes') === '1') {
      this.navegar('incidentes');
    } else if (parametros.get('revisionesAsistencia') === '1') {
      this.navegar('revisiones-asistencia');
    } else if (parametros.get('candidatosAsistencia') === '1') {
      this.navegar('candidatos-asistencia');
    }
    const pantallas = ['solicitud', 'perfil-trabajador', 'mis-servicios', 'solicitudes-trabajador', 'cuenta-trabajador', 'desembolso-trabajador',
      'moderacion-opiniones', 'documentacion-trabajador', 'gestion-reclamos', 'aprobacion-desembolsos', 'mis-anticipos', 'verificar-anticipos', 'centro-ayuda', 'quejas-clientes'];
    const pantalla = parametros.get('vista');
    if (pantalla && pantallas.includes(pantalla)) {
      const id = parametros.get('aviso');
      if (id && /^[1-9][0-9]{0,18}$/.test(id)) this.focoAviso = 'aviso-' + pantalla + '-' + id;
      this.navegar(pantalla);
    }
    this.cargar();
  }
  abrirOperacion(operacion: string): void {
    if (!/^[1-9][0-9]{0,18}$/.test(this.reservaIdConsulta)) {
      this.error = 'Introduce un ID de reserva numérico válido.';
      return;
    }
    this.error = '';
    this.reservaIdOperacion = this.reservaIdConsulta;
    this.tipoOperacion = operacion;
  }

  /**
   * Una operación es del trabajador cuando la abrió desde su panel. Al volver
   * se le devuelve allí, no a las solicitudes del cliente.
   */
  get operacionTrabajador(): boolean {
    return this.tipoOperacion === 'cancelacion-trabajador'
      || (this.tipoOperacion === 'finalizacion' && this.rolFinalizacion === 'trabajador')
      || (['modificacion', 'pago'].includes(this.tipoOperacion) && this.tieneRol('trabajador') && !this.tieneRol('cliente'));
  }

  /** Parámetro de la URL que abrió cada operación, para retirarlo al volver. */
  private static readonly CLAVE_DE_OPERACION: { [operacion: string]: string } = {
    pago: 'reserva',
    modificacion: 'modificarReserva',
    cancelacion: 'cancelarReserva',
    'cancelacion-trabajador': 'cancelarServicio',
    finalizacion: 'finalizarReserva',
  };

  volverDeOperacion(): void {
    const operacion = this.tipoOperacion;
    const eraTrabajador = this.operacionTrabajador;
    const eraFinalizacionTrabajador = operacion === 'finalizacion' && this.rolFinalizacion === 'trabajador';
    const clave = AppComponent.CLAVE_DE_OPERACION[operacion];
    this.tipoOperacion = '';
    // La finalización solo limpia la URL cuando la abrió el trabajador: el
    // cliente sigue con su parámetro para poder recargar la misma pantalla.
    if (clave && (operacion !== 'finalizacion' || eraFinalizacionTrabajador)) {
      const url = new URL(window.location.href);
      url.searchParams.delete(clave);
      if (eraFinalizacionTrabajador) url.searchParams.delete('rol');
      window.history.replaceState(null, '', url.toString());
    }
    if (eraTrabajador) this.navegar('solicitudes-trabajador');
  }

  private focoAviso = '';

  ngAfterViewChecked(): void {
    const destino = this.focoAviso && document.getElementById(this.focoAviso);
    if (destino) {
      this.focoAviso = '';
      requestAnimationFrame(() => {
        destino.focus({ preventScroll: true });
        destino.scrollIntoView({ block: 'center' });
      });
    }
    const video = this.fastenerVideo?.nativeElement;
    const canvas = this.fastenerCanvas?.nativeElement;
    if (this.vista !== 'inicio' || !video || !canvas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.stopFastenerChroma();
      return;
    }
    if (this.chromaVideo === video && this.chromaCanvas === canvas) return;

    this.stopFastenerChroma();
    this.chromaVideo = video;
    this.chromaCanvas = canvas;
    canvas.width = 480;
    const stageWidth = canvas.clientWidth || 480;
    const stageHeight = canvas.clientHeight || stageWidth;
    canvas.height = Math.max(360, Math.round(480 * stageHeight / stageWidth));
    this.chromaContext = canvas.getContext('2d');
    if (!this.chromaContext) return;
    video.muted = true;
    video.load();
    video.play().catch(() => undefined);
    this.zone.runOutsideAngular(() => this.drawFastenerFrame());
  }

  private drawFastenerFrame(): void {
    const video = this.chromaVideo;
    const canvas = this.chromaCanvas;
    const context = this.chromaContext;
    if (!video || !canvas || !context || !video.isConnected || !canvas.isConnected) {
      this.stopFastenerChroma();
      return;
    }

    if (video.currentTime >= 8) { video.currentTime = 0; this.lastChromaTime = -1; }
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.currentTime !== this.lastChromaTime) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      const sourceWidth = video.videoWidth || 1920;
      const sourceHeight = video.videoHeight || 1080;
      const targetRatio = canvas.width / canvas.height;
      const sourceRatio = sourceWidth / sourceHeight;
      let sourceX = 0, sourceY = 0, cropWidth = sourceWidth, cropHeight = sourceHeight;
      if (sourceRatio > targetRatio) {
        cropWidth = sourceHeight * targetRatio;
        sourceX = (sourceWidth - cropWidth) / 2;
      } else {
        cropHeight = sourceWidth / targetRatio;
        sourceY = (sourceHeight - cropHeight) / 2;
      }
      context.drawImage(video, sourceX, sourceY, cropWidth, cropHeight, 0, 0, canvas.width, canvas.height);
      const frame = context.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = frame.data;
      for (let i = 0; i < pixels.length; i += 4) {
        const red = pixels[i];
        const green = pixels[i + 1];
        const blue = pixels[i + 2];
        const dominance = green - Math.max(red, blue);
        const t = Math.max(0, Math.min(1, (dominance - 2) / 12));
        const greenMask = t * t * (3 - 2 * t);
        pixels[i + 3] = Math.round(pixels[i + 3] * (1 - greenMask));
        if (greenMask > 0) pixels[i + 1] = Math.min(green, Math.round(Math.max(red, blue) + 18 * (1 - greenMask)));
      }
      context.putImageData(frame, 0, 0);
      this.lastChromaTime = video.currentTime;
    }
    this.chromaFrame = requestAnimationFrame(() => this.drawFastenerFrame());
  }

  private stopFastenerChroma(): void {
    if (this.chromaFrame) cancelAnimationFrame(this.chromaFrame);
    this.chromaFrame = 0;
    if (this.chromaVideo) this.chromaVideo.pause();
    this.chromaVideo = null;
    this.chromaCanvas = null;
    this.chromaContext = null;
    this.lastChromaTime = -1;
  }

  ngOnDestroy() {
    this.consultaConocidos?.unsubscribe();
    this.consultaResumenAdmin?.unsubscribe();
    this.stopFastenerChroma();
    if (this.consulta) { this.consulta.unsubscribe(); }
    if (this.consultaTrabajadores) { this.consultaTrabajadores.unsubscribe(); }
  }
  cargar() {
    if (this.consulta) { this.consulta.unsubscribe(); }
    const busqueda = this.q.trim();
    this.consultaAplicada = busqueda;
    this.cargando = true; this.error = '';
    this.consulta = this.catalogo.buscar(busqueda).subscribe(
      datos => {
        this.categorias = datos;
        if (!busqueda) { this.catalogoCompleto = datos; }
        this.cargando = false;
      },
      () => { this.categorias = []; this.error = 'No pudimos cargar los servicios. Comprueba la conexión y vuelve a intentar.'; this.cargando = false; }
    );
  }
  abrirMiPerfil(): void {
    this.navegar(this.tieneRol('trabajador') ? 'perfil-trabajador' : 'mi-cuenta');
  }
  navegar(vista: string) {
    const desdeMenu = this.menuAbierto;
    const panelModulo = this.panelParaModulo(vista);
    if (panelModulo && this.acceso(panelModulo)) {
      this.moduloAdministrativo = vista;
      this.vista = panelModulo;
    } else {
      this.vista = vista;
    }
    this.menuAbierto = false;
    window.scrollTo(0, 0);
    if (desdeMenu) {
      window.requestAnimationFrame(() => document.getElementById('contenido-principal')?.focus());
    }
    if (vista === 'panel-administracion' || vista === 'panel-superadministracion') {
      const secciones = this.seccionesPorPanel[vista] || [];
      if (!secciones.some(seccion => seccion.vista === this.moduloAdministrativo)) {
        this.moduloAdministrativo = secciones.length ? secciones[0].vista : '';
      }
    }
    if (this.areaAdministrativa) { this.cargarResumenAdministrativo(this.areaAdministrativa); }
    if (vista === 'inicio' && (this.q || this.consultaAplicada)) { this.filtrar(''); }
  }

  regresarAPagos(): void {
    this.tipoOperacion = '';
    this.navegar('mis-anticipos');
    window.history.replaceState({}, '', window.location.pathname + '?vista=mis-anticipos');
  }

  private obtenerCantidadPendiente(ruta: string, params?: { [param: string]: string }, filtrar?: (fila: any) => boolean): Observable<number | null> {
    return this.http.get<any>(ruta, { params }).pipe(
      map(respuesta => {
        const lista = Array.isArray(respuesta) ? respuesta : null;
        if (!lista) { throw new Error('Respuesta inválida'); }
        return filtrar ? lista.filter(filtrar).length : lista.length;
      }),
      catchError(() => of(null)),
    );
  }

  etiquetaPendientes(vista: string): string {
    if (this.resumenAdminCargando && this.adminPendientes[vista] === undefined) { return '…'; }
    const cantidad = this.adminPendientes[vista];
    if (cantidad === null || cantidad === undefined) { return '—'; }
    const limitado = ['revision-pagos', 'revisiones-asistencia', 'candidatos-asistencia'].includes(vista) && cantidad === 50;
    return limitado ? '50+' : String(cantidad);
  }

  private cargarResumenAdministrativo(area: string): void {
    this.consultaResumenAdmin?.unsubscribe();
    const vistas = this.seccionesPorPanel[area] || [];
    if (!vistas.length) { return; }
    const superadmin = area === 'panel-superadministracion';
    this.resumenAdminCargando = true;
    this.adminPendientes = {};
    const conteos = superadmin ? [
      this.obtenerCantidadPendiente('/api/administracion/devoluciones', undefined, d => d.estado === 'escalada'),
      this.obtenerCantidadPendiente('/api/superadministracion/revisiones-asistencia'),
      this.obtenerCantidadPendiente('/api/superadministracion/candidatos-escalamiento/asistencia'),
    ] : [
      forkJoin([
        this.obtenerCantidadPendiente('/api/administracion/documentacion-trabajadores', { estado: 'pendiente' }),
        this.obtenerCantidadPendiente('/api/administracion/perfiles-trabajador-pendientes'),
      ]).pipe(map(conteos => conteos[0] === null || conteos[1] === null ? null : Number(conteos[0]) + Number(conteos[1]))),
      this.obtenerCantidadPendiente('/api/administracion/quejas-clientes', undefined, q => q.estado !== 'cerrada'),
      this.obtenerCantidadPendiente('/api/administracion/reclamos', { estado: 'todos' }, r => r.estado !== 'resuelto'),
      this.http.get<{ total: number }>('/api/administracion/discrepancias-pago/pendientes').pipe(
        map(resumen => resumen.total), catchError(() => of(null)),
      ),
      this.obtenerCantidadPendiente('/api/administracion/anticipos-pendientes'),
      this.http.get<{ total: number }>('/api/administracion/incidentes/pendientes').pipe(map(r => r.total), catchError(() => of(null))),
      this.obtenerCantidadPendiente('/api/administracion/apelaciones-sanciones'),
      this.obtenerCantidadPendiente('/api/administracion/desembolsos'),
      this.obtenerCantidadPendiente('/api/administracion/devoluciones', undefined, d => ['solicitada','esperando_trabajador','respuesta_recibida','sin_respuesta','en_revision'].includes(d.estado)),
    ];
    const claves = superadmin
      ? ['gestion-devoluciones-super', 'revisiones-asistencia', 'candidatos-asistencia']
      : ['documentacion-trabajador', 'quejas-clientes', 'gestion-reclamos', 'revision-pagos', 'verificar-anticipos', 'incidentes', 'apelaciones-administracion', 'aprobacion-desembolsos', 'gestion-devoluciones'];
    this.consultaResumenAdmin = forkJoin(conteos).subscribe(
      resultados => {
        resultados.forEach((cantidad, indice) => { this.adminPendientes[claves[indice]] = cantidad; });
        this.resumenAdminCargando = false;
      },
      () => { claves.forEach(clave => { this.adminPendientes[clave] = null; }); this.resumenAdminCargando = false; },
    );
  }
  cerrarMenu(evento: KeyboardEvent): void {
    if (!this.menuAbierto) { return; }
    this.menuAbierto = false;
    evento.preventDefault();
    document.getElementById('boton-menu-principal')?.focus();
  }
  consultaAplicada = '';

  buscar() {
    this.q = this.q.trim().replace(/\s+/g, ' ');
    this.categoriaActiva = '';
    this.filtros = false;
    this.navegar('servicios');
    this.cargar();
  }
  filtrar(categoria: string) { this.filtros = false; this.categoriaActiva = categoria; this.q = categoria; this.cargar(); }
  alEscribir(texto: string): void {
    this.q = texto;
    this.sugerenciaActiva = -1;
    this.sugerenciasAbiertas = true;
  }
  get sugerencias(): Categoria[] {
    const texto = this.sinTildes(this.q.trim());
    if (!texto) { return this.catalogoCompleto; }
    return this.catalogoCompleto.filter(opcion => this.sinTildes(opcion.nombre).indexOf(texto) >= 0);
  }
  get sugerenciasVisibles(): boolean {
    return this.sugerenciasAbiertas && this.sugerencias.length > 0;
  }
  moverSugerencia(paso: number, evento: Event): void {
    const total = this.sugerencias.length;
    if (!total) { return; }
    evento.preventDefault();
    this.sugerenciasAbiertas = true;
    const siguiente = this.sugerenciaActiva + paso;
    this.sugerenciaActiva = siguiente < 0 ? total - 1 : siguiente >= total ? 0 : siguiente;
  }
  confirmarSugerencia(evento: Event): void {
    const opcion = this.sugerenciasVisibles ? this.sugerencias[this.sugerenciaActiva] : null;
    if (!opcion) { return; }
    evento.preventDefault();
    this.elegirSugerencia(opcion.nombre);
  }
  elegirSugerencia(nombre: string): void {
    this.q = nombre;
    this.sugerenciasAbiertas = false;
    this.sugerenciaActiva = -1;
    this.buscar();
  }
  private sinTildes(texto: string): string {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }
  elegir(categoria: Categoria) {
    this.seleccion = categoria.nombre;
    this.categoriaIdActiva = categoria.id;
    this.trabajadorElegido = null;
    this.navegar('trabajadores');
    this.cargarTrabajadores(categoria.id);
  }

  cargarTrabajadores(categoriaId = this.categoriaSeleccionada): void {
    if (!/^[1-9][0-9]{0,18}$/.test(categoriaId)) {
      this.trabajadores = [];
      this.errorTrabajadores = 'Selecciona un servicio para buscar trabajadores.';
      this.trabajadoresCargando = false;
      return;
    }
    if (this.consultaTrabajadores) { this.consultaTrabajadores.unsubscribe(); }
    this.trabajadoresCargando = true;
    this.errorTrabajadores = '';
    this.consultaTrabajadores = this.http.get<TrabajadorCatalogo[]>(
      '/api/catalogo/trabajadores?categoriaId=' + encodeURIComponent(categoriaId)
    ).subscribe(
      datos => {
        this.trabajadores = Array.isArray(datos) ? datos : [];
        this.trabajadoresCargando = false;
      },
      error => {
        this.trabajadores = [];
        this.errorTrabajadores = error.error && error.error.message
          || 'No pudimos cargar a los trabajadores. Intenta nuevamente.';
        this.trabajadoresCargando = false;
      }
    );
  }

  private limpiarHistorial(): void {
    this.consultaConocidos?.unsubscribe();
    this.trabajadoresConocidos = [];
    this.trabajadoresConocidosCargando = false;
    this.errorTrabajadoresConocidos = '';
  }

  cargarTrabajadoresConocidos(): void {
    this.limpiarHistorial();
    this.trabajadoresConocidosCargando = true;
    this.consultaConocidos = this.http.get<TrabajadorConocido[]>('/api/catalogo/mis-trabajadores').subscribe(
      datos => {
        this.trabajadoresConocidos = Array.isArray(datos) ? datos : [];
        this.trabajadoresConocidosCargando = false;
      },
      error => {
        this.trabajadoresConocidos = [];
        this.errorTrabajadoresConocidos = error.error && error.error.message
          || 'No pudimos cargar tus trabajadores anteriores. Intenta nuevamente.';
        this.trabajadoresConocidosCargando = false;
      }
    );
  }

  solicitarConocido(trabajador: TrabajadorConocido): void {
    if (!trabajador.disponible) return;
    this.categoriaIdActiva = trabajador.categoriaId || '';
    this.seleccion = trabajador.categoriaNombre || '';
    this.trabajadorElegido = trabajador;
    this.solicitar(trabajador);
  }

  iniciales(nombre: string): string {
    return nombre.trim().split(/\s+/).slice(0, 2).map(parte => parte.charAt(0).toUpperCase()).join('');
  }

  perfil(trabajador: TrabajadorCatalogo) {
    this.trabajador = trabajador;
    this.modal = 'perfil';
  }

  solicitar(trabajador?: TrabajadorCatalogo) {
    if (trabajador) { this.trabajadorElegido = trabajador; }
    if (!this.cuenta) {
      this.solicitudPendienteAcceso = !!this.trabajadorElegido;
      this.modal = 'sesion-requerida';
      return;
    }
    this.modal = '';
    this.tipoOperacion = '';
    this.navegar('solicitud');
  }

  limpiarTrabajadorElegido(): void {
    this.trabajadorElegido = null;
  }

  acceso(vista: string): boolean {
    if (!this.cuenta || this.cuenta.estado !== 'activo') { return false; }
    if (vista === 'mis-anticipos') { return this.tieneRol('cliente'); }
    if (vista === 'mis-devoluciones') { return this.tieneRol('cliente'); }
    if (vista === 'centro-ayuda') { return this.tieneRol('cliente'); }
    if (vista === 'trabajadores-conocidos') { return this.tieneRol('cliente'); }
    if (vista === 'panel-trabajador' || ['perfil-trabajador', 'mis-servicios', 'documentos-trabajador', 'solicitudes-trabajador', 'cuenta-trabajador', 'desembolso-trabajador', 'apelaciones-trabajador', 'responder-devoluciones'].includes(vista)) {
      return this.tieneRol('trabajador');
    }
    if (vista === 'panel-administracion' || ['moderacion-opiniones', 'documentacion-trabajador', 'quejas-clientes', 'gestion-reclamos', 'revision-pagos', 'incidentes', 'aprobacion-desembolsos', 'apelaciones-administracion', 'verificar-anticipos', 'gestion-devoluciones'].includes(vista)) {
      return this.tieneRol('administrador');
    }
    if (vista === 'panel-superadministracion' || ['revisiones-asistencia', 'candidatos-asistencia', 'gestion-devoluciones-super', 'cuenta-transferencia'].includes(vista)) {
      return this.tieneRol('superadministrador');
    }
    return false;
  }

  get areaAdministrativa(): string | null {
    if (this.vista === 'panel-administracion' && this.acceso(this.vista)) { return this.vista; }
    if (this.vista === 'panel-superadministracion' && this.acceso(this.vista)) { return this.vista; }
    return null;
  }

  get seccionesRol(): SeccionPanel[] {
    return this.acceso('panel-trabajador') ? this.seccionesTrabajador : [];
  }

  get panelPrincipal(): string {
    if (this.acceso('panel-superadministracion')) { return 'panel-superadministracion'; }
    if (this.acceso('panel-administracion')) { return 'panel-administracion'; }
    if (this.acceso('panel-trabajador')) { return 'panel-trabajador'; }
    return this.tieneRol('cliente') ? 'solicitud' : 'inicio';
  }

  private panelParaModulo(vista: string): string | null {
    for (const panel of Object.keys(this.seccionesPorPanel)) {
      if (this.seccionesPorPanel[panel].some(seccion => seccion.vista === vista)) { return panel; }
    }
    return null;
  }

  get categoriaSeleccionada(): string {
    if (this.categoriaIdActiva) { return this.categoriaIdActiva; }
    const categoria = this.catalogoCompleto.find(item => item.nombre === this.seleccion);
    return categoria ? categoria.id : '';
  }
  icono(nombre: string) {
    const texto = nombre.toLowerCase();
    if (texto.includes('plom')) { return 'plomeria'; }
    if (texto.includes('electri')) { return 'electricidad'; }
    if (texto.includes('alba')) { return 'albanileria'; }
    if (texto.includes('carpin')) { return 'carpinteria'; }
    return 'herramienta';
  }
}
