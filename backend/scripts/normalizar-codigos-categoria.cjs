#!/usr/bin/env node
/**
 * Quita los codigos de demostracion que quedaron en arreglalo.categoria.
 *
 * Las categorias de la base desplegada no salen de ninguna migracion: ningun
 * archivo de database/ las inserta, asi que se metieron a mano y alguna se
 * quedo con un codigo de la epoca de pruebas, como DEMO_PLOM en Plomeria,
 * mientras las demas usan el nombre en minusculas y sin tildes.
 *
 * El codigo no se muestra en la interfaz, pero si en la respuesta de la API y
 * en cualquier consulta a la base, y en el proyecto no debe quedar nada de
 * demostracion.
 *
 * Existe como script porque el servidor esta inyectado en la red virtual y no
 * se alcanza desde fuera: la unica forma de tocarlo es ejecutarlo desde el
 * propio App Service, igual que migrar.cjs y comprobar-escala.cjs.
 *
 * La conexion sale del entorno (PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD,
 * PGSSLMODE). Aqui no hay ninguna credencial escrita, y no se imprime ninguna.
 *
 * Uso:  node scripts/normalizar-codigos-categoria.cjs [--comprobar]
 *       --comprobar  no cambia nada, solo dice que haria.
 *
 * Es repetible: si ya no queda ningun codigo de demostracion, no toca nada y
 * sale con 0.
 */

const fs = require('fs');
const path = require('path');

// En local la conexion sale de backend/.env. Se busca primero donde se ejecuto
// el comando y luego junto al propio script, para que de igual llamarlo desde
// backend/ o desde la raiz. En el App Service no hay ningun .env y esto no hace
// nada: ahi mandan las variables de la aplicacion.
for (const candidata of [
  path.join(process.cwd(), '.env'),
  path.join(__dirname, '..', '.env'),
]) {
  if (fs.existsSync(candidata)) {
    require('dotenv').config({ path: candidata });
    break;
  }
}

const { Client } = require('pg');

// Lo que delata un codigo de la epoca de pruebas.
const SOSPECHOSOS = /(^|[_-])(demo|prueba|pruebas|test|cu\d+)([_-]|$)/i;

function configuracion() {
  const faltan = ['PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'].filter(
    (v) => !process.env[v],
  );
  if (faltan.length) {
    throw new Error('Faltan variables de entorno: ' + faltan.join(', '));
  }
  // No se fija host, usuario, contrasena ni ssl: pg los lee del entorno, igual
  // que hace DbService con el pool de la aplicacion.
  return { connectionTimeoutMillis: 5000 };
}

// El criterio es el de las categorias que ya estaban bien: nombre en minusculas,
// sin tildes, y lo que no sea letra o numero se cae.
function codigoDesdeNombre(nombre) {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 40);
}

async function principal() {
  const soloComprobar = process.argv.includes('--comprobar');
  const cliente = new Client(configuracion());
  await cliente.connect();
  console.log(
    'Conectado a ' + process.env.PGDATABASE + ' en ' + process.env.PGHOST + '\n',
  );

  try {
    const { rows } = await cliente.query(
      'SELECT id, codigo, nombre FROM arreglalo.categoria ORDER BY id',
    );

    console.log('Categorias en la base:');
    for (const f of rows) {
      const marca = SOSPECHOSOS.test(f.codigo) ? '  <- de demostracion' : '';
      console.log('  ' + String(f.id).padEnd(5) + f.codigo.padEnd(26) + f.nombre + marca);
    }

    const ocupados = new Set(rows.map((f) => f.codigo.toLowerCase()));
    const porArreglar = [];

    for (const f of rows.filter((x) => SOSPECHOSOS.test(x.codigo))) {
      const nuevo = codigoDesdeNombre(f.nombre);
      if (!nuevo) {
        console.log('\n  ' + f.codigo + ': el nombre no da un codigo util, lo dejo.');
        continue;
      }
      if (ocupados.has(nuevo) && nuevo !== f.codigo.toLowerCase()) {
        console.log('\n  ' + f.codigo + ' -> ' + nuevo + ' ya esta ocupado, lo dejo.');
        continue;
      }
      ocupados.add(nuevo);
      porArreglar.push({ id: f.id, viejo: f.codigo, nuevo });
    }

    if (!porArreglar.length) {
      console.log('\nNo queda ningun codigo de demostracion.');
      return;
    }

    console.log('');
    for (const c of porArreglar) {
      if (soloComprobar) {
        console.log('  cambiaria ' + c.viejo + ' por ' + c.nuevo);
        continue;
      }
      // Una transaccion por fila: si una choca con algo, las demas ya quedaron.
      await cliente.query('BEGIN');
      try {
        await cliente.query(
          'UPDATE arreglalo.categoria SET codigo = $1 WHERE id = $2',
          [c.nuevo, c.id],
        );
        await cliente.query('COMMIT');
        console.log('  ' + c.viejo + ' -> ' + c.nuevo);
      } catch (error) {
        await cliente.query('ROLLBACK');
        throw error;
      }
    }

    if (soloComprobar) {
      console.log('\nNada cambiado: era solo una comprobacion.');
      process.exitCode = 1;
    } else {
      console.log('\nListo, ' + porArreglar.length + ' codigo(s) normalizado(s).');
    }
  } finally {
    await cliente.end();
  }
}

principal().catch((error) => {
  console.error('\nFallo: ' + error.message);
  process.exitCode = 1;
});
