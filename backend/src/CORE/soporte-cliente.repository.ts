export type CategoriaQueja = 'trabajador' | 'pago' | 'reserva' | 'cuenta' | 'plataforma' | 'otro';
export interface QuejaCliente {
  id: string; cliente: string; clienteId: string; reservaId: string | null; categoria: CategoriaQueja;
  descripcion: string; estado: 'abierta' | 'en_revision' | 'respondida' | 'cerrada';
  respuesta: string | null; presentadaEn: Date; actualizadaEn: Date;
}
export abstract class SoporteClienteRepository {
  abstract crear(clienteId: string, reservaId: string | null, categoria: CategoriaQueja, descripcion: string): Promise<QuejaCliente>;
  abstract listarPropias(clienteId: string): Promise<QuejaCliente[]>;
  abstract listarAdministracion(actorId: string): Promise<QuejaCliente[]>;
  abstract responder(actorId: string, quejaId: string, respuesta: string, cerrar: boolean): Promise<void>;
}
