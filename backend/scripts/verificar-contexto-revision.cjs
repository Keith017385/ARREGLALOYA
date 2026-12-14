// Comprueba que las dos consultas que comparten el encadenado del servicio
// anterior (contexto-revision.sql.ts) siguen armándose enteras y que
// PostgreSQL las acepta. Solo lee: planifica cada consulta y la ejecuta.
//
//   node scripts/verificar-contexto-revision.cjs <trabajadorId>
require('dotenv/config');
const assert = require('node:assert/strict');
const { Pool } = require('pg');
const { PostgresSolicitudDisponibleRepository } = require('../dist/INFRASTRUCTURE/postgres-solicitud-disponible.repository');
const { PostgresOfertasTrabajadorRepository } = require('../dist/INFRASTRUCTURE/postgres-ofertas-trabajador.repository');

const ENLACES = ['reserva ro', 'cotizacion cro', 'visita vro', 'oferta oro', 'solicitud so'];
const COLUMNAS = ['solicitudAnteriorId', 'descripcionAnterior', 'ubicacionAnterior',
  'fechaAnterior', 'serviciosAnteriores', 'totalAnterior'];

/** Repositorio con una base falsa que solo anota el SQL que recibiría. */
function espiar(Repositorio) {
  const vistas = [];
  const db = { pool: { query: async (sql, params) => (vistas.push({ sql, params }), { rows: [] }) } };
  return { repositorio: new Repositorio(db), vistas };
}

async function verificar() {
  const trabajadorId = process.argv[2] || '40';
  assert.match(trabajadorId, /^[1-9]\d*$/, 'Indica el id del trabajador');

  const disponibles = espiar(PostgresSolicitudDisponibleRepository);
  await disponibles.repositorio.listarDisponibles(trabajadorId);
  const ofertas = espiar(PostgresOfertasTrabajadorRepository);
  await ofertas.repositorio.listar(trabajadorId);

  const consultas = [
    ['solicitudes disponibles', disponibles.vistas[0]],
    ['ofertas y trabajos', ofertas.vistas[0]],
  ];

  let fallos = 0;
  for (const [nombre, consulta] of consultas) {
    const presentes = ENLACES.filter(enlace => consulta.sql.includes('LEFT JOIN arreglalo.' + enlace));
    const estado = presentes.length === ENLACES.length ? 'OK' : 'FALTAN ' + ENLACES.filter(e => !presentes.includes(e));
    console.log(`${nombre}: ${presentes.length}/${ENLACES.length} enlaces del contexto · ${estado}`);
    if (presentes.length !== ENLACES.length) fallos += 1;
  }

  const pool = new Pool({ max: 2 });
  try {
    for (const [nombre, consulta] of consultas) {
      try {
        await pool.query('EXPLAIN ' + consulta.sql, consulta.params);
        console.log(`  plan aceptado      ${nombre}`);
      } catch (error) {
        console.log(`  PLAN RECHAZADO     ${nombre}: ${error.message}`);
        fallos += 1;
        continue;
      }
      const resultado = await pool.query(consulta.sql, consulta.params);
      const campos = resultado.fields.map(campo => campo.name);
      const faltan = COLUMNAS.filter(columna => !campos.includes(columna));
      console.log(`  ${String(resultado.rowCount).padStart(3)} filas          ${nombre}` +
        (faltan.length ? `  COLUMNAS AUSENTES: ${faltan}` : '  contexto completo'));
      if (faltan.length) fallos += 1;
      for (const fila of resultado.rows.filter(f => f.revisionReservaId || f.reservaOrigenId)) {
        console.log(`    revisión de la reserva #${fila.revisionReservaId || fila.reservaOrigenId}` +
          ` · solicitud anterior #${fila.solicitudAnteriorId}` +
          ` · fecha ${JSON.stringify(fila.fechaAnterior)}` +
          ` · total ${fila.totalAnterior}` +
          ` · servicios ${JSON.stringify(fila.serviciosAnteriores)}`);
      }
    }
  } finally {
    await pool.end();
  }

  if (fallos) throw new Error(`${fallos} comprobaciones fallaron.`);
  console.log('\nEl encadenado compartido produce las mismas consultas en los dos repositorios.');
}

verificar().catch(error => { console.error('FALLO:', error.message); process.exitCode = 1; });
