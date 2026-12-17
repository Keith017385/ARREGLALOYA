
export interface ServicioSolicitado {
  categoriaId: string;
  categoria: string;
  descripcion: string | null;
}

export interface SolicitudDisponible {
  solicitudId: string;
  creadaEn: string;
  descripcion: string;
  presupuestoAproximado: number | null;
  urgente: boolean;
  reservaOrigenId: string | null;
  zona: string;
  servicios: ServicioSolicitado[];
  evidencias?: Array<{ id: string; nombre: string }>;
  solicitudAnteriorId?: string | null;
  descripcionAnterior?: string | null;
  ubicacionAnterior?: string | null;
  fechaAnterior?: string | null;
  serviciosAnteriores?: Array<{ categoria: string; descripcion: string | null }>;
  totalAnterior?: number | null;
  clienteNombre?: string | null;
  clienteTelefono?: string | null;
}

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
  visitaProgramada: string | null;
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
  fechaAnterior?: string | null;
  serviciosAnteriores?: Array<{ categoria: string; descripcion: string | null }>;
  totalAnterior?: number | null;
}
