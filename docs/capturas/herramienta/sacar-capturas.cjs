const h = require('./capturas.cjs');
const fs = require('fs');

const SALIDA = process.argv[2];
// La clave de las cuentas de prueba no se guarda en el repositorio: se pasa
// por el entorno.  PRUEBA_CLAVE=... node sacar-capturas.cjs docs/capturas
const CLAVE = process.env.PRUEBA_CLAVE;
if (!CLAVE) {
  console.error('Falta PRUEBA_CLAVE, la clave de las cuentas de prueba.');
  process.exit(1);
}
fs.mkdirSync(SALIDA, { recursive: true });

const IR = v => `(() => {
  const c = ng.getComponent(document.querySelector('app-root'));
  if (!c) return 'SIN_COMPONENTE';
  try { c.navegar(${JSON.stringify(v)}); } catch (e) { c.vista = ${JSON.stringify(v)}; }
  ng.applyChanges(c);
  return c.vista;
})()`;

const GUION = [
  { rol: 'cliente', correo: 'mel@arreglalo.test',   pantallas: [
      { v: 'inicio',          n: '11-1-inicio' },
      { v: 'inicio',          n: '11-1-inicio-movil', ancho: 390, alto: 844 },
      { v: 'trabajadores',    n: '11-1-catalogo-trabajadores' },
      { v: 'mi-cuenta',       n: '11-2-perfil-cliente' },
      { v: 'solicitud',       n: '11-3-solicitud-cliente' },
      { v: 'mis-anticipos',   n: '11-4-anticipos-cliente' },
      { v: 'mis-devoluciones',n: '11-6-devoluciones-cliente' },
      { v: 'centro-ayuda',    n: '11-6-centro-de-ayuda' },
  ]},
  { rol: 'trabajador', correo: 'melt@arreglalo.test', pantallas: [
      { v: 'panel-trabajador',       n: '11-9-panel-trabajador' },
      { v: 'solicitudes-trabajador', n: '11-3-solicitudes-trabajador' },
      { v: 'mis-servicios',          n: '11-9-mis-servicios' },
      { v: 'documentos-trabajador',  n: '11-2-documentos-trabajador' },
      { v: 'cuenta-trabajador',      n: '11-9-cuenta-trabajador' },
      { v: 'desembolso-trabajador',  n: '11-5-desembolso-trabajador' },
  ]},
  { rol: 'administrador', correo: 'admin@arreglalo.test', pantallas: [
      { v: 'panel-administracion',  n: '11-7-panel-administracion', ancho: 1920 },
      { v: 'verificar-anticipos',   n: '11-7-verificar-anticipos', ancho: 1920 },
      { v: 'documentacion-trabajador', n: '11-7-verificacion-documentos', ancho: 1920 },
      { v: 'moderacion-opiniones',  n: '11-7-moderacion-opiniones', ancho: 1920, prep: `(() => {
          const c = ng.getComponent(document.querySelector('app-moderacion-opiniones'));
          if (!c) return 'sin componente';
          c.cargar('resuelto'); ng.applyChanges(c); return 'ok';
        })()` },
      { v: 'gestion-reclamos',      n: '11-7-gestion-reclamos', ancho: 1920 },
      { v: 'incidentes',            n: '11-7-incidentes-sanciones', ancho: 1920 },
      { v: 'gestion-devoluciones',  n: '11-6-gestion-devoluciones', ancho: 1920 },
      { v: 'aprobacion-desembolsos',n: '11-7-aprobacion-desembolsos', ancho: 1920 },
  ]},
  { rol: 'superadministrador', correo: 'super@arreglalo.test', pantallas: [
      { v: 'panel-superadministracion', n: '11-8-panel-superadministracion', ancho: 1920 },
      { v: 'candidatos-asistencia',     n: '11-8-casos-escalados', ancho: 1920 },
      { v: 'revisiones-asistencia',     n: '11-8-revision-asistencia', ancho: 1920 },
  ]},
];

(async () => {
  const chrome = await h.iniciarChrome();
  let hechas = 0, fallos = [];
  try {
    for (const paso of GUION) {
      console.log(`\n== ${paso.rol} (${paso.correo})`);
      const s = await h.conectar();
      const galleta = await h.sesionDe(paso.correo, CLAVE);
      await s.enviar('Network.setCookie', { name: 'arreglalo.sid', value: galleta,
        domain: '127.0.0.1', path: '/', httpOnly: true });
      const carga = s.cargar();
      await s.enviar('Page.navigate', { url: h.APP });
      await carga; await h.dormir(3500);

      for (const p of paso.pantallas) {
        const quedo = await s.evaluar(IR(p.v));
        if (quedo !== p.v) { fallos.push(`${p.n}: pidio ${p.v}, quedo en ${quedo}`); }
        await h.dormir(1500);
        if (p.prep) { await s.evaluar(p.prep); await h.dormir(1200); }
        for (let i = 0; i < 18; i++) {
          const ocupado = await s.evaluar(`(() => {
            // La navegacion se hace fuera de la zona de Angular, asi que la
            // deteccion de cambios no corre sola: la forzamos en cada vuelta.
            for (const el of document.querySelectorAll('app-root, [class*=ng-], app-root *')) {
              try { const c = ng.getComponent(el); if (c) ng.applyChanges(c); } catch (e) {}
            }
            return /Procesando|Cargando/.test(document.body.innerText);
          })()`);
          if (!ocupado) break;
          await h.dormir(600);
        }
        await h.dormir(900);
        await h.capturar(s, p.n, p.ancho || 1600, p.alto || 900);
        hechas++;
      }
      s.ws.close();
    }
  } finally { chrome.kill(); fs.rmSync(h.PERFIL, { recursive: true, force: true }); }
  console.log(`\n${hechas} capturas en ${SALIDA}`);
  if (fallos.length) { console.log('\nVistas que no se abrieron:'); fallos.forEach(f => console.log('  - ' + f)); }
})().catch(e => { console.error('FALLO:', e.message); process.exit(1); });
