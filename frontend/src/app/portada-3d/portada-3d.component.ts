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
  Clock,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PointLight,
  Sprite,
  SpriteMaterial,
  AdditiveBlending,
  Scene,
  sRGBEncoding,
  Texture,
  WebGLRenderer
} from 'three';
import { brilloDelFoco, colocarPiezas, construirPiezas, EscenaDePiezas, moverPiezas, PiezaFlotante } from './piezas';
import { cocinarEntorno, cocinarHalo, cocinarMadera, cocinarMicroRelieve } from './texturas';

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
  /** Cada foco con su luz y su halo: la luz vive dentro de la ampolla. */
  private focos: Array<{ pieza: PiezaFlotante; luz: PointLight; halo: Sprite | null }> = [];
  private haloTextura: Texture | null = null;
  private readonly exposicionBase = 1.08;
  /** Centro y alcance del grupo, en fraccion de la mitad visible. */
  private readonly centroDelGrupo = 0.4;
  private readonly alcanceDelGrupo = 0.52;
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
    renderizador.toneMappingExposure = this.exposicionBase;
    renderizador.shadowMap.enabled = true;
    renderizador.shadowMap.type = PCFSoftShadowMap;

    this.escena = new Scene();
    this.entorno = cocinarEntorno(renderizador);
    this.escena.environment = this.entorno;
    // Perspectiva atmosferica: lo que esta mas lejos pierde contraste contra el
    // papel. Es el mismo motivo por el que un cerro lejano se ve mas palido.
    this.escena.fog = new Fog(0xf2ebde, 9.6, 16.5);
    this.microRelieve = cocinarMicroRelieve();
    this.madera = cocinarMadera();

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

    this.piezas = construirPiezas(18, 20261214, this.microRelieve, this.madera);

    // Un foco no solo se enciende: alumbra. Cada uno lleva dentro una luz de
    // caida corta y, encima, un halo que se suma a lo que hay debajo. El halo
    // hace el trabajo: en este modelo de materiales un metal casi no responde
    // a la luz directa, solo a lo que refleja, asi que sin el los focos
    // prenderian sin que se notara en el resto del cuadro.
    this.haloTextura = cocinarHalo();
    for (const pieza of this.piezas.piezas) {
      if (!pieza.foco) { continue; }
      const luz = new PointLight(0xffd2a0, 0, 7.5, 2);
      this.escena.add(luz);
      let halo: Sprite | null = null;
      if (this.haloTextura) {
        halo = new Sprite(new SpriteMaterial({
          map: this.haloTextura,
          blending: AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 0
        }));
        halo.renderOrder = 2;
        this.escena.add(halo);
      }
      this.focos.push({ pieza, luz, halo });
    }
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
    for (const foco of this.focos) {
      if (foco.halo) { (foco.halo.material as SpriteMaterial).dispose(); }
    }
    this.focos = [];
    if (this.haloTextura) { this.haloTextura.dispose(); this.haloTextura = null; }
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

    // Los dos focos van a destiempo: encendidos a la vez no contarian nada.
    let masBrillo = 0;
    for (const foco of this.focos) {
      const brillo = brilloDelFoco(tiempo + (foco.pieza.desfaseFoco || 0));
      // La luz viaja con la ampolla, que se mece: si se quedara quieta, el
      // halo se despegaria del foco y se notaria enseguida.
      foco.pieza.objeto.getWorldPosition(foco.luz.position);
      foco.luz.intensity = brillo * 1.5;
      if (foco.halo) {
        foco.halo.position.copy(foco.luz.position);
        const tamano = 1.15 + brillo * 0.85;
        foco.halo.scale.set(tamano, tamano, 1);
        (foco.halo.material as SpriteMaterial).opacity = Math.min(brillo * 0.32, 0.72);
      }
      if (brillo > masBrillo) { masBrillo = brillo; }
    }
    // Y el fogonazo sube la exposicion de todo el cuadro, que es lo que hace
    // que parezca que la luz sale de ahi y no de un reflejo.
    renderizador.toneMappingExposure = this.exposicionBase + masBrillo * 0.085;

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

  private prefiereQuietud(): boolean {
    return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
