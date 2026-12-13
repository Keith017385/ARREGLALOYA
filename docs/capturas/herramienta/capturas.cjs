/* Captura las pantallas de ArreglaloYA con Chrome por el protocolo DevTools. */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PERFIL = process.env.TEMP + '\\chrome-capturas-arreglalo';
const APP = 'http://127.0.0.1:4200/';
const API = 'http://127.0.0.1:3000/api';
const SALIDA = process.argv[2];
const PUERTO = 9222;

const dormir = ms => new Promise(r => setTimeout(r, ms));

async function iniciarChrome() {
  fs.rmSync(PERFIL, { recursive: true, force: true });
  const p = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PUERTO,
    '--user-data-dir=' + PERFIL,
    '--window-size=1600,900', 'about:blank',
  ], { stdio: 'ignore', detached: false });
  for (let i = 0; i < 40; i++) {
    try { await (await fetch(`http://127.0.0.1:${PUERTO}/json/version`)).json(); return p; }
    catch { await dormir(500); }
  }
  throw new Error('Chrome no abrio el puerto de depuracion');
}

class Sesion {
  constructor(ws) { this.ws = ws; this.id = 0; this.pend = new Map(); this.esperaCarga = null;
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.id && this.pend.has(m.id)) {
        const { ok, mal } = this.pend.get(m.id); this.pend.delete(m.id);
        m.error ? mal(new Error(m.error.message)) : ok(m.result);
      }
      if (m.method === 'Page.loadEventFired' && this.esperaCarga) { this.esperaCarga(); this.esperaCarga = null; }
    });
  }
  enviar(method, params = {}) {
    const id = ++this.id;
    return new Promise((ok, mal) => { this.pend.set(id, { ok, mal });
      this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async evaluar(expr) {
    const r = await this.enviar('Runtime.evaluate',
      { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  }
  cargar() { return new Promise(ok => { this.esperaCarga = ok; }); }
}

async function conectar() {
  const r = await (await fetch(`http://127.0.0.1:${PUERTO}/json/new?${encodeURIComponent('about:blank')}`,
    { method: 'PUT' })).json();
  const ws = new WebSocket(r.webSocketDebuggerUrl);
  await new Promise((ok, mal) => { ws.addEventListener('open', ok); ws.addEventListener('error', mal); });
  const s = new Sesion(ws);
  await s.enviar('Page.enable'); await s.enviar('Runtime.enable'); await s.enviar('Network.enable');
  return s;
}

async function sesionDe(correo, clave) {
  const r = await fetch(API + '/usuarios/sesion', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identificadorAcceso: correo, contrasena: clave }),
  });
  if (!r.ok) throw new Error(`login ${correo}: HTTP ${r.status}`);
  const bruto = r.headers.getSetCookie ? r.headers.getSetCookie()[0] : r.headers.get('set-cookie');
  return bruto.split(';')[0].split('=').slice(1).join('=');
}

async function capturar(s, nombre, ancho = 1600, alto = 900) {
  await s.enviar('Emulation.setDeviceMetricsOverride',
    { width: ancho, height: alto, deviceScaleFactor: 2, mobile: ancho < 500 });
  await dormir(700);
  const alturaReal = await s.evaluar('document.documentElement.scrollHeight');
  const r = await s.enviar('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: ancho, height: Math.min(alturaReal, 2600), scale: 1 },
  });
  const destino = path.join(SALIDA, nombre + '.png');
  fs.writeFileSync(destino, Buffer.from(r.data, 'base64'));
  const kb = (fs.statSync(destino).size / 1024).toFixed(0);
  console.log(`   ${nombre}.png  ${ancho}x${Math.min(alturaReal, 2600)}  ${kb} KB`);
}

/* Pulsa el primer elemento cuyo texto visible coincide. */
const PULSAR = texto => `(() => {
  const t = ${JSON.stringify(texto)}.toLowerCase();
  const nodos = [...document.querySelectorAll('button,a,[role=button],li,.nav-item,.tab')];
  const e = nodos.find(n => (n.innerText||'').trim().toLowerCase() === t)
         || nodos.find(n => (n.innerText||'').trim().toLowerCase().includes(t));
  if (!e) return 'NO_ENCONTRADO';
  e.click(); return 'OK';
})()`;

module.exports = { iniciarChrome, conectar, sesionDe, capturar, PULSAR, dormir, APP, PERFIL };
