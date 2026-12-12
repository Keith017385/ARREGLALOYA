import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { SoporteClienteRepository } from '../CORE/soporte-cliente.repository';
import type { CategoriaQueja } from '../CORE/soporte-cliente.repository';

const categorias: CategoriaQueja[] = ['trabajador', 'pago', 'reserva', 'cuenta', 'plataforma', 'otro'];
const categoriasConReserva: CategoriaQueja[] = ['trabajador', 'pago', 'reserva'];

@Injectable()
export class SoporteClienteService {
  constructor(@Inject(SoporteClienteRepository) private readonly repositorio: SoporteClienteRepository) {}

  crear(clienteId: string, entrada: { reservaId: unknown; categoria: unknown; descripcion: unknown }) {
    if (entrada.categoria !== undefined && !categorias.includes(entrada.categoria as CategoriaQueja)) {
      throw new BadRequestException('Selecciona una categoría válida.');
    }
    if (typeof entrada.descripcion !== 'string' || entrada.descripcion.trim().length < 10
        || entrada.descripcion.trim().length > 3000) {
      throw new BadRequestException('Describe el problema con al menos 10 y hasta 3000 caracteres.');
    }
    let reservaId: string | null = null;
    if (entrada.reservaId !== undefined && entrada.reservaId !== null && entrada.reservaId !== '') {
      if (typeof entrada.reservaId !== 'string' || !/^[1-9][0-9]{0,18}$/.test(entrada.reservaId)
          || BigInt(entrada.reservaId) > 9223372036854775807n) {
        throw new BadRequestException('El número de reserva no es válido.');
      }
      reservaId = entrada.reservaId;
    }
    if (categoriasConReserva.includes(entrada.categoria as CategoriaQueja) && !reservaId) {
      throw new BadRequestException('Selecciona la reserva relacionada para que Administración pueda revisar el caso.');
    }
    return this.repositorio.crear(clienteId, reservaId, entrada.categoria as CategoriaQueja, entrada.descripcion.trim());
  }

  listarReservasCliente(clienteId: string) { return this.repositorio.listarReservasCliente(clienteId); }
  listarPropias(clienteId: string) { return this.repositorio.listarPropias(clienteId); }
  listarAdministracion(actorId: string) { return this.repositorio.listarAdministracion(actorId); }

  responder(actorId: string, quejaId: string, entrada: { respuesta: unknown; cerrar: unknown }) {
    if (typeof entrada.respuesta !== 'string' || entrada.respuesta.trim().length < 5
        || entrada.respuesta.trim().length > 3000) {
      throw new BadRequestException('Escribe una respuesta de entre 5 y 3000 caracteres.');
    }
    if (entrada.cerrar !== undefined && typeof entrada.cerrar !== 'boolean') {
      throw new BadRequestException('La opción de cierre no es válida.');
    }
    return this.repositorio.responder(actorId, quejaId, entrada.respuesta.trim(), entrada.cerrar === true);
  }
}
