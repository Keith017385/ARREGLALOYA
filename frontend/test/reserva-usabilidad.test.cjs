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
