export type CategoriaQueja = 'trabajador' | 'pago' | 'reserva' | 'cuenta' | 'plataforma' | 'otro';
export interface QuejaCliente {
  id: string; cliente: string; clienteId: string; reservaId: string | null; categoria: CategoriaQueja;
  trabajadorId: string | null; trabajadorNombre: string | null;
  descripcion: string; estado: 'abierta' | 'en_revision' | 'respondida' | 'cerrada';
  respuesta: string | null; presentadaEn: Date; actualizadaEn: Date;
}
export interface ReservaTrabajadorQueja {
  reservaId: string; trabajadorId: string; trabajadorNombre: string; estado: string; inicioProgramado: string | null;
}
export abstract class SoporteClienteRepository {
  abstract crear(clienteId: string, reservaId: string | null, categoria: CategoriaQueja, descripcion: string): Promise<QuejaCliente>;
  abstract listarReservasCliente(clienteId: string): Promise<ReservaTrabajadorQueja[]>;
  abstract listarPropias(clienteId: string): Promise<QuejaCliente[]>;
  abstract listarAdministracion(actorId: string): Promise<QuejaCliente[]>;
  abstract responder(actorId: string, quejaId: string, respuesta: string, cerrar: boolean): Promise<void>;
}
