const test = require('node:test');
const assert = require('node:assert/strict');
const { AltaAdministradorService } = require('../dist/SERVICE/alta-administrador.service');

// Repositorio falso: guarda lo que le llega y responde lo que se le diga sobre
// el permiso, para no depender de PostgreSQL.
function repoFalso({ autorizado = true, fallo = null } = {}) {
  const visto = [];
  return {
    visto,
    crear: async (actorId, datos) => {
      visto.push({ actorId, datos });
      if (fallo) throw fallo;
      if (!autorizado) return null;
      return {
        usuarioId: '77',
        nombre: datos.nombre,
        identificadorAcceso: datos.identificadorAcceso,
        creadoEn: new Date('2026-12-15T12:00:00Z'),
      };
    },
    listar: async () => (autorizado ? [] : null),
  };
}

const valido = {
  nombre: '  Ana Pérez  ',
  identificadorAcceso: '  Ana.Perez@UCB.edu.bo ',
  contrasena: 'contrasena-larga',
};

test('el alta recorta el nombre y pasa el correo a minusculas', async () => {
  const repo = repoFalso();
  const creado = await new AltaAdministradorService(repo).crear('50', valido);

  assert.equal(creado.nombre, 'Ana Pérez');
  assert.equal(creado.identificadorAcceso, 'ana.perez@ucb.edu.bo');
  assert.equal(repo.visto[0].actorId, '50');
  // La contrasena nunca viaja en claro al repositorio, ni vuelve al cliente.
  assert.equal(repo.visto[0].datos.contrasena, undefined);
  assert.match(repo.visto[0].datos.hashCredencial, /^\$2[aby]\$/);
  assert.equal(creado.hashCredencial, undefined);
  assert.equal(creado.contrasena, undefined);
});

test('sin ser superadministrador no se crea nada y el caso de uso avisa con null', async () => {
  const servicio = new AltaAdministradorService(repoFalso({ autorizado: false }));
  assert.equal(await servicio.crear('39', valido), null);
  assert.equal(await servicio.listar('39'), null);
});

test('una cuenta administrativa no nace con datos mas flojos que una de cliente', async () => {
  const servicio = new AltaAdministradorService(repoFalso());

  const malos = [
    undefined,
    null,
    {},
    { ...valido, nombre: 'A' },
    { ...valido, nombre: 'x'.repeat(101) },
    { ...valido, identificadorAcceso: 'sin-arroba' },
    { ...valido, identificadorAcceso: 'a@b.c'.padEnd(151, 'x') },
    { ...valido, contrasena: 'corta' },
    { ...valido, contrasena: 'x'.repeat(73) },
    { ...valido, nombre: 42 },
    { ...valido, telefono: 'no-es-telefono' },
    { ...valido, correoContacto: 'tampoco' },
  ];

  for (const entrada of malos) {
    await assert.rejects(
      () => servicio.crear('50', entrada),
      /Completa|nombre|correo|contraseña|teléfono/i,
      'deberia rechazar ' + JSON.stringify(entrada),
    );
  }
});

test('el telefono y el correo de contacto son opcionales y quedan en null', async () => {
  const repo = repoFalso();
  await new AltaAdministradorService(repo).crear('50', valido);
  assert.equal(repo.visto[0].datos.telefono, null);
  assert.equal(repo.visto[0].datos.correoContacto, null);
});

test('un correo de acceso repetido se traduce a conflicto, sin filtrar el detalle de la base', async () => {
  const duplicado = Object.assign(new Error('duplicate key'), { code: '23505' });
  const servicio = new AltaAdministradorService(repoFalso({ fallo: duplicado }));

  await assert.rejects(() => servicio.crear('50', valido), (error) => {
    assert.equal(error.status, 409);
    assert.match(error.message, /Ya existe una cuenta/);
    assert.doesNotMatch(error.message, /duplicate key|identificador_acceso/);
    return true;
  });
});

test('cualquier otro fallo de la base no se disfraza de conflicto', async () => {
  const caida = Object.assign(new Error('connection terminated'), { code: '57P01' });
  const servicio = new AltaAdministradorService(repoFalso({ fallo: caida }));
  await assert.rejects(() => servicio.crear('50', valido), /connection terminated/);
});
