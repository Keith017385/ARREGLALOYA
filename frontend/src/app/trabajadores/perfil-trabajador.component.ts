import { Component, Input, OnInit } from '@angular/core';
import { DatosPerfil } from './perfil-trabajador';
import { PerfilTrabajadorService } from './perfil-trabajador.service';

@Component({ selector: 'app-perfil-trabajador', templateUrl: './perfil-trabajador.component.html', styleUrls: ['./perfil-trabajador.component.css'] })
export class PerfilTrabajadorComponent implements OnInit {
  @Input() usuarioId = '';
  datos: DatosPerfil = { nombre: '', telefono: null, correoContacto: null, direccion: null, zonaId: '' };
  perfil: { verificacionEstado: string | null; motivoRevision: string | null; habilitado: boolean } = {
    verificacionEstado: null, motivoRevision: null, habilitado: false
  };
  zonas: Array<{ id: string; nombre: string }> = [];
  zonaActual = '';
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';

  constructor(private readonly perfiles: PerfilTrabajadorService) {}

  ngOnInit() { this.cargar(); }

  cargar() {
    this.cargando = true;
    this.error = '';
    this.perfiles.obtenerPerfil(this.usuarioId).subscribe(
      perfil => {
        this.datos = {
          nombre: perfil.nombre || '',
          telefono: perfil.telefono || '',
          correoContacto: perfil.correoContacto || '',
          direccion: perfil.direccion || '',
          zonaId: perfil.zonaId || '',
        };
        this.zonaActual = perfil.zona || '';
        this.perfil = {
          verificacionEstado: perfil.verificacionEstado,
          motivoRevision: perfil.motivoRevision,
          habilitado: perfil.habilitado
        };
        this.cargando = false;
      },
      () => { this.error = 'No pudimos cargar tu perfil. Vuelve a intentar.'; this.cargando = false; }
    );
    this.perfiles.listarZonas().subscribe(
      zonas => { this.zonas = zonas; },
      () => { this.zonas = []; }
    );
  }

  guardar() {
    if (!this.perfilCompleto()) {
      this.error = 'Completa nombre, teléfono, correo de contacto, dirección y zona para enviar el perfil a revisión.';
      return;
    }
    this.guardando = true;
    this.error = '';
    this.mensaje = '';
    this.perfiles.guardarPerfil(this.usuarioId, this.datos).subscribe(
      perfil => {
        this.perfil = {
          verificacionEstado: perfil.verificacionEstado,
          motivoRevision: perfil.motivoRevision,
          habilitado: perfil.habilitado
        };
        this.mensaje = 'Los cambios se enviaron a Administración para su revisión.';
        this.guardando = false;
      },
      e => { this.error = this.textoError(e, 'No pudimos guardar el perfil.'); this.guardando = false; }
    );
  }

  perfilCompleto(): boolean {
    const nombre = (this.datos.nombre || '').trim();
    const telefono = (this.datos.telefono || '').trim();
    const correo = (this.datos.correoContacto || '').trim();
    const direccion = (this.datos.direccion || '').trim();
    return nombre.length > 0 && nombre.length <= 100
      && /^[0-9+\-\s()]{6,20}$/.test(telefono)
      && correo.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)
      && direccion.length >= 5 && direccion.length <= 200
      && /^[1-9][0-9]{0,18}$/.test(this.datos.zonaId || '');
  }

  private textoError(e: any, porDefecto: string): string {
    const mensaje = e && e.error && e.error.message;
    return typeof mensaje === 'string' ? mensaje : porDefecto;
  }
}
