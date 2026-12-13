import {
  decidirModificacionPrecio,
  type DecisionPrecio,
} from '../CORE/decision-modificacion-precio';
import type {
  ModificacionPrecioRepository,
} from '../CORE/modificacion-precio.repository';
import { crearPropuestaPrecio } from '../CORE/propuesta-modificacion-precio';

export class ModificacionPrecioService {
  constructor(private readonly repositorio: ModificacionPrecioRepository) {}

  consultar(reservaId: string, actorId: string) {
    return this.repositorio.enReserva(reservaId, async (operaciones) => {
      const reserva = await operaciones.obtenerReserva();
      if (!reserva || (actorId !== reserva.clienteId && actorId !== reserva.trabajadorId)) {
        throw new Error('No se encontro la reserva.');
      }
      const pendiente = reserva.servicioEnPrestacion ? await operaciones.buscarPendiente() : null;
      return {
        rol: actorId === reserva.clienteId ? 'cliente' : 'trabajador',
        enEjecucion: reserva.servicioEnPrestacion,
        precioVigente: reserva.precioVigente,
        pendiente: pendiente ? {
          id: pendiente.id, motivo: pendiente.motivo, variacion: pendiente.variacion,
          precioPropuesto: reserva.precioVigente + pendiente.variacion,
        } : null,
      };
    });
  }

  proponer(
    reservaId: string,
    trabajadorId: string,
    variacion: number,
    motivo: string,
    precioBase?: number,
  ) {
    return this.repositorio.enReserva(reservaId, async (operaciones) => {
      const reserva = await operaciones.obtenerReserva();
      if (!reserva) {
        throw new Error('No se encontro la reserva.');
      }

      const propuesta = crearPropuestaPrecio(reserva, trabajadorId, {
        variacion,
        motivo,
        propuestaEn: new Date(),
      });

      if (precioBase !== undefined && precioBase !== reserva.precioVigente) {
        throw new Error('El precio vigente cambió. Vuelve a consultar.');
      }
      if (await operaciones.buscarPendiente()) {
        throw new Error('Ya hay una propuesta pendiente de respuesta.');
      }
      return operaciones.guardarPropuesta(propuesta);
    });
  }

  decidir(
    reservaId: string,
    propuestaId: string,
    clienteId: string,
    decision: DecisionPrecio,
    precioBase?: number,
  ) {
    if (decision !== 'ACEPTADA' && decision !== 'RECHAZADA') {
      throw new Error('La decision debe ser ACEPTADA o RECHAZADA.');
    }

    return this.repositorio.enReserva(reservaId, async (operaciones) => {
      const reserva = await operaciones.obtenerReserva();
      if (!reserva) {
        throw new Error('No se encontro la reserva.');
      }

      const propuesta = await operaciones.buscarPropuesta(propuestaId);
      if (!propuesta) {
        throw new Error('No se encontro la propuesta en esta reserva.');
      }

      if (!reserva.servicioEnPrestacion) {
        throw new Error('El servicio debe estar en prestacion para decidir.');
      }

      const resultado = decidirModificacionPrecio(
        reserva,
        propuesta,
        clienteId,
        decision,
      );

      if (precioBase !== undefined && precioBase !== reserva.precioVigente) {
        throw new Error('El precio vigente cambió. Vuelve a consultar.');
      }
      await operaciones.guardarDecision({
        actorId: clienteId,
        decididaEn: new Date(),
        resultado,
      });

      return resultado;
    });
  }
}