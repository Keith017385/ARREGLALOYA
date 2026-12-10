// Ejecutar con Node 14 o posterior: node test/reserva-usabilidad.test.cjs
const assert = require('assert').strict;
const fs = require('fs');
const ts = require('typescript');
const { of, Subject } = require('rxjs');
const { HttpErrorResponse } = require('@angular/common/http');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, experimentalDecorators: true },
    fileName: filename,
  });
  module._compile(outputText, filename);
};

const { etiquetaEstadoReserva, mensajeCancelacion } = require('../src/app/reservas/estado-reserva.ts');
const { CancelacionClienteComponent } = require('../src/app/cancelacion-cliente/cancelacion-cliente.component.ts');
const { CancelacionTrabajadorComponent } = require('../src/app/cancelacion-trabajador/cancelacion-trabajador.component.ts');
const { SolicitudesComponent } = require('../src/app/solicitudes/solicitudes.component.ts');

assert.equal(etiquetaEstadoReserva('pendiente_anticipo'), 'Pendiente de acreditar el anticipo');
assert.equal(etiquetaEstadoReserva('reservada'), 'Reserva confirmada');
assert.equal(etiquetaEstadoReserva('constructor'), 'Estado no disponible');
assert.match(mensajeCancelacion(403), /no tiene permiso/);
assert.match(mensajeCancelacion(409, 'Hay movimientos que deben conciliarse.'), /Administración/);
assert.match(mensajeCancelacion(0), /No pudimos comprobar/);

for (const Componente of [CancelacionClienteComponent, CancelacionTrabajadorComponent]) {
  let envios = 0;
  let confirmacion;
  const vista = { inicioProgramado: '2030-01-01T16:00:00Z' };
  const componente = new Componente({
    consultar: () => of(vista),
    confirmar: () => { envios++; confirmacion = new Subject(); return confirmacion; },
  });
  componente.reservaId = '13';
  componente.ngOnChanges();
  componente.motivo = '  ';
  componente.revisar();
  assert.equal(componente.revisando, false);
  componente.motivo = 'No podré asistir';
  componente.confirmar();
  assert.equal(envios, 0);
  componente.revisar();
  componente.revisando = false; // Volver sin cancelar.
  componente.confirmar();
  assert.equal(envios, 0);
  componente.revisar();
  componente.confirmar();
  componente.confirmar();
  assert.equal(envios, 1);
  confirmacion.error(new HttpErrorResponse({ status: 409 }));
  assert.equal(componente.vista, null);
  assert.equal(componente.revisando, false);
  assert.equal(componente.motivo, 'No podré asistir');
  assert.match(componente.error, /Vuelve a consultarla/);
  componente.confirmar();
  assert.equal(envios, 1);
  componente.cargar();
  componente.revisar();
  componente.confirmar();
  confirmacion.next({ cancelacionId: '5' });
  confirmacion.complete();
  assert.equal(componente.confirmada.cancelacionId, '5');
  assert.equal(componente.guardando, false);
  componente.ngOnDestroy();
}

const resumen = { reservaId: null, estado: null };
const guardado = new Subject();
let posts = 0;
const solicitudes = new SolicitudesComponent({
  get: () => of(resumen),
  post: () => { posts++; return guardado; },
}, {});
solicitudes.crearReserva('2035-01-01T10:00');
assert.equal(posts, 0);
solicitudes.consultarReserva('12');
solicitudes.crearReserva('2000-01-01T10:00');
assert.match(solicitudes.errorReserva, /futuras/);
solicitudes.crearReserva('2035-01-01T10:00');
solicitudes.crearReserva('2035-01-01T10:00');
assert.equal(posts, 1);
guardado.error(new HttpErrorResponse({ status: 0 }));
assert.equal(solicitudes.reservaInicial, null);
assert.match(solicitudes.errorReserva, /comprobar su estado/);
solicitudes.crearReserva('2035-01-01T10:00');
assert.equal(posts, 1);
solicitudes.inicioReserva = '2035-01-01T10:00';
solicitudes.consultarReserva('17');
assert.equal(solicitudes.inicioReserva, '');
console.log('Usabilidad de reservas: verificadas las dos cancelaciones, consulta, fecha, doble envío y recuperación.');

