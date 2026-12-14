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
  Fog,
  Group,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  sRGBEncoding,
  Texture,
  WebGLRenderer
} from 'three';
import { colocarPiezas, construirPiezas, EscenaDePiezas, moverPiezas } from './piezas';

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
  private microRelieve: Texture | null = null;
  private madera: Texture | null = null;
  private clave: DirectionalLight | null = null;
  /** Centro y alcance del grupo, en fraccion de la mitad visible. */
  private readonly centroDelGrupo = 0.4;
  private readonly alcanceDelGrupo = 0.58;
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
    renderizador.toneMappingExposure = 1.08;
    renderizador.shadowMap.enabled = true;
    renderizador.shadowMap.type = PCFSoftShadowMap;

    this.escena = new Scene();
    this.entorno = this.cocinarEntorno(renderizador);
    this.escena.environment = this.entorno;
    // Perspectiva atmosferica: lo que esta mas lejos pierde contraste contra el
    // papel. Es el mismo motivo por el que un cerro lejano se ve mas palido.
    this.escena.fog = new Fog(0xf2ebde, 9.6, 16.5);
    this.microRelieve = this.cocinarMicroRelieve();
    this.madera = this.cocinarMadera();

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
    this.escena.add(clave, relleno, contra, clave.target);
    this.clave = clave;

    this.piezas = construirPiezas(14, 20261214, this.microRelieve, this.madera);
    this.campo = this.piezas.grupo;
    this.campo.rotation.x = -0.08;
    this.escena.add(this.campo);

    this.ajustarTamano();
    this.vigilarTamano(lienzo);

    if (this.prefiereQuietud()) {
      moverPiezas(this.piezas.piezas, 0);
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
    if (this.microRelieve) { this.microRelieve.dispose(); this.microRelieve = null; }
    if (this.madera) { this.madera.dispose(); this.madera = null; }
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

    const tiempo = this.reloj.getElapsedTime();
    moverPiezas(this.piezas.piezas, tiempo);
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
    this.camara.updateProjectionMatrix();

    // El grupo se recoloca en cada cambio de tamano, porque donde cae depende
    // de cuanto abarca la camara, y eso cambia con el ancho de la ventana.
    const mitadAncho = Math.tan((this.camara.fov / 2) * Math.PI / 180) * this.camara.position.z * this.camara.aspect;
    // Apilada la portada ocupa un bloque propio debajo del texto, asi que el
    // grupo se centra; al lado del titulo se corre a la derecha para dejarlo leer.
    const apilada = !window.matchMedia('(min-width: 901px)').matches;
    // Apilada el grupo cabe en una banda baja, asi que la camara se retira:
    // de cerca las piezas salian enormes y recortadas por arriba y por abajo.
    this.camara.position.z = apilada ? 9.4 : 8;
    const centro = apilada ? 0 : this.centroDelGrupo;
    const alcance = apilada ? 0.78 : this.alcanceDelGrupo;
    if (this.piezas) {
      colocarPiezas(this.piezas.piezas, mitadAncho, centro, alcance);
    }
    // La luz y su punto de mira siguen al grupo: si se quedaran en el origen,
    // la camara de sombras dejaria las piezas fuera y se perderia la sombra.
    if (this.clave) {
      const centroMundo = mitadAncho * centro;
      this.clave.position.set(centroMundo - 3.2, 3.6, 4.2);
      this.clave.target.position.set(centroMundo, 0, 0);
      this.clave.target.updateMatrixWorld();
    }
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
    lienzo.width = 1024;
    lienzo.height = 512;
    const pincel = lienzo.getContext('2d');
    if (!pincel) { return null; }

    // Un metal no tiene color propio: devuelve lo que tiene delante. Si el
    // mundo que refleja es liso, cada cara plana sale de un color plano y la
    // pieza parece de plastico. Por eso el estudio lleva paneles, huecos
    // oscuros entre ellos y un horizonte duro: estructura a la que agarrarse.
    const cielo = pincel.createLinearGradient(0, 0, 0, 512);
    cielo.addColorStop(0, '#ffffff');
    cielo.addColorStop(0.13, '#f4f1ea');
    cielo.addColorStop(0.21, '#716a5e');
    cielo.addColorStop(0.3, '#fcf9f2');
    cielo.addColorStop(0.42, '#8d8579');
    cielo.addColorStop(0.49, '#4a443d');
    cielo.addColorStop(0.5, '#221d19');
    cielo.addColorStop(0.63, '#3c342d');
    cielo.addColorStop(0.73, '#6f6457');
    cielo.addColorStop(0.85, '#2f2923');
    cielo.addColorStop(1, '#554b42');
    pincel.fillStyle = cielo;
    pincel.fillRect(0, 0, 1024, 512);

    const difuminado = pincel as any;
    const antes = difuminado.filter;
    try { difuminado.filter = 'blur(4px)'; } catch (sinFiltro) { /* sin desenfoque sigue valiendo */ }

    // Paneles de luz, con sus huecos. El filo entre uno y otro es lo que deja
    // la raya de brillo que uno reconoce como metal pulido.
    pincel.fillStyle = '#ffffff';
    pincel.fillRect(60, 10, 230, 86);
    pincel.fillRect(430, 4, 200, 74);
    pincel.fillStyle = '#fff2dc';
    pincel.fillRect(760, 18, 180, 66);
    pincel.fillStyle = '#ffffff';
    pincel.fillRect(0, 150, 1024, 16);
    pincel.fillRect(0, 196, 1024, 7);

    // Banderas: lo oscuro de arriba es tan necesario como la luz. Sin ello
    // el reflejo no tiene contraste y la pieza se queda lavada.
    pincel.fillStyle = '#4e4840';
    pincel.fillRect(300, 0, 58, 128);
    pincel.fillRect(650, 6, 44, 110);
    pincel.fillStyle = '#39342d';
    pincel.fillRect(960, 0, 40, 120);

    // Rebote del suelo, en franjas: un ciclorama real no devuelve luz plana.
    pincel.fillStyle = '#8c8072';
    pincel.fillRect(0, 366, 1024, 20);
    pincel.fillStyle = '#6a5f53';
    pincel.fillRect(0, 404, 1024, 11);
    try { difuminado.filter = antes || 'none'; } catch (sinFiltro) { /* nada que restaurar */ }

    const textura = new CanvasTexture(lienzo);
    textura.encoding = sRGBEncoding;
    textura.mapping = EquirectangularReflectionMapping;
    const generador = new PMREMGenerator(renderizador);
    const destino = generador.fromEquirectangular(textura);
    textura.dispose();
    generador.dispose();
    return destino.texture;
  }

  /**
   * Pulido desigual.
   *
   * Un metal con la misma rugosidad en toda su superficie se lee como plastico,
   * porque en el mundo real no existe. Estas manchas suaves hacen que el reflejo
   * se afile en unas zonas y se abra en otras, que es lo que da el aspecto de
   * pieza usada en vez de maqueta.
   */
  private cocinarMicroRelieve(): Texture | null {
    const lienzo = document.createElement('canvas');
    lienzo.width = 256;
    lienzo.height = 256;
    const pincel = lienzo.getContext('2d');
    if (!pincel) { return null; }
    pincel.fillStyle = '#808080';
    pincel.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 460; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const radio = 5 + Math.random() * 32;
      const tono = Math.random() > 0.5 ? '255,255,255' : '0,0,0';
      const mancha = pincel.createRadialGradient(x, y, 0, x, y, radio);
      mancha.addColorStop(0, 'rgba(' + tono + ',0.15)');
      mancha.addColorStop(1, 'rgba(' + tono + ',0)');
      pincel.fillStyle = mancha;
      pincel.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }
    const textura = new CanvasTexture(lienzo);
    textura.wrapS = RepeatWrapping;
    textura.wrapT = RepeatWrapping;
    textura.repeat.set(3, 3);
    return textura;
  }

  /**
   * Veta de la madera.
   *
   * Un marron plano se lee como plastico pintado. La madera se reconoce por
   * las lineas, y por que no son regulares: unas se juntan, otras se abren,
   * y de vez en cuando aparece una mas oscura. En un cuerpo de revolucion la
   * coordenada vertical de la textura corre a lo largo de la pieza, asi que
   * las lineas van verticales para que la veta siga el mango.
   */
  private cocinarMadera(): Texture | null {
    const lienzo = document.createElement('canvas');
    lienzo.width = 256;
    lienzo.height = 256;
    const pincel = lienzo.getContext('2d');
    if (!pincel) { return null; }
    pincel.fillStyle = '#b2834f';
    pincel.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 1) {
      const onda = Math.sin(x * 0.19) * 0.5 + Math.sin(x * 0.047 + 1.3) * 0.5;
      const tono = 0.5 + onda * 0.28 + (Math.random() - 0.5) * 0.14;
      // Fresno, que es la madera de los mangos: miel claro, no nogal.
      const claro = Math.round(150 + tono * 62);
      const medio = Math.round(112 + tono * 48);
      const oscuro = Math.round(68 + tono * 36);
      pincel.fillStyle = 'rgb(' + claro + ',' + medio + ',' + oscuro + ')';
      pincel.fillRect(x, 0, 1, 256);
    }
    // Vetas marcadas, las que de verdad delatan que es madera.
    for (let i = 0; i < 16; i++) {
      const x = Math.random() * 256;
      const ancho = 0.8 + Math.random() * 2.4;
      pincel.fillStyle = 'rgba(92,58,24,' + (0.1 + Math.random() * 0.15).toFixed(2) + ')';
      pincel.fillRect(x, 0, ancho, 256);
    }
    const textura = new CanvasTexture(lienzo);
    textura.encoding = sRGBEncoding;
    textura.wrapS = RepeatWrapping;
    textura.wrapT = RepeatWrapping;
    textura.repeat.set(2, 1);
    return textura;
  }

  private prefiereQuietud(): boolean {
    return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
