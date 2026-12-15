import { MultasComponent } from './multas.component';
import { NotificacionesComponent } from './notificaciones/notificaciones.component';
import { ModeracionOpinionesComponent } from './moderacion-opiniones.component';
import { HttpClientModule } from '@angular/common/http';
import { NgModule } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BrowserModule } from '@angular/platform-browser';
import { CancelacionRevisionComponent } from './anticipo/cancelacion-revision.component';
import { Portada3dModule } from './portada-3d/portada-3d.module';
import { BajaComponent } from './baja.component';
import { AppComponent } from './app.component';
import { PagoFinalModule } from './pago-final/pago-final.module';
import { CalificacionOpinionModule } from './calificacion-opinion/calificacion-opinion.module';
import { ReclamoFormalModule } from './reclamo-formal/reclamo-formal.module';
import { DeclaracionAsistenciaModule } from './declaracion-asistencia/declaracion-asistencia.module';
import { CancelacionClienteModule } from './cancelacion-cliente/cancelacion-cliente.module';
import { RevisionDiscrepanciasPagoModule } from './revision-discrepancias-pago/revision-discrepancias-pago.module';
import { IncidentesSancionesModule } from './incidentes-sanciones/incidentes-sanciones.module';
import { CandidatosAsistenciaModule } from './casos-escalados/candidatos-asistencia.module';
import { RespuestaOpinionModule } from './respuesta-opinion/respuesta-opinion.module';
import { FinalizacionServicioModule } from './finalizacion-servicio/finalizacion-servicio.module';
import { ModificacionPrecioConectadaComponent } from './modificacion-precio/modificacion-precio-conectada.component';

import { PerfilTrabajadorComponent } from './trabajadores/perfil-trabajador.component';
import { ServiciosTrabajadorComponent } from './trabajadores/servicios-trabajador.component';
import { DocumentosTrabajadorComponent } from './trabajadores/documentos-trabajador.component';
import { SolicitudesTrabajadorComponent } from './trabajadores/solicitudes-trabajador.component';
import { CuentaTrabajadorComponent } from './trabajadores/cuenta-trabajador.component';
import { CancelacionTrabajadorModule } from './cancelacion-trabajador/cancelacion-trabajador.module';
import { DocumentacionTrabajadorModule } from './documentacion-trabajador/documentacion-trabajador.module';
import { GestionReclamosModule } from './gestion-reclamos/gestion-reclamos.module';
import { AprobacionDesembolsosModule } from './aprobacion-desembolsos/aprobacion-desembolsos.module';
import { ApelacionSancionModule } from './apelacion-sancion/apelacion-sancion.module';
import { ProcesoAnticipoComponent } from './anticipo/proceso-anticipo.component';
import { AdministracionAnticiposComponent } from './anticipo/administracion-anticipos.component';
import { MisAnticiposComponent } from './anticipo/mis-anticipos.component';

import { SolicitudesComponent } from './solicitudes/solicitudes.component';
import { CuentaTransferenciaModule } from './cuenta-transferencia/cuenta-transferencia.module';
import { AltaAdministradoresModule } from './alta-administradores/alta-administradores.module';
import { FotoPerfilModule } from './foto-perfil/foto-perfil.module';
import { CompartidoModule } from './compartido/compartido.module';

import { DesembolsoTrabajadorComponent } from './trabajadores/desembolso-trabajador.component';
import { SoporteClienteModule } from './soporte/soporte-cliente.module';
import { DevolucionesComponent } from './devoluciones/devoluciones.component';

@NgModule({
  declarations: [BajaComponent, MultasComponent, NotificacionesComponent, ModeracionOpinionesComponent, AppComponent, CancelacionRevisionComponent, DevolucionesComponent, DesembolsoTrabajadorComponent, SolicitudesComponent, ModificacionPrecioConectadaComponent, PerfilTrabajadorComponent, ServiciosTrabajadorComponent, DocumentosTrabajadorComponent, SolicitudesTrabajadorComponent, CuentaTrabajadorComponent, ProcesoAnticipoComponent, AdministracionAnticiposComponent, MisAnticiposComponent],
  imports: [
    BrowserModule,
    FormsModule,
    CompartidoModule,
    CuentaTransferenciaModule,
    AltaAdministradoresModule,
    FotoPerfilModule,
    Portada3dModule,
    CancelacionTrabajadorModule,
    DocumentacionTrabajadorModule,
    GestionReclamosModule,
    AprobacionDesembolsosModule,
    ApelacionSancionModule,
    HttpClientModule,
    FinalizacionServicioModule,
    PagoFinalModule,
    CalificacionOpinionModule,
    ReclamoFormalModule,
    DeclaracionAsistenciaModule,
    CancelacionClienteModule,
    RevisionDiscrepanciasPagoModule,
    IncidentesSancionesModule,
    CandidatosAsistenciaModule,
    RespuestaOpinionModule,
    SoporteClienteModule,
  ],
  bootstrap: [AppComponent],
})
export class AppModule {}
