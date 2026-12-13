export interface EvidenciaDevolucion {
  nombre: string; mime: 'application/pdf' | 'image/png' | 'image/jpeg'; contenido: Buffer;
}

export abstract class DevolucionRepository {
  abstract solicitar(reservaId: string, clienteId: string, motivo: string, incidenteEn: Date | null, evidencia: EvidenciaDevolucion | null): Promise<unknown>;
  abstract listarCliente(clienteId: string): Promise<unknown[]>;
  abstract listarReservasElegibles(clienteId: string): Promise<unknown[]>;
  abstract listarTrabajador(trabajadorId: string): Promise<unknown[]>;
  abstract listarAdministracion(actorId: string): Promise<unknown[]>;
  abstract registrarPlazosVencidos(): Promise<void>;
  abstract obtenerEvidencia(actorId: string, devolucionId: string, tipo: 'cliente' | 'trabajador'): Promise<EvidenciaDevolucion | null>;
  abstract solicitarVersionTrabajador(actorId: string, devolucionId: string): Promise<unknown>;
  abstract responderTrabajador(actorId: string, devolucionId: string, declaracion: string, evidencia: EvidenciaDevolucion | null): Promise<unknown>;
  abstract registrarSinRespuesta(actorId: string, devolucionId: string): Promise<unknown>;
  abstract resolver(actorId: string, devolucionId: string, causal: string, regla: string, importe: number, motivo: string, escalar: boolean): Promise<unknown>;
  abstract registrarDevolucionEjecutada(actorId: string, devolucionId: string, evidencia: EvidenciaDevolucion): Promise<unknown>;
}
