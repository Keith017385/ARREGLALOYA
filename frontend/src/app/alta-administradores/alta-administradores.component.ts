import { Component, OnInit } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { AltaAdministradoresService } from './alta-administradores.service';
import { Administrador } from './administrador';

/**
 * Alta de administradores, dentro de Superadministracion.
 *
 * El registro publico solo crea clientes y trabajadores, asi que esta pantalla
 * es la unica forma de que exista un administrador sin tocar la base a mano.
 */
@Component({
  selector: 'app-alta-administradores',
  templateUrl: './alta-administradores.component.html',
})
export class AltaAdministradoresComponent implements OnInit {
  administradores: Administrador[] = [];
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';

  nombre = '';
  identificadorAcceso = '';
  contrasena = '';
  telefono = '';
  correoContacto = '';

  constructor(private readonly servicio: AltaAdministradoresService) {}

  ngOnInit(): void {
    this.cargar();
  }

  cargar(): void {
    this.cargando = true;
    this.error = '';
    this.servicio.listar().subscribe(
      lista => {
        this.administradores = lista;
        this.cargando = false;
      },
      (fallo: HttpErrorResponse) => {
        this.error = this.leerError(fallo, 'No se pudo cargar la lista de administradores.');
        this.cargando = false;
      },
    );
  }

  crear(): void {
    this.guardando = true;
    this.error = '';
    this.mensaje = '';

    this.servicio.crear({
      nombre: this.nombre,
      identificadorAcceso: this.identificadorAcceso,
      contrasena: this.contrasena,
      telefono: this.telefono || undefined,
      correoContacto: this.correoContacto || undefined,
    }).subscribe(
      creado => {
        this.administradores = [creado].concat(this.administradores);
        this.mensaje = 'Administrador creado: ' + creado.nombre
          + '. Entrega la contraseña en persona o por un medio seguro.';
        this.limpiar();
        this.guardando = false;
      },
      (fallo: HttpErrorResponse) => {
        this.error = this.leerError(fallo, 'No se pudo crear el administrador.');
        this.guardando = false;
      },
    );
  }

  private limpiar(): void {
    this.nombre = '';
    this.identificadorAcceso = '';
    this.contrasena = '';
    this.telefono = '';
    this.correoContacto = '';
  }

  /** El backend ya manda mensajes en claro; se usan tal cual cuando vienen. */
  private leerError(fallo: HttpErrorResponse, porDefecto: string): string {
    const mensaje = fallo && fallo.error && fallo.error.message;
    if (typeof mensaje === 'string' && mensaje) return mensaje;
    if (Array.isArray(mensaje) && mensaje.length) return String(mensaje[0]);
    if (fallo && fallo.status === 401) return 'Tu sesión expiró. Vuelve a iniciar sesión.';
    if (fallo && fallo.status === 403) return 'Se requiere un superadministrador activo.';
    return porDefecto;
  }
}
