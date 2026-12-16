import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DbService } from '../INFRASTRUCTURE/db.service';

@Injectable()
export class EncuestaSatisfaccionService {
  constructor(private readonly db: DbService) {}

  async estado(id: string, cliente: string) {
    const { rows: [fila] } = await this.db.pool.query(
      `SELECT c.estado = 'finalizada' AS disponible, e.volveria_a_contratar AS respuesta
       FROM arreglalo.v_contratacion c LEFT JOIN arreglalo.encuesta_satisfaccion e USING (reserva_id)
       WHERE c.reserva_id = $1 AND c.cliente_id = $2`, [id, cliente]);
    if (!fila) throw new NotFoundException('Reserva no disponible.');
    return fila;
  }

  async responder(reservaId: string, clienteId: string, respuesta: boolean) {
    const { rows: [fila] } = await this.db.pool.query(
      `WITH reserva AS (
         SELECT c.cliente_id, r.estado, r.reserva_id FROM arreglalo.reserva r
         JOIN arreglalo.v_contratacion c USING (reserva_id)
         WHERE r.reserva_id = $1 FOR UPDATE OF r
       ), nueva AS (
         INSERT INTO arreglalo.encuesta_satisfaccion (reserva_id, volveria_a_contratar)
         SELECT reserva_id, $3 FROM reserva WHERE cliente_id = $2 AND estado = 'finalizada'
         ON CONFLICT (reserva_id) DO NOTHING RETURNING reserva_id
       )
       SELECT cliente_id::text, estado, EXISTS (SELECT FROM nueva) AS registrada FROM reserva`,
      [reservaId, clienteId, respuesta],
    );
    if (!fila) throw new NotFoundException('Reserva inexistente.');
    if (fila.cliente_id !== clienteId) throw new ForbiddenException('Solo el cliente de la reserva puede responder.');
    if (fila.estado !== 'finalizada') throw new ConflictException('El servicio debe estar finalizado.');
    if (!fila.registrada) throw new ConflictException('Ya respondiste esta encuesta.');
    return { reservaId, volveriaAContratar: respuesta };
  }

  async resumen(trabajadorId: string) {
    const { rows: [fila] } = await this.db.pool.query(
      `SELECT count(e.reserva_id)::int AS total,
              count(*) FILTER (WHERE e.volveria_a_contratar)::int AS positivas,
              round(100 * avg(e.volveria_a_contratar::int), 2)::float8 AS "porcentajeSi"
       FROM arreglalo.trabajador t
       LEFT JOIN arreglalo.v_contratacion c ON c.trabajador_id = t.usuario_id
       LEFT JOIN arreglalo.encuesta_satisfaccion e ON e.reserva_id = c.reserva_id
       WHERE t.usuario_id = $1 GROUP BY t.usuario_id`, [trabajadorId],
    );
    if (!fila) throw new NotFoundException('Trabajador inexistente.');
    return fila;
  }
}
