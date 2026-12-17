export interface OfertaTrabajador {
  precioBase: string | null;
  descuentoFidelidad: string | null;
  precio: string | null;
  anticipo: string | null;
  calificaciones?: { id: string; puntuacion: number; tieneOpinion: boolean }[];
  id: string;
  solicitudId: string;
  descripcion: string;
  estado: string;
  visitaId: string | null;
  estadoVisita: string | null;
  visitaProgramada: Date | null;
  cotizacionId: string | null;
  reservaId: string | null;
  estadoReserva: string | null;
  decision: string | null;
  revisionReservaId?: string | null;
  clienteNombre?: string | null;
  clienteTelefono?: string | null;
  ubicacionServicio?: string | null;
  solicitudAnteriorId?: string | null;
  descripcionAnterior?: string | null;
  ubicacionAnterior?: string | null;
  fechaAnterior?: Date | null;
  serviciosAnteriores?: Array<{ categoria: string; descripcion: string | null }>;
  totalAnterior?: number | null;
}

export interface NuevaCotizacion {
  detalleTrabajo?: string;
  manoObra: string;
  materiales: string;
  transporte: string;
  venceEn: Date;
}

export abstract class OfertasTrabajadorRepository {
  abstract listar(trabajadorId: string): Promise<OfertaTrabajador[]>;
  abstract presentar(trabajadorId: string, solicitudId: string): Promise<string>;
  abstract programarVisita(trabajadorId: string, ofertaId: string, fecha: Date): Promise<string>;
  abstract registrarVisita(trabajadorId: string, ofertaId: string): Promise<void>;
  abstract cotizar(trabajadorId: string, ofertaId: string, datos: NuevaCotizacion): Promise<string>;
}
