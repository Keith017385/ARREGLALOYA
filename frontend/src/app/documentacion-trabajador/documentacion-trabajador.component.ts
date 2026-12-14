import { HttpErrorResponse } from '@angular/common/http';
import { Component, EventEmitter, OnDestroy, OnInit, Output } from '@angular/core';
import { Subscription } from 'rxjs';
import { finalize, map, switchMap } from 'rxjs/operators';
import { DatosEdicionPerfil, DocumentoTrabajador, DocumentacionTrabajadorApiService, PerfilTrabajadorPendiente, ResultadoDocumento, ZonaPerfil } from './documentacion-trabajador-api.service';

@Component({
  selector: 'app-documentacion-trabajador',
  template: `
    <section aria-labelledby="documentacion-titulo">
      <h1 id="documentacion-titulo">Revisar documentación de trabajadores</h1>
      <p>Consulta los documentos presentados y registra el resultado de cada revisión.</p>
      <section class="profile-queue" aria-labelledby="perfil-pendiente-title">
        <h2 id="perfil-pendiente-title">Perfiles pendientes de aprobación</h2>
        <p>Revisa, corrige los datos y la zona, y aprueba el perfil. Las sanciones y suspensiones siguen el flujo de incidentes confirmados.</p>
        <p><a href="?vista=incidentes" (click)="$event.preventDefault(); irAIncidentes.emit()">Ir a Incidentes y sanciones</a></p>
        <p *ngIf="cargandoPerfiles" role="status">Consultando perfiles…</p>
        <article class="profile-card" *ngFor="let perfil of perfilesPendientes">
          <div><strong>{{ perfil.nombre || 'Nombre pendiente' }} · Trabajador #{{ perfil.trabajadorId }}</strong>
            <p>Teléfono: {{ perfil.telefono || 'No registrado' }} · Correo: {{ perfil.correoContacto || 'No registrado' }}</p>
            <p>Dirección: {{ perfil.direccion || 'No registrada' }} · Zona: {{ perfil.zona || 'No registrada' }}</p>
            <small>Enviado: {{ perfil.presentadoEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</small>
          </div>
          <button class="btn btn-outline" type="button" (click)="alternarEdicion(perfil)"
            [attr.aria-expanded]="perfilEnEdicion === perfil.revisionId" [disabled]="guardandoPerfil">
            {{ perfilEnEdicion === perfil.revisionId ? 'Cerrar edición' : 'Editar perfil y zona' }}
          </button>
          <form *ngIf="perfilEnEdicion === perfil.revisionId" class="profile-edit-form"
            (ngSubmit)="guardarEdicion(perfil)">
            <h3>Editar datos antes de aprobar</h3>
            <label>Nombre completo
              <input [(ngModel)]="ediciones[perfil.revisionId].nombre" [name]="'nombre-' + perfil.revisionId" maxlength="100" required>
            </label>
            <label>Teléfono
              <input [(ngModel)]="ediciones[perfil.revisionId].telefono" [name]="'telefono-' + perfil.revisionId" type="tel" minlength="6" maxlength="20" required>
            </label>
            <label>Correo de contacto
              <input [(ngModel)]="ediciones[perfil.revisionId].correoContacto" [name]="'correo-' + perfil.revisionId" type="email" maxlength="150" required email>
            </label>
            <label>Dirección
              <input [(ngModel)]="ediciones[perfil.revisionId].direccion" [name]="'direccion-' + perfil.revisionId" minlength="5" maxlength="200" required>
            </label>
            <label>Zona de atención
              <select [(ngModel)]="ediciones[perfil.revisionId].zonaId" [name]="'zona-' + perfil.revisionId" required>
                <option value="">Selecciona una zona existente</option>
                <option *ngIf="zonaActualNoDisponible(perfil)" [value]="perfil.zonaId" disabled>{{ perfil.zona }} · no disponible para nuevas asignaciones</option>
                <option *ngFor="let zona of zonas" [value]="zona.id">{{ zona.nombre }}</option>
              </select>
            </label>
            <label>Motivo si se solicitarán correcciones
              <textarea [(ngModel)]="motivosPerfiles[perfil.revisionId]" [name]="'motivo-edicion-' + perfil.revisionId" rows="2" maxlength="1000"></textarea>
            </label>
            <div class="actions">
              <button class="btn btn-outline" type="submit" [disabled]="guardandoPerfil">Guardar cambios</button>
              <button class="btn" type="button" (click)="guardarEdicion(perfil, 'aprobado')" [disabled]="guardandoPerfil">Guardar y aprobar</button>
              <button class="btn btn-outline" type="button" (click)="guardarEdicion(perfil, 'rechazado')" [disabled]="guardandoPerfil">Guardar y solicitar corrección</button>
            </div>
          </form>
          <label *ngIf="perfilEnEdicion !== perfil.revisionId">Motivo si requiere correcciones
            <textarea [(ngModel)]="motivosPerfiles[perfil.revisionId]" [name]="'motivo-perfil-' + perfil.revisionId" rows="2" maxlength="1000"></textarea>
          </label>
          <div class="actions" *ngIf="perfilEnEdicion !== perfil.revisionId">
            <button class="btn" type="button" (click)="resolverPerfil(perfil, 'aprobado')" [disabled]="guardandoPerfil || !perfilCompleto(perfil)">Aprobar perfil</button>
            <button class="btn btn-outline" type="button" (click)="resolverPerfil(perfil, 'rechazado')" [disabled]="guardandoPerfil">Solicitar corrección</button>
          </div>
        </article>
        <p *ngIf="!cargandoPerfiles && perfilesPendientes.length === 0">No hay perfiles pendientes.</p>
      </section>
      <div class="toolbar">
        <label for="documentacion-filtro">Estado</label>
        <select id="documentacion-filtro" name="estadoFiltro" [(ngModel)]="estadoFiltro" (change)="cargar()">
          <option value="pendiente">Pendientes</option>
          <option value="aprobado">Aprobados</option>
          <option value="requiere_informacion">Requieren información</option>
          <option value="rechazado">Rechazados</option>
          <option value="todos">Todos</option>
        </select>
        <button class="btn btn-outline" type="button" (click)="cargar()" [disabled]="cargando">Actualizar</button>
      </div>
      <p *ngIf="cargando" role="status">Consultando documentación…</p>
      <p *ngIf="error" role="alert">{{ error }}</p>
      <p *ngIf="mensaje" role="status">{{ mensaje }}</p>

      <div class="document-list" *ngIf="documentos as lista">
        <p *ngIf="lista.length === 0">No hay documentos para el filtro seleccionado.</p>
        <article class="document-card" *ngFor="let documento of lista">
          <div>
            <strong>Documento #{{ documento.documentoId }} · {{ documento.tipo }}</strong>
            <p>{{ documento.trabajadorNombre }} · ID trabajador {{ documento.trabajadorId }}</p>
            <p>Presentado: {{ documento.presentadoEn | date:'dd/MM/yyyy HH:mm':'-0400' }}</p>
            <p>Referencia del archivo: <code>{{ documento.referenciaArchivo }}</code></p>
            <p>Estado: <strong>{{ etiqueta(documento.resultado) }}</strong></p>
            <p *ngIf="documento.motivoRevision">Última observación: {{ documento.motivoRevision }}</p>
            <p *ngIf="documento.revisadoEn">Revisado: {{ documento.revisadoEn | date:'dd/MM/yyyy HH:mm':'-0400' }} · {{ documento.revisorNombre || 'Administrador' }}</p>
          </div>
          <button type="button" class="btn btn-outline" (click)="seleccionar(documento)" [disabled]="guardando">Revisar</button>
        </article>
      </div>

      <form *ngIf="seleccionado as documento" class="review-form" (ngSubmit)="guardar()">
        <h2>Revisión del documento #{{ documento.documentoId }}</h2>
        <label for="documentacion-resultado">Resultado</label>
        <select id="documentacion-resultado" name="resultado" [(ngModel)]="resultado">
          <option value="aprobado">Aprobado</option>
          <option value="requiere_informacion">Requiere información</option>
          <option value="rechazado">Rechazado</option>
        </select>
        <label for="documentacion-motivo">Motivo o fundamento (obligatorio)</label>
        <textarea id="documentacion-motivo" name="motivo" rows="3" maxlength="2000"
          [(ngModel)]="motivo" required [disabled]="guardando"></textarea>
        <div class="actions">
          <button class="btn" type="submit" [disabled]="guardando || !motivo.trim()">
            {{ guardando ? 'Guardando…' : 'Registrar revisión' }}
          </button>
          <button class="btn btn-outline" type="button" (click)="cancelarSeleccion()" [disabled]="guardando">Cancelar</button>
        </div>
      </form>
      <p class="note">La opción “Requiere información” registra el resultado de revisión. La carga de documentos corregidos depende del flujo de presentación documental del trabajador.</p>
    </section>
  `,
  styles: [`
    .toolbar,.actions{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap;margin:1rem 0}
    .profile-queue{margin:1rem 0 2rem;padding:1rem;border:1px solid var(--line);border-radius:12px;background:#fcf7ee}
    .profile-card{display:grid;gap:.5rem;margin:.8rem 0;padding:1rem;border:1px solid #e6dac9;border-radius:10px;background:white}
    .profile-card p{margin:.3rem 0}
    .profile-card textarea{width:100%;box-sizing:border-box}
    .profile-edit-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(14rem,1fr));gap:.75rem;padding:1rem;border:1px solid var(--line);border-radius:10px;background:#fbf6ed}
    .profile-edit-form h3,.profile-edit-form .actions{grid-column:1/-1}
    .profile-edit-form label{display:grid;gap:.3rem;font-weight:600}
    .profile-edit-form input,.profile-edit-form select{min-width:0;width:100%;box-sizing:border-box;font:inherit;padding:.55rem;border:1px solid #d5c7b4;border-radius:8px;background:white}
    .document-list{display:grid;gap:.8rem;max-width:60rem}
    .document-card{display:flex;justify-content:space-between;gap:1rem;align-items:center;border:1px solid #ddd;border-radius:10px;padding:1rem}
    .document-card p{margin:.35rem 0;overflow-wrap:anywhere}
    .review-form{display:grid;gap:.65rem;max-width:38rem;margin:1.2rem 0;padding:1rem;border:1px solid #bbb;border-radius:10px}
    textarea,select{font:inherit;padding:.55rem;max-width:100%} .note{color:#555;max-width:60rem}
  `],
})
export class DocumentacionTrabajadorComponent implements OnInit, OnDestroy {
  // El panel es quien cambia de modulo: aqui solo avisamos.
  @Output() irAIncidentes = new EventEmitter<void>();

