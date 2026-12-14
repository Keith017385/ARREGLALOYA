import { Component, ElementRef, EventEmitter, HostListener, Input, NgZone, OnChanges, OnDestroy, Output, ViewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';

interface Aviso { modulo: string; recursoId: string; id: string; mensaje: string; creadaEn: string; leida: boolean; }
interface Bandeja { usuarioId: string; pendientes: number; avisos: Aviso[]; }

@Component({
  selector: 'app-notificaciones',
  templateUrl: './notificaciones.component.html',
  styleUrls: ['./notificaciones.component.css']
})
export class NotificacionesComponent implements OnChanges, OnDestroy {
  @Input() usuario = '';
  @Output() abrir = new EventEmitter<void>();
  @ViewChild('boton') boton!: ElementRef<HTMLButtonElement>;
  abierta = false;
  conectada = false;
  error = '';
  bandeja?: Bandeja;
  leyendo = false;
  private canal?: EventSource;
  private consulta?: Subscription;
  private lectura?: Subscription;
  private readonly ruta = '/api/notificaciones';

  constructor(private http: HttpClient, private host: ElementRef<HTMLElement>, private zona: NgZone) {}

  ngOnChanges() {
    this.limpiar();
    const canal = this.canal = new EventSource(this.ruta + '/eventos');
    // EventSource puede emitir fuera de la detección de cambios de Angular 9.
    canal.onmessage = () => this.zona.run(() => {
      if (this.canal !== canal) return;
      this.conectada = true;
      this.actualizar();
    });
    canal.onerror = () => this.zona.run(() => {
      if (this.canal !== canal) return;
      this.conectada = false;
      this.actualizar();
    });
    this.actualizar();
  }

  actualizar() {
    this.consulta?.unsubscribe();
    this.consulta = this.http.get<Bandeja>(this.ruta).subscribe(datos => {
      if (String(datos.usuarioId) !== String(this.usuario)) return this.limpiar();
      this.error = '';
      this.bandeja = datos;
    }, e => {
      // Sin sesión la campana se vacía y calla: no hay nada que reintentar.
      if (e.status === 401 || e.status === 403) return this.limpiar();
      this.error = 'No se pudo actualizar la bandeja.';
    });
  }

  ir(aviso: Aviso) {
    const { modulo, recursoId } = aviso;
    const vistas = ['solicitud', 'solicitudes-trabajador', 'mis-anticipos', 'verificar-anticipos', 'centro-ayuda', 'quejas-clientes'];
    if (!/^[1-9][0-9]{0,18}$/.test(recursoId) || ![...vistas, 'precio', 'pago'].includes(modulo)) {
      this.error = 'Este aviso ya no tiene un destino disponible.';
      return;
    }
    const ruta = modulo === 'precio' ? '?modificarReserva=' : modulo === 'pago' ? '?reserva=' : '?vista=' + modulo + '&aviso=';
    const abrir = () => window.location.assign(ruta + recursoId);
    if (aviso.leida) abrir();
    else this.leer(aviso.id, abrir);
  }

  leer(id: string, alLeer?: () => void) {
    if (this.leyendo) return;
    this.leyendo = true;
    this.lectura = this.http.post(this.ruta + '/' + id + '/lectura', {}).subscribe(() => {
      this.leyendo = false;
      if (alLeer) alLeer();
      else this.actualizar();
    }, () => {
      this.leyendo = false;
      this.error = 'No se pudo guardar la lectura.';
    });
  }

  alternar() {
    this.abierta = !this.abierta;
    if (this.abierta) {
      this.abrir.emit();
      this.actualizar();
    }
  }

  @HostListener('document:click', ['$event.target'])
  fuera(target: Node) {
    if (!this.host.nativeElement.contains(target)) this.abierta = false;
  }

  @HostListener('document:keydown.escape')
  cerrar() {
    if (this.abierta) this.boton.nativeElement.focus();
    this.abierta = false;
  }

  private limpiar() {
    this.canal?.close();
    this.canal = undefined;
    this.consulta?.unsubscribe();
    this.lectura?.unsubscribe();
    this.bandeja = undefined;
    this.error = '';
    this.leyendo = this.conectada = this.abierta = false;
  }

  ngOnDestroy() { this.limpiar(); }
}
