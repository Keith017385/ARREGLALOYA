import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  ViewChild
} from '@angular/core';
import {
  ACESFilmicToneMapping,
  CanvasTexture,
  Clock,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Group,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  sRGBEncoding,
  Texture,
  WebGLRenderer
} from 'three';
import { construirPiezas, EscenaDePiezas, moverPiezas } from './piezas';

/**
 * Portada: piezas de ferretería flotando, dibujadas en el navegador.
 *
 * El componente solo se ocupa del ciclo de vida: abrir el lienzo, encender las
 * luces, avanzar el reloj y recogerlo todo al salir. Qué piezas hay y cómo se
 * mueven vive en piezas.ts, que no sabe nada de Angular.
 *
 * Si el equipo no tiene WebGL, el lienzo se queda oculto y el contenedor
 * enseña la imagen de respaldo que ya estaba puesta.
 */
@Component({
  selector: 'app-portada-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<canvas #lienzo class="portada-3d-lienzo" [class.portada-3d-apagada]="!soportado" aria-hidden="true"></canvas>`,
  styles: [`
    :host { display: block; width: 100%; height: 100%; }
    .portada-3d-lienzo { display: block; width: 100%; height: 100%; }
    .portada-3d-apagada { display: none; }
  `]
})
export class Portada3dComponent implements AfterViewInit, OnDestroy {
  @ViewChild('lienzo', { static: true }) private lienzo?: ElementRef<HTMLCanvasElement>;

  soportado = true;

  private renderizador: WebGLRenderer | null = null;
  private escena: Scene | null = null;
  private camara: PerspectiveCamera | null = null;
  private entorno: Texture | null = null;
  private piezas: EscenaDePiezas | null = null;
  private campo: Group | null = null;
  private reloj = new Clock();
  private fotograma = 0;
  private vigilante: any = null;
  private alRedimensionar = () => this.ajustarTamano();

  constructor(private readonly zona: NgZone) {}

  ngAfterViewInit(): void {
    const lienzo = this.lienzo && this.lienzo.nativeElement;
    if (!lienzo) { this.soportado = false; return; }

    try {
      this.renderizador = new WebGLRenderer({ canvas: lienzo, alpha: true, antialias: true });
    } catch (fallo) {
      this.soportado = false;
      return;
    }

    const renderizador = this.renderizador;
    renderizador.setClearColor(0x000000, 0);
    renderizador.outputEncoding = sRGBEncoding;
    renderizador.toneMapping = ACESFilmicToneMapping;
    renderizador.toneMappingExposure = 1.0;
    renderizador.shadowMap.enabled = true;
    renderizador.shadowMap.type = PCFSoftShadowMap;

    this.escena = new Scene();
    this.entorno = this.cocinarEntorno(renderizador);
    this.escena.environment = this.entorno;

    this.camara = new PerspectiveCamera(32, 1, 0.1, 100);
    this.camara.position.set(0, 0, 8);

    this.escena.add(new HemisphereLight(0xfffaf0, 0x6b5b48, 0.42));
    const clave = new DirectionalLight(0xfff2de, 1.7);
    clave.position.set(-3.2, 3.6, 4.2);
    clave.castShadow = true;
    clave.shadow.mapSize.set(1024, 1024);
    clave.shadow.camera.left = -3.4;
    clave.shadow.camera.right = 3.4;
    clave.shadow.camera.top = 3.4;
    clave.shadow.camera.bottom = -3.4;
    clave.shadow.camera.near = 0.5;
    clave.shadow.camera.far = 22;
    clave.shadow.bias = -0.0016;
    clave.shadow.radius = 2.5;
    const relleno = new DirectionalLight(0xdbe3ee, 0.34);
    relleno.position.set(3.8, -1.4, 2.4);
    const contra = new DirectionalLight(0xffe8c6, 0.75);
    contra.position.set(1.4, 2.2, -4.5);
    this.escena.add(clave, relleno, contra);

    this.piezas = construirPiezas();
    this.campo = this.piezas.grupo;
    this.campo.rotation.x = -0.08;
    this.escena.add(this.campo);

    this.ajustarTamano();
    this.vigilarTamano(lienzo);

    if (this.prefiereQuietud()) {
      moverPiezas(this.piezas.piezas, 0, 0);
      renderizador.render(this.escena, this.camara);
      return;
    }

    this.zona.runOutsideAngular(() => {
      this.reloj.start();
      this.dibujar();
    });
  }

