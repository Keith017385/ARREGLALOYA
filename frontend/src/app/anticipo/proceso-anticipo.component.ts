import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, Input, OnChanges, OnDestroy, SimpleChanges, ViewChild } from '@angular/core';
import { Subscription } from 'rxjs';
import { etiquetaEstadoReserva } from '../reservas/estado-reserva';

interface InstruccionesPago {
  configurado: boolean;
  banco: string | null;
  beneficiario: string | null;
  cuenta: string | null;
  modoDemo: boolean;
}

interface ProcesoAnticipo {
  reservaId: string;
  estadoReserva: string;
  importe: string;
  pagoAcreditado: boolean;
  trabajadorNombre?: string | null;
  trabajadorTelefono?: string | null;
  instrucciones: InstruccionesPago;
  declaracion: null | {
    id: string;
    estado: 'pendiente' | 'acreditada' | 'rechazada';
    solicitadaEn: string;
    motivoRevision: string | null;
  };
}

@Component({
  selector: 'app-proceso-anticipo',
  template: `
    <section class="advance-card" *ngIf="proceso || cargando || error" [attr.aria-labelledby]="'advance-title-' + reservaId">
      <div class="advance-heading">
        <div>
          <span class="eyebrow">SEGUIMIENTO DE RESERVA #{{ reservaId }}</span>
          <h3 [id]="'advance-title-' + reservaId">Reserva y anticipo</h3>
        </div>
        <button *ngIf="!requiereConsulta" type="button" class="btn btn-outline"
          (click)="cargar()" [disabled]="cargando || enviando">Actualizar estado</button>
      </div>

      <p *ngIf="cargando" role="status">Consultando el estado del anticipo…</p>
      <p *ngIf="error" class="feedback error" role="alert">{{ error }}</p>
      <div *ngIf="requiereConsulta" class="feedback warning">
        <p>No vuelvas a transferir. Consulta si se registró la declaración antes de intentar enviarla otra vez.</p>
        <button #comprobarEnvio type="button" class="btn" (click)="cargar()" [disabled]="cargando || enviando">
          Comprobar si se registró
        </button>
      </div>
      <ng-container *ngIf="proceso">
        <div #estadoPago tabindex="-1" class="payment-status" [class.pending]="proceso.estadoReserva === 'pendiente_anticipo'"
             [class.success]="proceso.pagoAcreditado">
          <strong>{{ tituloEstadoAnticipo() }}</strong>
          <p class="advance-next" *ngIf="siguientePaso()">{{ siguientePaso() }}</p>
          <p *ngIf="proceso.estadoReserva === 'pendiente_anticipo' && proceso.declaracion?.estado === 'pendiente'">
            Número interno ANT-{{ proceso.declaracion?.id }} · Reportado el {{ proceso.declaracion?.solicitadaEn | date:'dd/MM/yyyy HH:mm':'-0400' }}.
            La reserva todavía no está confirmada.
          </p>
          <p *ngIf="proceso.estadoReserva === 'pendiente_anticipo' && proceso.declaracion?.estado === 'rechazada'">
            {{ proceso.declaracion?.motivoRevision || 'La transferencia no pudo verificarse.' }}
            Revisa los datos y vuelve a reportar el pago.
          </p>
          <p *ngIf="proceso.pagoAcreditado">
            El anticipo fue conciliado. Estado actual: {{ etiquetaEstadoReserva(proceso.estadoReserva) }}.
          </p>
          <p *ngIf="proceso.estadoReserva === 'cancelada' && !proceso.pagoAcreditado">La reserva fue cancelada antes de que se acreditara el anticipo.</p>
        </div>

        <section *ngIf="puedeContactarTrabajador()" class="worker-contact" aria-label="Contacto del trabajador">
          <div>
            <span class="eyebrow">CONTACTO DEL TRABAJADOR</span>
            <strong>{{ proceso.trabajadorNombre || 'Tu trabajador' }}</strong>
            <span *ngIf="proceso.trabajadorTelefono">{{ proceso.trabajadorTelefono }}</span>
            <span *ngIf="!proceso.trabajadorTelefono" class="contact-missing">El trabajador todavía no registró un teléfono.</span>
          </div>
          <a *ngIf="numeroWhatsApp()" class="whatsapp-link"
             [href]="'https://wa.me/' + numeroWhatsApp()" target="_blank" rel="noopener noreferrer"
             [attr.aria-label]="'Contactar por WhatsApp a ' + (proceso.trabajadorNombre || 'tu trabajador')">
            <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M16 .8A15.1 15.1 0 0 0 3.05 23.67L1 31l7.52-1.97A15.1 15.1 0 1 0 16 .8Zm0 27.46c-2.3 0-4.55-.62-6.5-1.8l-.47-.28-4.46 1.17 1.19-4.34-.31-.48A12.34 12.34 0 1 1 16 28.26Zm6.77-9.25c-.37-.19-2.17-1.07-2.5-1.19-.34-.13-.58-.19-.83.19-.25.37-.95 1.19-1.16 1.43-.22.25-.43.28-.8.1-.38-.19-1.58-.58-3-1.85-1.1-.98-1.85-2.19-2.07-2.56-.22-.38-.02-.58.16-.76.17-.16.38-.43.56-.65.19-.22.25-.38.38-.62.12-.25.06-.47-.03-.66-.1-.18-.83-2-.11-2.73.19-.19.41-.28.66-.28.2 0 .43.03.65.03.22 0 .51-.09.79.59.28.69.95 2.32 1.03 2.49.09.16.14.37.03.59-.1.22-.15.37-.31.58-.16.19-.34.44-.48.59-.16.16-.33.34-.14.69.19.34.85 1.4 1.83 2.27 1.26 1.13 2.33 1.48 2.67 1.64.34.16.54.13.73-.09.19-.22.84-.97 1.06-1.31.22-.34.44-.28.75-.16.31.13 1.98.94 2.32 1.1.34.16.56.25.65.38.1.12.1.72-.18 1.42-.28.69-1.62 1.33-2.2 1.39-.57.06-1.11.25-3.75-.85Z"/>
            </svg>
            <span>Contactar por WhatsApp</span>
          </a>
        </section>

        <ol *ngIf="proceso.estadoReserva !== 'cancelada'" class="steps" aria-label="Etapas de la reserva">
          <li class="done"><span>1</span><div><strong>Cotización aceptada</strong><span class="step-label">Completada</span><small>El trabajador y el precio quedaron acordados.</small></div></li>
          <li [class.done]="proceso.pagoAcreditado"
              [class.current]="proceso.estadoReserva === 'pendiente_anticipo'"
              [attr.aria-current]="proceso.estadoReserva === 'pendiente_anticipo' ? 'step' : null">
            <span>2</span><div><strong>Anticipo · Bs {{ proceso.importe }}</strong><span class="step-label">{{ proceso.pagoAcreditado ? 'Acreditado' : 'Pendiente' }}</span><small>{{ textoEstadoAnticipo() }}</small></div>
          </li>
          <li [class.done]="pagoAcreditadoYReservaActiva()"
              [class.current]="pagoAcreditadoYReservaActiva() && proceso.estadoReserva !== 'finalizada'"
              [attr.aria-current]="pagoAcreditadoYReservaActiva() && proceso.estadoReserva !== 'finalizada' ? 'step' : null">
            <span>3</span><div><strong>Confirmación</strong><span class="step-label">{{ pagoAcreditadoYReservaActiva() ? 'Confirmada' : 'Pendiente' }}</span><small>El trabajador puede coordinar el inicio.</small></div>
          </li>
          <li [class.done]="proceso.estadoReserva === 'finalizada'"><span>4</span><div><strong>Cierre del servicio</strong><span class="step-label">{{ proceso.estadoReserva === 'finalizada' ? 'Terminado' : 'Pendiente' }}</span><small>Luego podrás revisar el pago final y calificar.</small></div></li>
        </ol>


        <ng-container *ngIf="proceso.estadoReserva === 'pendiente_anticipo' && !proceso.pagoAcreditado && proceso.declaracion?.estado !== 'pendiente'">
          <div class="transfer-panel" [class.transfer-panel--paused]="requiereConsulta" *ngIf="proceso.instrucciones.configurado; else noTransferConfigured">
            <div [hidden]="requiereConsulta">
              <span class="eyebrow">PAGO POR TRANSFERENCIA</span>
              <h4>Datos para transferir el anticipo</h4>
              <p *ngIf="proceso.instrucciones.modoDemo" class="feedback warning" role="alert">MODO DEMOSTRACIÓN: datos ficticios. No realices transferencias reales.</p>
              <dl>
                <div><dt>Banco</dt><dd>{{ proceso.instrucciones.banco }}</dd></div>
                <div><dt>Titular</dt><dd>{{ proceso.instrucciones.beneficiario }}</dd></div>
                <div><dt>Número de cuenta</dt><dd>{{ proceso.instrucciones.cuenta }}</dd></div>
                <div><dt>Importe</dt><dd>Bs {{ proceso.importe }}</dd></div>
              </dl>
            </div>
            <form class="payment-form" #formulario="ngForm" (ngSubmit)="enviar()">
              <h4>{{ requiereConsulta ? 'Datos conservados' : 'Declara una transferencia realizada' }}</h4>
              <fieldset class="payment-fields" [disabled]="enviando || cargando || requiereConsulta">
              <label>Comprobante de pago (obligatorio, PDF, PNG o JPG; máximo 5 MB)
                <input type="file" accept="application/pdf,image/png,image/jpeg" (change)="seleccionarComprobante($event)">
              </label>
              <small>Adjunta una foto clara o un PDF del comprobante. El sistema registra automáticamente el número interno y la hora de envío; no necesitas escribir los datos de la transferencia.</small>
              <small *ngIf="comprobante">Archivo: {{ comprobante.name }}</small>
              <button *ngIf="!requiereConsulta" class="btn" type="submit"
                      [disabled]="formulario.invalid || !comprobante || enviando || cargando">
                {{ enviando ? 'Enviando…' : 'Declarar anticipo' }}
              </button>
              </fieldset>
            </form>
          </div>
          <ng-template #noTransferConfigured>
            <p class="feedback warning">La administración aún no configuró la cuenta bancaria. No realices el pago hasta que aparezca aquí.</p>
          </ng-template>
        </ng-container>
        <p *ngIf="mensaje" class="feedback success" role="status">{{ mensaje }}</p>
      </ng-container>
    </section>
  `,
  styles: [`
    .advance-card { margin-top: 1.25rem; padding: 1.25rem; border: 1px solid #c9d9e2; border-radius: 18px; background: #fff; box-shadow: 0 8px 24px rgba(25, 58, 79, .08); }
    .advance-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .65rem; border-bottom: 1px solid #d8e3eb; padding-bottom: .65rem; }
    .eyebrow { color: #65457f; font-size: .72rem; font-weight: 700; letter-spacing: .1em; }
    h3, h4 { margin: .35rem 0 .75rem; color: #173d59; }
    .steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .65rem; padding: 0; margin: 1.25rem 0; list-style: none; }
    .steps li { display: flex; gap: .65rem; align-items: flex-start; min-width: 0; padding: .8rem; border: 1px solid #dce6eb; border-radius: 12px; color: #4d6476; background: #f8fafb; }
    .steps li > span { display: grid; place-items: center; flex: 0 0 1.7rem; height: 1.7rem; border-radius: 50%; background: #e8edf0; font-weight: 700; }
    .steps li.done { color: #245942; border-color: #c9e0d4; background: #f3faf6; }
    .steps li.done > span { color: #fff; background: #33634b; }
    .steps li.current { color: #533b72; border-color: #cbb9de; background: #f8f4fb; }
    .steps li.current > span { color: #fff; background: #694c86; }
    .steps strong, .steps small { display: block; }
    .step-label { display: inline-block; font-size: .72rem; font-weight: 750; margin-top: .24rem; padding: .15rem .35rem; background: #e8edf0; border-radius: 5px; }
    .steps .done .step-label { background: #dcefe3; }
    .steps .current .step-label { background: #e9dff1; }
    .steps small { margin-top: .3rem; line-height: 1.4; }
    .payment-status, .feedback { margin: .9rem 0; padding: .85rem 1rem; border-radius: 12px; }
    .payment-status { color: #173d59; background: #f0f6f9; border: 1px solid #c8dbe6; }
    .payment-status strong { font-size: 1.075rem; }
    .payment-status p { margin: .35rem 0 0; }
    .worker-contact { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: 1rem 0; padding: 1rem; border: 1px solid #cbdbe3; border-radius: 12px; background: #fff; }
    .worker-contact > div { display: grid; gap: .25rem; color: #28465d; }
    .contact-missing { color: #8a5a14; }
    .whatsapp-link { display: inline-flex; align-items: center; gap: .55rem; padding: .7rem 1rem; border-radius: 10px; color: #fff; background: #168b57; font-weight: 700; text-decoration: none; white-space: nowrap; }
    .whatsapp-link:hover, .whatsapp-link:focus { background: #107346; }
    .whatsapp-link svg { width: 1.25rem; height: 1.25rem; }
    .payment-status.pending, .feedback.warning { color: #684913; background: #fff8e8; border: 1px solid #f0dfb4; }
    .payment-status.success, .feedback.success { color: #245942; background: #f1faf5; border: 1px solid #c8e2d3; }
    .feedback.error { color: #9e334f; background: #fff0f3; border: 1px solid #edcbd4; }
    .transfer-panel { display: grid; grid-template-columns: minmax(0, 1fr) minmax(260px, .9fr); gap: 1.25rem; padding: 1rem; border-radius: 14px; background: #f5f8fa; }
    .transfer-panel--paused { grid-template-columns: 1fr; border: 1px solid #e9d8b4; background: #fffbf2; }
    dd, input, .advance-card button { max-width: 100%; }
    dl { display: grid; gap: .5rem; }
    dl div { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: .5rem; }
    dt { color: #687b89; }
    dd { margin: 0; overflow-wrap: anywhere; font-weight: 600; color: #173d59; }
    .payment-form, .payment-fields { display: grid; min-width: 0; gap: .65rem; }
    .payment-fields { margin: 0; padding: 0; border: 0; }
    .advance-next { font-weight: 600; }
    .advance-card button, .advance-card input { min-height: 44px; }
    .advance-card :focus-visible, .payment-status:focus { outline: 3px solid #173d59; outline-offset: 3px; }
    .advance-card input { min-width: 0; }
    label { display: grid; gap: .35rem; color: #28465d; font-weight: 600; }
    input { box-sizing: border-box; width: 100%; padding: .65rem .75rem; border: 1px solid #c8d7df; border-radius: 9px; font: inherit; background: #fff; }
    .payment-qr { display: block; width: min(180px, 100%); max-height: 180px; object-fit: contain; margin-top: .75rem; }
    @media (max-width: 760px) { .steps { grid-template-columns: 1fr 1fr; } .transfer-panel { grid-template-columns: 1fr; } }
    @media (max-width: 460px) {
      .advance-card, .payment-status, .feedback, .transfer-panel { padding: .75rem; }
      .steps { grid-template-columns: 1fr; }
      .advance-heading { align-items: flex-start; flex-direction: column; }
      .worker-contact { align-items: flex-start; flex-direction: column; }
      .advance-card .btn { white-space: normal; overflow-wrap: normal; }
      dl div { grid-template-columns: 1fr; }
    }
  `],
})
export class ProcesoAnticipoComponent implements OnChanges, OnDestroy {
  @Input() reservaId = '';
  proceso: ProcesoAnticipo | null = null;
  cargando = false;
  enviando = false;
  error = '';
  mensaje = '';
  comprobante: File | null = null;
  requiereConsulta = false;
  readonly etiquetaEstadoReserva = etiquetaEstadoReserva;
  private peticiones = new Subscription();

