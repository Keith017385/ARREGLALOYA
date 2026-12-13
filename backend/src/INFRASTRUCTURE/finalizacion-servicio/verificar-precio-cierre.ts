import type { PoolClient } from 'pg';

// Consultar tras bloquear la reserva, incluso al usar un código emitido antes del cambio.
export async function verificarPrecioParaCierre(cliente: PoolClient, reservaId: string): Promise<void> {
  const { rows: [estado] } = await cliente.query<{ propuesta: boolean; cubierto: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM arreglalo.modificacion_precio p
       WHERE p.reserva_id = $1 AND NOT EXISTS (
         SELECT 1 FROM arreglalo.decision_modificacion d WHERE d.modificacion_id = p.modificacion_id
       )
     ) AS propuesta,
     EXISTS (
       SELECT 1 FROM arreglalo.v_fondo f WHERE f.reserva_id = $1 AND f.complemento_anticipo = 0
     ) AS cubierto`,
    [reservaId],
  );
  if (estado.propuesta) throw new Error('Resuelve el cambio de precio antes de finalizar el servicio.');
  if (!estado.cubierto) throw new Error('Falta verificar el anticipo. Si ya pagaste, espera la revisión antes de finalizar.');
}