  documentos: DocumentoTrabajador[] | null = null;
  perfilesPendientes: PerfilTrabajadorPendiente[] = [];
  motivosPerfiles: Record<string, string> = {};
  ediciones: Record<string, DatosEdicionPerfil> = {};
  zonas: ZonaPerfil[] = [];
  perfilEnEdicion: string | null = null;
  seleccionado: DocumentoTrabajador | null = null;
  estadoFiltro = 'pendiente';
  resultado: ResultadoDocumento = 'aprobado';
  motivo = '';
  cargando = false;
  guardando = false;
  error = '';
  mensaje = '';
  cargandoPerfiles = false;
  guardandoPerfil = false;
  private operaciones = new Subscription();

  constructor(private readonly api: DocumentacionTrabajadorApiService) {}

  ngOnInit(): void {
    this.cargar();
    this.cargarPerfiles();
    this.operaciones.add(this.api.listarZonas().subscribe(zonas => { this.zonas = zonas || []; }, () => { this.zonas = []; }));
  }
  ngOnDestroy(): void { this.operaciones.unsubscribe(); }

  cargar(): void {
    if (this.cargando || this.guardando) return;
    this.error = ''; this.mensaje = ''; this.cargando = true;
    this.operaciones.add(this.api.listarDocumentos(this.estadoFiltro)
      .pipe(finalize(() => { this.cargando = false; }))
      .subscribe(
        (documentos) => { this.documentos = documentos; },
        (error: HttpErrorResponse) => { this.error = this.mensajeError(error); },
      ));
  }