if (typeof global.FormData === 'undefined') {
  global.FormData = class {
    constructor() { this.campos = new Map(); }
    append(nombre, valor) { this.campos.set(nombre, valor); }
    get(nombre) { return this.campos.get(nombre); }
  };
}
const { ProcesoAnticipoComponent } = require('../src/app/anticipo/proceso-anticipo.component.ts');
const { throwError } = require('rxjs');
const anticipo = {
  reservaId: '13', estadoReserva: 'pendiente_anticipo', importe: '75.00', pagoAcreditado: false,
  instrucciones: { configurado: true }, declaracion: null,
};
const pendiente = { ...anticipo, declaracion: { estado: 'pendiente' } };
let consulta = of(anticipo);
let respuesta;
let declaraciones = 0;
const avance = new ProcesoAnticipoComponent({
  get: () => consulta,
  post: (url, cuerpo) => { assert.match(url, /anticipo\/declaraciones$/); assert.equal(cuerpo.get('referencia'), 'REF-FICTICIA'); declaraciones++; respuesta = new Subject(); return respuesta; },
});
avance.reservaId = '13';
avance.ngOnChanges({ reservaId: true });
assert.match(avance.siguientePaso(), /Te toca declarar/);
avance.referencia = 'REF-FICTICIA';
avance.fechaTransferencia = '2026-12-07T14:00';
avance.enviar();
avance.enviar();
assert.equal(declaraciones, 1);
respuesta.error(new HttpErrorResponse({ status: 0 }));
assert.equal(avance.requiereConsulta, true);
assert.match(avance.error, /conservaron/);
avance.enviar();
consulta = throwError(new HttpErrorResponse({ status: 0 }));
avance.cargar();
assert.equal(avance.requiereConsulta, true);
avance.enviar();
assert.equal(declaraciones, 1);
consulta = of(pendiente);
avance.cargar();
assert.equal(avance.requiereConsulta, false);
assert.match(avance.siguientePaso(), /Administración verificar/);
avance.enviar();
assert.equal(declaraciones, 1);

// Si el servidor confirma que no aparece una declaración, no se reenvía automáticamente.
consulta = of(anticipo);
avance.cargar();
avance.enviar();
respuesta.error(new HttpErrorResponse({ status: 409 }));
assert.equal(avance.requiereConsulta, true);
avance.cargar();
assert.equal(declaraciones, 2);
assert.match(avance.mensaje, /misma transferencia/);
assert.equal(avance.referencia, 'REF-FICTICIA');
avance.enviar();
assert.equal(declaraciones, 3);
respuesta.next(pendiente);
respuesta.complete();
assert.match(avance.mensaje, /aún no está confirmada/);
consulta = of({ ...pendiente, estadoReserva: 'cancelada' });
avance.cargar();
assert.equal(avance.tituloEstadoAnticipo(), 'Reserva cancelada');
assert.equal(avance.siguientePaso(), '');
avance.enviar();
assert.equal(declaraciones, 3);
avance.ngOnDestroy();

// Una respuesta antigua no puede sobrescribir la vista de otra reserva.
const anterior = new Subject();
const siguiente = new Subject();
const navegacion = new ProcesoAnticipoComponent({
  get: url => url.includes('/13/') ? anterior : siguiente,
});
navegacion.reservaId = '13';
navegacion.ngOnChanges({ reservaId: true });
navegacion.referencia = 'NO COMPARTIR';
navegacion.reservaId = '25';
navegacion.ngOnChanges({ reservaId: true });
siguiente.next({ ...anticipo, reservaId: '25' });
anterior.next(anticipo);
assert.equal(navegacion.proceso.reservaId, '25');
assert.equal(navegacion.referencia, '');
navegacion.ngOnDestroy();

for (const Cancelacion of [CancelacionClienteComponent, CancelacionTrabajadorComponent]) {
  const c = new Cancelacion({ consultar: () => of({}) });
  c.reservaId = '13';
  c.ngOnChanges();
  c.motivo = 'Motivo de prueba';
  c.revisar();
  let enfocados = 0;
  c.botonVolver = { nativeElement: { focus: () => enfocados++ } };
  c.guardando = true;
  c.volverSinCancelar();
  assert.equal(c.revisando, true);
  c.guardando = false;
  c.volverSinCancelar();
  assert.equal(c.revisando, false);
  c.campoMotivo = { nativeElement: { focus: () => enfocados++ } };
  assert.equal(enfocados, 2);
}

const carga = new Subject();
const lista = new SolicitudesComponent({ get: () => carga }, {});
lista.cargar();
assert.equal(lista.cargandoSolicitudes, true);
carga.error(new HttpErrorResponse({ status: 0 }));
assert.equal(lista.cargandoSolicitudes, false);
assert.match(lista.errorSolicitudes, /volver a consultar/);
assert.equal(lista.etiquetaSolicitud('publicada'), 'Solicitud publicada');
console.log('Anticipo y solicitudes: comprobación antes del reenvío, estados reales, borrador intacto y foco de cancelación.');