  @ViewChild('comprobarEnvio') set botonComprobar(boton: ElementRef<HTMLButtonElement> | undefined) {
    if (boton) boton.nativeElement.focus();
  }
  @ViewChild('estadoPago') private estadoPago?: ElementRef<HTMLElement>;

  constructor(private readonly http: HttpClient) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (!changes['reservaId']) return;
    this.peticiones.unsubscribe();
    this.peticiones = new Subscription();
    this.proceso = null;
    this.cargando = this.enviando = this.requiereConsulta = false;
    this.error = this.mensaje = '';
    this.comprobante = null;
    this.cargar();
  }

  ngOnDestroy(): void {
    this.peticiones.unsubscribe();
  }

  cargar(): void {
    if (!this.reservaId || this.cargando || this.enviando) return;
    this.cargando = true;
    this.error = this.mensaje = '';
    this.peticiones.add(this.http.get<ProcesoAnticipo>('/api/reservas/' + encodeURIComponent(this.reservaId) + '/anticipo')
      .subscribe(
        proceso => {
          this.proceso = proceso;
          this.cargando = false;
          if (!this.requiereConsulta) return;
          this.requiereConsulta = false;
          this.estadoPago?.nativeElement.focus();
          if (proceso.estadoReserva === 'pendiente_anticipo' && !proceso.pagoAcreditado
              && proceso.declaracion?.estado !== 'pendiente' && proceso.instrucciones.configurado) {
            this.mensaje = proceso.declaracion?.estado === 'rechazada'
              ? 'Hay una declaración observada. Revisa el motivo antes de volver a declarar.'
              : 'No aparece una declaración en revisión. Si ya transferiste, puedes enviar los datos de la misma transferencia.';
          }
        },
        (error: HttpErrorResponse) => {
          this.cargando = false;
          this.error = error.status === 401
            ? 'Tu sesión terminó. Vuelve a iniciar sesión para consultar el anticipo.'
            : 'No pudimos actualizar el anticipo. Revisa tu conexión y vuelve a consultar.';
        },
      ));
  }

  seleccionarComprobante(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files && entrada.files[0];
    if (!archivo) { this.comprobante = null; return; }
    if (archivo.size > 5 * 1024 * 1024
        || !['application/pdf', 'image/png', 'image/jpeg'].includes(archivo.type)) {
      this.error = 'El comprobante debe ser PDF, PNG o JPG y pesar hasta 5 MB.';
      entrada.value = '';
      this.comprobante = null;
      return;
    }
    this.error = '';
    this.comprobante = archivo;
  }

  enviar(): void {
    if (!this.reservaId || !this.proceso || this.cargando || this.enviando || this.requiereConsulta
        || this.proceso.estadoReserva !== 'pendiente_anticipo' || this.proceso.pagoAcreditado
        || this.proceso.declaracion?.estado === 'pendiente' || !this.proceso.instrucciones.configurado) return;
    if (!this.comprobante) { this.error = 'Adjunta el comprobante de la transferencia.'; return; }
    const cuerpo = new FormData();
    cuerpo.append('comprobante', this.comprobante, this.comprobante.name);
    this.enviando = true;
    this.error = '';
    this.mensaje = '';
    this.peticiones.add(this.http.post<ProcesoAnticipo>(
      '/api/reservas/' + encodeURIComponent(this.reservaId) + '/anticipo/declaraciones', cuerpo,
    ).subscribe(
      proceso => {
        this.proceso = proceso;
        this.enviando = false;
        this.comprobante = null;
        this.mensaje = 'Anticipo declarado. La reserva aún no está confirmada.';
      },
      (error: HttpErrorResponse) => {
        this.enviando = false;
        this.requiereConsulta = error.status === 0 || error.status === 409 || error.status >= 500;
        const detalle = error.error?.message;
        this.error = this.requiereConsulta
          ? 'No pudimos confirmar el resultado del envío. Tus datos se conservaron.'
          : typeof detalle === 'string' ? detalle : 'No se pudo declarar el anticipo.';
      },
    ));
  }

  siguientePaso(): string {
    const proceso = this.proceso;
    if (!proceso || proceso.estadoReserva === 'cancelada') return '';
    if (this.requiereConsulta) return 'Te toca comprobar si se registró la declaración.';
    if (proceso.estadoReserva !== 'pendiente_anticipo' || proceso.pagoAcreditado) return '';
    if (proceso.declaracion?.estado === 'pendiente') return 'Le toca a Administración verificar la transferencia.';
    if (!proceso.instrucciones.configurado) return 'Espera a que Administración publique los datos de transferencia.';
    if (proceso.declaracion?.estado === 'rechazada') return 'Te toca revisar el motivo y volver a enviar el comprobante.';
    return 'Te toca declarar el anticipo una vez hecha la transferencia.';
  }

  puedeContactarTrabajador(): boolean {
    return !!this.proceso && ['reservada', 'en_ejecucion'].includes(this.proceso.estadoReserva);
  }

  numeroWhatsApp(): string {
    const digitos = (this.proceso?.trabajadorTelefono || '').replace(/\D/g, '');
    if (!digitos) return '';
    if (digitos.startsWith('00')) return digitos.slice(2);
    if (digitos.startsWith('591')) return digitos;
    if (digitos.startsWith('0') && (digitos.length === 8 || digitos.length === 9)) return '591' + digitos.slice(1);
    if (digitos.length === 7 || digitos.length === 8) return '591' + digitos;
    return digitos;
  }

  textoEstadoAnticipo(): string {
    if (this.proceso?.estadoReserva === 'cancelada') return 'La reserva fue cancelada.';
    if (this.proceso?.declaracion?.estado === 'pendiente') return 'Pago reportado; esperando verificación administrativa.';
    if (this.proceso?.pagoAcreditado) return 'Pago acreditado y reserva habilitada.';
    if (this.requiereConsulta) return 'Comprueba el resultado del envío antes de continuar.';
    if (this.proceso && !this.proceso.instrucciones.configurado) return 'Datos bancarios no disponibles por el momento.';
    if (this.proceso?.declaracion?.estado === 'rechazada') return 'Revisa el motivo y vuelve a enviar el comprobante.';
    return 'Realiza la transferencia y adjunta el comprobante para que Administración la verifique.';
  }

  tituloEstadoAnticipo(): string {
    if (this.proceso?.estadoReserva === 'cancelada') return 'Reserva cancelada';
    if (this.proceso?.declaracion?.estado === 'pendiente') return 'Anticipo en verificación';
    if (this.proceso?.declaracion?.estado === 'rechazada') return 'Necesita revisión';
    if (this.proceso?.pagoAcreditado) return 'Anticipo acreditado';
    return 'Anticipo pendiente';
  }

  pagoAcreditadoYReservaActiva(): boolean {
    return !!this.proceso?.pagoAcreditado
      && ['reservada', 'en_ejecucion', 'finalizada'].includes(this.proceso.estadoReserva);
  }
}