  cargarPerfiles(): void {
    this.cargandoPerfiles = true;
    this.operaciones.add(this.api.listarPerfilesPendientes().pipe(finalize(() => { this.cargandoPerfiles = false; }))
      .subscribe(perfiles => {
        this.perfilesPendientes = perfiles;
        this.perfilesPendientes.forEach(perfil => {
          if (!this.ediciones[perfil.revisionId]) this.ediciones[perfil.revisionId] = this.copiarPerfil(perfil);
        });
      }, error => { this.error = this.mensajeError(error); }));
  }

  alternarEdicion(perfil: PerfilTrabajadorPendiente): void {
    if (this.perfilEnEdicion === perfil.revisionId) { this.perfilEnEdicion = null; return; }
    this.ediciones[perfil.revisionId] = this.copiarPerfil(perfil);
    this.perfilEnEdicion = perfil.revisionId;
    this.error = '';
  }

  perfilCompleto(perfil: PerfilTrabajadorPendiente): boolean {
    return !!(perfil.nombre && perfil.nombre.trim().length >= 2 && perfil.telefono && perfil.correoContacto
      && perfil.direccion && perfil.direccion.trim().length >= 5 && perfil.zonaId
      && this.zonas.some(zona => zona.id === perfil.zonaId));
  }

  zonaActualNoDisponible(perfil: PerfilTrabajadorPendiente): boolean {
    return !!perfil.zonaId && !this.zonas.some(zona => zona.id === perfil.zonaId);
  }

