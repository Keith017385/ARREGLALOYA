import { Component, Input, OnInit } from '@angular/core';
import { CatalogoService } from '../catalogo/catalogo.service';
import { Categoria } from '../catalogo/categoria';
import { PerfilTrabajadorService } from './perfil-trabajador.service';
import { ServicioTrabajador } from './perfil-trabajador';

@Component({
  selector: 'app-servicios-trabajador',
  templateUrl: './servicios-trabajador.component.html',
  styleUrls: ['./servicios-trabajador.component.css']
})
export class ServiciosTrabajadorComponent implements OnInit {
  @Input() usuarioId = '';
  servicios: ServicioTrabajador[] = [];
  categorias: Categoria[] = [];
  categoriaElegida = '';
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';

  constructor(
    private readonly perfiles: PerfilTrabajadorService,
    private readonly catalogoApi: CatalogoService
  ) {}

  ngOnInit() { this.cargar(); }

  get disponibles(): Categoria[] {
    return this.categorias.filter(categoria => !this.servicios.some(servicio => servicio.id === categoria.id));
  }

  cargar() {
    this.cargando = true;
    this.error = '';
    this.catalogoApi.buscar('').subscribe(
      categorias => { this.categorias = categorias; },
      () => { this.categorias = []; this.error = 'No pudimos cargar los servicios disponibles.'; }
    );
    this.recargarServicios();
  }

  recargarServicios() {
    this.perfiles.listarServicios(this.usuarioId).subscribe(
      servicios => { this.servicios = servicios; this.cargando = false; },
      () => { this.error = 'No pudimos cargar tus servicios.'; this.cargando = false; }
    );
  }

  agregarServicio() {
    if (!this.categoriaElegida || this.guardando) return;
    this.guardando = true;
    this.error = '';
    this.mensaje = '';
    this.perfiles.agregarServicio(this.usuarioId, this.categoriaElegida).subscribe(
      () => {
        this.categoriaElegida = '';
        this.mensaje = 'Servicio agregado.';
        this.guardando = false;
        this.recargarServicios();
      },
      e => { this.error = this.textoError(e, 'No pudimos agregar el servicio.'); this.guardando = false; }
    );
  }

  quitarServicio(servicio: ServicioTrabajador) {
    if (this.guardando) return;
    this.guardando = true;
    this.error = '';
    this.mensaje = '';
    this.perfiles.quitarServicio(this.usuarioId, servicio.id).subscribe(
      () => {
        this.mensaje = 'Servicio retirado.';
        this.guardando = false;
        this.recargarServicios();
      },
      e => { this.error = this.textoError(e, 'No pudimos quitar el servicio.'); this.guardando = false; }
    );
  }

  private textoError(e: any, porDefecto: string): string {
    const mensaje = e && e.error && e.error.message;
    return typeof mensaje === 'string' ? mensaje : porDefecto;
  }
}