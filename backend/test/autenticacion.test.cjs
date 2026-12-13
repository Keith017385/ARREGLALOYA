require('reflect-metadata');
const assert = require('node:assert/strict');
const test = require('node:test');
const { hashSync } = require('bcryptjs');
const { HttpStatus, UnauthorizedException } = require('@nestjs/common');

const { AutenticacionService } = require('../dist/SERVICE/usuarios/autenticacion.service');
const { LimiteIntentosSesion } = require('../dist/SERVICE/usuarios/limite-intentos');
const { esIdValido, exigirUsuario } = require('../dist/API/autenticacion/sesion');

const HASH = hashSync('ClaveCorrecta1', 4);

function repositorio(estado = 'activo') {
  const consultas = [];
  return {
    consultas,
    async buscarCuenta(identificador) {
      consultas.push(identificador);
      return identificador === 'ana@correo.com' ? { usuarioId: '7', hashCredencial: HASH } : null;
    },
    async buscarUsuario(usuarioId) {
      return { usuarioId, estado };
    },
  };
}

function estado(error) {
  return error.getStatus();
}

test('inicia sesión con credenciales válidas y normaliza el identificador', async () => {
  const repo = repositorio();
  const servicio = new AutenticacionService(repo);
  assert.deepEqual(await servicio.iniciarSesion('  ANA@correo.com ', 'ClaveCorrecta1', '1.1.1.1'), { usuarioId: '7' });
  assert.deepEqual(repo.consultas, ['ana@correo.com']);
});

test('responde el mismo 401 para contraseña incorrecta, cuenta inexistente y cuenta bloqueada', async () => {
  for (const [repo, identificador, clave] of [
    [repositorio(), 'ana@correo.com', 'otra'],
    [repositorio(), 'nadie@correo.com', 'ClaveCorrecta1'],
    [repositorio('bloqueado'), 'ana@correo.com', 'ClaveCorrecta1'],
  ]) {
    const servicio = new AutenticacionService(repo);
    await assert.rejects(servicio.iniciarSesion(identificador, clave, '1.1.1.1'), error => {
      assert.ok(error instanceof UnauthorizedException);
      assert.equal(error.message, 'Credenciales inválidas');
      return true;
    });
  }
});

test('rechaza datos que no son texto sin consultar la base', async () => {
  const repo = repositorio();
  const servicio = new AutenticacionService(repo);
  for (const [identificador, clave] of [[undefined, 'x'], ['ana@correo.com', 123], ['  ', 'x'], ['ana@correo.com', 'x'.repeat(73)]]) {
    await assert.rejects(servicio.iniciarSesion(identificador, clave), UnauthorizedException);
  }
  assert.equal(repo.consultas.length, 0);
});

test('bloquea la cuenta tras 5 intentos fallidos, aunque luego se use la clave correcta', async () => {
  const servicio = new AutenticacionService(repositorio());
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(servicio.iniciarSesion('ana@correo.com', 'mala', '10.0.0.' + i), UnauthorizedException);
  }
  await assert.rejects(servicio.iniciarSesion('ana@correo.com', 'ClaveCorrecta1', '10.0.0.9'), error => {
    assert.equal(estado(error), HttpStatus.TOO_MANY_REQUESTS);
    return true;
  });
});

test('un inicio correcto reinicia el contador de fallos de la cuenta', async () => {
  const servicio = new AutenticacionService(repositorio());
  for (let i = 0; i < 4; i += 1) {
    await assert.rejects(servicio.iniciarSesion('ana@correo.com', 'mala', '10.1.0.1'), UnauthorizedException);
  }
  await servicio.iniciarSesion('ana@correo.com', 'ClaveCorrecta1', '10.1.0.1');
  await assert.rejects(servicio.iniciarSesion('ana@correo.com', 'mala', '10.1.0.1'), UnauthorizedException);
});

test('el bloqueo vence a los 15 minutos', () => {
  let ahora = 0;
  const limite = new LimiteIntentosSesion(2, 15 * 60000, 15 * 60000, () => ahora);
  limite.registrarFallo(['a']);
  limite.registrarFallo(['a']);
  assert.throws(() => limite.comprobar(['a']), error => estado(error) === HttpStatus.TOO_MANY_REQUESTS);
  ahora = 15 * 60000 + 1;
  assert.doesNotThrow(() => limite.comprobar(['a']));
  limite.registrarFallo(['a']);
  assert.doesNotThrow(() => limite.comprobar(['a']), 'tras vencer, el conteo empieza de nuevo');
});

test('exigirUsuario devuelve 401 sin sesión o con un identificador inválido', () => {
  assert.equal(exigirUsuario({ user: { usuarioId: '42' } }), '42');
  for (const solicitud of [{}, { user: {} }, { user: { usuarioId: '0' } }, { user: { usuarioId: 42 } }, { user: { usuarioId: '9223372036854775808' } }]) {
    assert.throws(() => exigirUsuario(solicitud, 'Inicia sesión'), error => {
      assert.ok(error instanceof UnauthorizedException);
      assert.equal(error.message, 'Inicia sesión');
      return true;
    });
  }
  assert.equal(esIdValido('9223372036854775807'), true);
  assert.equal(esIdValido('01'), false);
});