  guardarEdicion(perfil: PerfilTrabajadorPendiente, decision?: 'aprobado' | 'rechazado'): void {
    const datos = this.ediciones[perfil.revisionId];
    const motivo = (this.motivosPerfiles[perfil.revisionId] || '').trim();
    if (!datos || this.guardandoPerfil) return;
    const correoValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(datos.correoContacto.trim());
    if (datos.nombre.trim().length < 2 || datos.nombre.trim().length > 100
      || !/^[0-9+\-\s()]{6,20}$/.test(datos.telefono.trim()) || !correoValido
      || datos.correoContacto.trim().length > 150 || datos.direccion.trim().length < 5
      || datos.direccion.trim().length > 200 || !this.zonas.some(zona => zona.id === datos.zonaId)) {
      this.error = 'Completa nombre, teléfono, correo, dirección y elige una zona existente antes de guardar o aprobar.';
      return;
    }
    if (decision === 'rechazado' && motivo.length < 10) {
      this.error = 'Escribe al menos 10 caracteres para indicar qué debe corregir el trabajador.';
      return;
    }
    this.guardandoPerfil = true;
    this.error = '';
    this.mensaje = '';
    let operacion = this.api.actualizarPerfilPendiente(perfil.revisionId, datos);
    if (decision) {
      operacion = operacion.pipe(switchMap(actualizado => this.api.resolverPerfil(perfil.revisionId, decision, motivo)
        .pipe(map(() => actualizado))));
    }
    this.operaciones.add(operacion.pipe(finalize(() => { this.guardandoPerfil = false; })).subscribe(
      actualizado => {
        if (decision) {
          this.perfilEnEdicion = null;
          this.mensaje = decision === 'aprobado' ? 'Los cambios se guardaron y el perfil fue aprobado.' : 'Los cambios se guardaron y se solicitó corregir el perfil.';
          this.cargarPerfiles();
          return;
        }
        this.perfilesPendientes = this.perfilesPendientes.map(item => item.revisionId === actualizado.revisionId ? actualizado : item);
        this.ediciones[actualizado.revisionId] = this.copiarPerfil(actualizado);
        this.mensaje = 'Cambios guardados. Puedes aprobar el perfil cuando esté completo y la zona sea válida.';
      }, error => { this.error = this.mensajeError(error); }));
  }

  private copiarPerfil(perfil: PerfilTrabajadorPendiente): DatosEdicionPerfil {
    return {
      nombre: perfil.nombre || '', telefono: perfil.telefono || '', correoContacto: perfil.correoContacto || '',
      direccion: perfil.direccion || '', zonaId: perfil.zonaId || '',
    };
  }

  resolverPerfil(perfil: PerfilTrabajadorPendiente, decision: 'aprobado' | 'rechazado'): void {
    const motivo = (this.motivosPerfiles[perfil.revisionId] || '').trim();
    if (decision === 'rechazado' && motivo.length < 10) {
      this.error = 'Escribe al menos 10 caracteres para indicar qué debe corregir el trabajador.';
      return;
    }
    this.guardandoPerfil = true;
    this.error = '';
    this.operaciones.add(this.api.resolverPerfil(perfil.revisionId, decision, motivo)
      .pipe(finalize(() => { this.guardandoPerfil = false; }))
      .subscribe(() => { this.mensaje = decision === 'aprobado' ? 'Perfil aprobado.' : 'Se solicitó corregir el perfil.'; this.cargarPerfiles(); },
        error => { this.error = this.mensajeError(error); }));
  }

  seleccionar(documento: DocumentoTrabajador): void {
    this.seleccionado = documento;
    this.resultado = 'aprobado';
    this.motivo = '';
    this.error = '';
    this.mensaje = '';
  }

  cancelarSeleccion(): void { this.seleccionado = null; this.motivo = ''; }

  guardar(): void {
    const documento = this.seleccionado;
    const motivo = this.motivo.trim();
    if (!documento || !motivo || this.guardando) return;
    this.guardando = true; this.error = ''; this.mensaje = '';
    this.operaciones.add(this.api.revisarDocumento(documento.documentoId, this.resultado, motivo)
      .pipe(finalize(() => { this.guardando = false; }))
      .subscribe(
        () => {
          this.guardando = false;
          this.mensaje = `La revisión del documento #${documento.documentoId} fue registrada.`;
          this.seleccionado = null; this.motivo = ''; this.cargar();
        },
        (error: HttpErrorResponse) => { this.error = this.mensajeError(error); },
      ));
  }

  etiqueta(resultado: string | null): string {
    if (!resultado) return 'Pendiente';
    if (resultado === 'requiere_informacion') return 'Requiere información';
    return resultado === 'aprobado' ? 'Aprobado' : 'Rechazado';
  }

  private mensajeError(error: HttpErrorResponse): string {
    if (error.status === 401) return 'Inicia sesión para acceder a las funciones administrativas.';
    if (error.status === 403) return 'Tu cuenta no tiene permisos de administrador.';
    const detalle = error.error && error.error.message;
    return typeof detalle === 'string' ? detalle : 'No se pudo completar la revisión documental.';
  }
}
