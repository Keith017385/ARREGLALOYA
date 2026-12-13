import type { DevolucionRepository, EvidenciaDevolucion } from '../../CORE/devolucion/devolucion.repository';

export class DevolucionService {
  private readonly timer: NodeJS.Timeout;

  constructor(private readonly repository: DevolucionRepository) {
    this.timer = setInterval(() => {
      void this.repository.registrarPlazosVencidos().catch(() => undefined);
    }, 60_000);
    this.timer.unref();
  }

  solicitar(reservaId: string, clienteId: string, motivo: unknown, incidenteEn: unknown, evidencia: EvidenciaDevolucion | null) {
    if (typeof motivo !== 'string' || motivo.trim().length < 10 || motivo.trim().length > 4000) throw new Error('Describe el problema con entre 10 y 4000 caracteres.');
    const fecha = incidenteEn ? new Date(String(incidenteEn)) : null;
    if (incidenteEn && (!fecha || !Number.isFinite(fecha.getTime()) || fecha.getTime() > Date.now())) throw new Error('La fecha del incidente no es válida.');
    return this.repository.solicitar(reservaId, clienteId, motivo.trim(), fecha, evidencia);
  }

  listarCliente(actorId: string) { return this.repository.listarCliente(actorId); }
  listarReservasElegibles(actorId: string) { return this.repository.listarReservasElegibles(actorId); }
  listarTrabajador(actorId: string) { return this.repository.listarTrabajador(actorId); }
  listarAdministracion(actorId: string) { return this.repository.listarAdministracion(actorId); }
  obtenerEvidencia(actorId: string, id: string, tipo: 'cliente' | 'trabajador') { return this.repository.obtenerEvidencia(actorId, id, tipo); }
  solicitarVersionTrabajador(actorId: string, id: string) { return this.repository.solicitarVersionTrabajador(actorId, id); }
  registrarSinRespuesta(actorId: string, id: string) { return this.repository.registrarSinRespuesta(actorId, id); }

  responderTrabajador(actorId: string, id: string, declaracion: unknown, evidencia: EvidenciaDevolucion | null) {
    if (typeof declaracion !== 'string' || declaracion.trim().length < 10 || declaracion.trim().length > 4000) throw new Error('Escribe tu versión con entre 10 y 4000 caracteres.');
    return this.repository.responderTrabajador(actorId, id, declaracion.trim(), evidencia);
  }

  resolver(actorId: string, id: string, causal: unknown, regla: unknown, importe: unknown, motivo: unknown, escalar: unknown) {
    if (typeof causal !== 'string' || !causal.trim() || causal.length > 160) throw new Error('Registra la causal determinada.');
    if (typeof regla !== 'string' || regla.trim().length < 3 || regla.trim().length > 1000) throw new Error('Registra la regla aplicada.');
    if (typeof importe !== 'number' || !Number.isFinite(importe) || importe < 0 || Math.round(importe * 100) !== importe * 100) throw new Error('El importe debe ser un monto válido en bolivianos.');
    if (typeof motivo !== 'string' || motivo.trim().length < 10 || motivo.trim().length > 4000) throw new Error('Fundamenta la decisión con entre 10 y 4000 caracteres.');
    if (typeof escalar !== 'boolean') throw new Error('Indica si el caso requiere revisión de Superadministración.');
    return this.repository.resolver(actorId, id, causal.trim(), regla.trim(), importe, motivo.trim(), escalar);
  }

  registrarDevolucionEjecutada(actorId: string, id: string, evidencia: EvidenciaDevolucion | null) {
    if (!evidencia) throw new Error('Adjunta el comprobante de la transferencia de devolución.');
    return this.repository.registrarDevolucionEjecutada(actorId, id, evidencia);
  }
}
