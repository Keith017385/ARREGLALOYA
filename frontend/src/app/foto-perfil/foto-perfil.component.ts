import { Component, Input, OnInit } from '@angular/core';
import { EstadoFotoPerfil, FotoPerfilService } from './foto-perfil.service';

/**
 * Foto de perfil de la persona que tiene la sesión abierta.
 *
 * Es opcional para cliente y trabajador. A administración y
 * superadministración la plataforma se la exige, así que a ellos no les
 * ofrece quitarla: solo reemplazarla.
 */
@Component({
  selector: 'app-foto-perfil',
  templateUrl: './foto-perfil.component.html',
})
export class FotoPerfilComponent implements OnInit {
  @Input() usuarioId = '';
  @Input() nombre = '';
  estado: EstadoFotoPerfil | null = null;
  archivo: File | null = null;
  cargando = false;
  trabajando = false;
  error = '';
  mensaje = '';
  /** Cambia tras cada subida para que el navegador no muestre la anterior. */
  version = Date.now();

  constructor(private readonly fotos: FotoPerfilService) {}

  ngOnInit() { this.cargar(); }

  get url(): string {
    return '/api/perfil/' + this.usuarioId + '/foto?v=' + this.version;
  }

  get iniciales(): string {
    return (this.nombre || '')
      .split(/\s+/)
      .filter(parte => parte.length)
      .slice(0, 2)
      .map(parte => parte[0].toUpperCase())
      .join('');
  }

  get falta(): boolean {
    return Boolean(this.estado && this.estado.obligatoria && !this.estado.tieneFoto);
  }

  cargar() {
    this.cargando = true; this.error = '';
    this.fotos.estado().subscribe(
      estado => { this.estado = estado; this.cargando = false; },
      e => { this.error = this.textoError(e, 'No pudimos consultar tu foto.'); this.cargando = false; },
    );
  }

  elegir(evento: Event) {
    const entrada = evento.target as HTMLInputElement;
    this.archivo = entrada.files && entrada.files.length ? entrada.files[0] : null;
    this.mensaje = '';
  }

  subir() {
    if (!this.archivo) { return; }
    this.aplicar(this.fotos.subir(this.archivo), 'Tu foto quedó guardada.', 'No pudimos guardar la foto.');
  }

  quitar() {
    if (!window.confirm('¿Quitar tu foto de perfil?')) { return; }
    this.aplicar(this.fotos.quitar(), 'Quitamos tu foto.', 'No pudimos quitar la foto.');
  }

  private aplicar(llamada: any, exito: string, porDefecto: string) {
    this.trabajando = true; this.error = ''; this.mensaje = '';
    llamada.subscribe(
      (estado: EstadoFotoPerfil) => {
        this.estado = estado;
        this.archivo = null;
        this.version = Date.now();
        this.mensaje = exito;
        this.trabajando = false;
      },
      (e: any) => { this.error = this.textoError(e, porDefecto); this.trabajando = false; },
    );
  }

  private textoError(e: any, porDefecto: string): string {
    const detalle = e && e.error && e.error.message;
    // El framework contesta "Cannot GET /api/…" cuando la ruta no existe:
    // eso nombra lo de adentro y no le dice nada a quien lo lee.
    if (typeof detalle === 'string' && detalle && !/^Cannot [A-Z]+ /.test(detalle)) { return detalle; }
    if (Array.isArray(detalle) && detalle.length) { return String(detalle[0]); }
    return porDefecto;
  }
}