  ngOnDestroy(): void {
    if (this.fotograma) { cancelAnimationFrame(this.fotograma); this.fotograma = 0; }
    if (this.vigilante && this.vigilante.disconnect) { this.vigilante.disconnect(); }
    window.removeEventListener('resize', this.alRedimensionar);
    if (this.piezas) { this.piezas.liberar(); this.piezas = null; }
    if (this.entorno) { this.entorno.dispose(); this.entorno = null; }
    if (this.renderizador) { this.renderizador.dispose(); this.renderizador = null; }
    this.escena = null;
    this.camara = null;
    this.campo = null;
  }

  private dibujar(): void {
    const renderizador = this.renderizador;
    const escena = this.escena;
    const camara = this.camara;
    if (!renderizador || !escena || !camara || !this.piezas) { return; }

    const avance = Math.min(this.reloj.getDelta(), 0.05);
    const tiempo = this.reloj.elapsedTime;
    moverPiezas(this.piezas.piezas, tiempo, avance);
    if (this.campo) { this.campo.rotation.y = Math.sin(tiempo * 0.05) * 0.12; }

    renderizador.render(escena, camara);
    this.fotograma = requestAnimationFrame(() => this.dibujar());
  }

  private ajustarTamano(): void {
    const lienzo = this.lienzo && this.lienzo.nativeElement;
    if (!lienzo || !this.renderizador || !this.camara) { return; }
    const ancho = Math.max(1, lienzo.clientWidth);
    const alto = Math.max(1, lienzo.clientHeight);
    this.renderizador.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderizador.setSize(ancho, alto, false);
    this.camara.aspect = ancho / alto;
    const mitadAlto = Math.tan((this.camara.fov / 2) * Math.PI / 180) * this.camara.position.z;
    this.camara.position.x = -mitadAlto * this.camara.aspect * 0.46;
    this.camara.updateProjectionMatrix();
    if (this.escena && this.prefiereQuietud()) { this.renderizador.render(this.escena, this.camara); }
  }

  private vigilarTamano(lienzo: HTMLCanvasElement): void {
    const Observador = (window as any).ResizeObserver;
    if (Observador) {
      this.vigilante = new Observador(() => this.ajustarTamano());
      this.vigilante.observe(lienzo);
    } else {
      window.addEventListener('resize', this.alRedimensionar);
    }
  }

  /**
 * El cielo que refleja el metal, y lo que de verdad lo convierte en metal.
 *
 * Mitad superior clara y mitad inferior oscura: ese salto es el que dibuja el
 * borde brillante y el flanco en sombra de cada pieza. Un cielo todo claro
 * las dejaria planas sobre el papel.
 */
  private cocinarEntorno(renderizador: WebGLRenderer): Texture | null {
    const lienzo = document.createElement('canvas');
    lienzo.width = 256;
    lienzo.height = 128;
    const pincel = lienzo.getContext('2d');
    if (!pincel) { return null; }

    const cielo = pincel.createLinearGradient(0, 0, 0, 128);
    cielo.addColorStop(0, '#e6e0d4');
    cielo.addColorStop(0.3, '#fdfaf2');
    cielo.addColorStop(0.46, '#9d8e78');
    cielo.addColorStop(0.5, '#322a22');
    cielo.addColorStop(0.74, '#241d17');
    cielo.addColorStop(1, '#4e3f32');
    pincel.fillStyle = cielo;
    pincel.fillRect(0, 0, 256, 128);

    // Tres focos, no un cielo liso: son ellos los que dejan la raya de brillo
    // y el flanco en sombra que uno reconoce como metal.
    const difuminado = pincel as any;
    const antes = difuminado.filter;
    try { difuminado.filter = 'blur(7px)'; } catch (sinFiltro) { /* sin desenfoque sigue valiendo */ }
    pincel.fillStyle = '#ffffff';
    pincel.fillRect(26, 2, 86, 32);
    pincel.fillStyle = '#fff0d6';
    pincel.fillRect(158, 16, 66, 24);
    pincel.fillStyle = '#ffffff';
    pincel.fillRect(0, 44, 256, 5);
    try { difuminado.filter = antes || 'none'; } catch (sinFiltro) { /* nada que restaurar */ }

    const textura = new CanvasTexture(lienzo);
    textura.mapping = EquirectangularReflectionMapping;
    const generador = new PMREMGenerator(renderizador);
    const destino = generador.fromEquirectangular(textura);
    textura.dispose();
    generador.dispose();
    return destino.texture;
  }

  private prefiereQuietud(): boolean {
    return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
