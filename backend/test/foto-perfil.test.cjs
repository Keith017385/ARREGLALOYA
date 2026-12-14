const test = require('node:test');
const assert = require('node:assert/strict');
const { fotoObligatoria, ROLES_CON_FOTO_OBLIGATORIA } = require('../dist/CORE/foto-perfil');
const { FotoPerfilService } = require('../dist/SERVICE/foto-perfil.service');
const { PostgresFotoPerfilRepository } = require('../dist/INFRASTRUCTURE/postgres-foto-perfil.repository');

const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(40, 3)]);
const archivo = { originalname: 'yo.png', mimetype: 'image/png', buffer: PNG };

test('la foto solo es obligatoria para quien resuelve casos', () => {
  assert.deepEqual([...ROLES_CON_FOTO_OBLIGATORIA], ['administrador', 'superadministrador']);
  assert.equal(fotoObligatoria(['administrador']), true);
  assert.equal(fotoObligatoria(['superadministrador']), true);
  assert.equal(fotoObligatoria(['cliente']), false);
  assert.equal(fotoObligatoria(['trabajador']), false);
  assert.equal(fotoObligatoria(['cliente', 'trabajador']), false);
  assert.equal(fotoObligatoria([]), false);
  // Quien además administra sí la necesita.
  assert.equal(fotoObligatoria(['cliente', 'administrador']), true);
});

test('un cliente puede quitar su foto', async () => {
  const quitadas = [];
  const servicio = new FotoPerfilService({
    async estado() { return { tieneFoto: true, obligatoria: false, cargadaEn: new Date(0) }; },
    async quitar(id) { quitadas.push(id); return { tieneFoto: false, obligatoria: false, cargadaEn: null }; },
  });
  assert.deepEqual(await servicio.quitar('39'), { tieneFoto: false, obligatoria: false, cargadaEn: null });
  assert.deepEqual(quitadas, ['39']);
});

test('a administración no se le deja el perfil sin foto', async () => {
  let intentos = 0;
  const servicio = new FotoPerfilService({
    async estado() { return { tieneFoto: true, obligatoria: true, cargadaEn: new Date(0) }; },
    async quitar() { intentos += 1; return null; },
  });
  await assert.rejects(() => servicio.quitar('43'), /exige una foto/);
  assert.equal(intentos, 0, 'no debe llegar a la base');
});

test('reemplazar sí se puede aunque sea obligatoria', async () => {
  const guardadas = [];
  const servicio = new FotoPerfilService({
    async estado() { return { tieneFoto: true, obligatoria: true, cargadaEn: null }; },
    async guardar(id, imagen) { guardadas.push([id, imagen.mimeType]); return { tieneFoto: true, obligatoria: true, cargadaEn: new Date(0) }; },
  });
  const estado = await servicio.guardar('43', archivo);
  assert.equal(estado.tieneFoto, true);
  assert.deepEqual(guardadas, [['43', 'image/png']]);
});

test('la foto pasa por la misma regla de imagen que el QR', async () => {
  const servicio = new FotoPerfilService({ async guardar() { return null; } });
  await assert.rejects(() => servicio.guardar('39', { ...archivo, buffer: Buffer.from('%PDF-1.7 relleno') }), /PNG o JPG/);
  await assert.rejects(() => servicio.guardar('39', { ...archivo, buffer: Buffer.alloc(5 * 1024 * 1024 + 1) }), /5 MB/);
});

test('el repositorio trae los roles y deja la regla en CORE', async () => {
  const repositorio = new PostgresFotoPerfilRepository({ pool: {
    async query(sql, valores) {
      assert.match(sql, /ARRAY\(SELECT r\.codigo/);
      assert.equal(valores[0], '43');
      return { rows: [{ tieneFoto: false, cargadaEn: null, roles: ['cliente', 'administrador'] }] };
    }
  }});
  assert.deepEqual(await repositorio.estado('43'),
    { tieneFoto: false, obligatoria: true, cargadaEn: null });
});

test('sin la migración aplicada el perfil abre sin foto en vez de caerse', async () => {
  const repositorio = new PostgresFotoPerfilRepository({ pool: {
    async query() { throw Object.assign(new Error('no existe la columna foto_imagen'), { code: '42703' }); }
  }});
  assert.equal(await repositorio.estado('39'), null);
  assert.equal(await repositorio.leer('39'), null);
  // Y el caso de uso lo traduce a "no tiene foto".
  const servicio = new FotoPerfilService(repositorio);
  assert.deepEqual(await servicio.estado('39'), { tieneFoto: false, obligatoria: false, cargadaEn: null });
});

test('una base caída no filtra el error de PostgreSQL', async () => {
  const repositorio = new PostgresFotoPerfilRepository({ pool: {
    async query() { throw Object.assign(new Error('connection refused'), { code: '08006' }); }
  }});
  await assert.rejects(() => repositorio.estado('39'), error => {
    assert.equal(error.status, 503);
    assert.doesNotMatch(error.message, /connection refused/);
    return true;
  });
});

test('sin perfil en la base no se inventa un estado al escribir', async () => {
  const repositorio = new PostgresFotoPerfilRepository({ pool: {
    async query() { return { rowCount: 0, rows: [] }; }
  }});
  assert.equal(await repositorio.guardar('999', { nombreArchivo: 'yo.png', mimeType: 'image/png', contenido: PNG }), null);
  assert.equal(await repositorio.quitar('999'), null);
});
