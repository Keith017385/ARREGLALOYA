export interface DatosPagoAnticipo {
  comprobante?: {
    nombre: string;
    mime: 'application/pdf' | 'image/png' | 'image/jpeg';
    contenido: Buffer;
  };
}

export interface InstruccionesAnticipo {
  configurado: boolean;
  banco: string | null;
  beneficiario: string | null;
  cuenta: string | null;
  /** El QR es opcional: sin él, la pantalla de pago no ofrece esa vía. */
  tieneQr: boolean;
  modoDemo: boolean;
}

export interface ProcesoAnticipo {
  calificaciones?: { id: string; puntuacion: number; tieneOpinion: boolean }[];
  reservaId: string;
  estadoReserva: string;
  importe: string;
  pagoAcreditado: boolean;
  trabajadorNombre?: string | null;
  trabajadorTelefono?: string | null;
  declaracion: null | {
    id: string;
    estado: 'pendiente' | 'acreditada' | 'rechazada';
    referencia: string | null;
    fechaTransferencia: Date | null;
    solicitadaEn: Date;
    motivoRevision: string | null;
  };
}

export interface AnticipoPendiente {
  tipo: 'anticipo' | 'complemento_anticipo';
  id: string;
  reservaId: string;
  cliente: string;
  servicio: string;
  importe: string;
  referencia: string | null;
  fechaTransferencia: Date | null;
  solicitadaEn: Date;
  comprobanteDisponible: boolean;
}

export interface ComprobanteAnticipo {
  nombre: string;
  mime: string;
  contenido: Buffer;
}

export interface EventoHistorialAnticipo {
  tipo: 'anticipo' | 'complemento_anticipo';
  id: string;
  declaracionId: string;
  reservaId: string;
  cliente: string;
  actor: string;
  accion: string;
  referencia: string | null;
  fechaTransferencia: Date | null;
  motivo: string | null;
  registradaEn: Date;
}

export abstract class AnticipoRepository {
  abstract casoCancelacion(reservaId: string, actorId: string, motivo?: string): Promise<unknown>;
  abstract consultar(reservaId: string, actorId: string): Promise<ProcesoAnticipo | null>;
  abstract listarPropias(actorId: string): Promise<ProcesoAnticipo[]>;
  abstract declararComplemento(reservaId: string, solicitudId: string, actorId: string, datos: DatosPagoAnticipo):
    Promise<{ solicitudId: string; estado: string }>;
  abstract declarar(reservaId: string, actorId: string, datos: DatosPagoAnticipo): Promise<ProcesoAnticipo>;
  abstract listarPendientes(actorId: string): Promise<AnticipoPendiente[]>;
  abstract obtenerComprobante(actorId: string, declaracionId: string): Promise<ComprobanteAnticipo | null>;
  abstract resolver(
    actorId: string,
    declaracionId: string,
    decision: 'acreditada' | 'rechazada',
    motivo: string,
    referencia: string | null,
    fechaTransferencia: Date | null,
    cancelar?: boolean,
  ): Promise<{ declaracionId: string; reservaId: string; estado: string }>;
  abstract historial(actorId: string): Promise<EventoHistorialAnticipo[]>;
}
