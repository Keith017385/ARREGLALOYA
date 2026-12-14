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
  reservaOrigenId?: string | null;
  zona: string;
  servicios: ServicioSolicitado[];
  evidencias?: Array<{ id: string; nombre: string }>;
  solicitudAnteriorId?: string | null;
  descripcionAnterior?: string | null;
  ubicacionAnterior?: string | null;
  fechaAnterior?: Date | null;
  serviciosAnteriores?: Array<{ categoria: string; descripcion: string | null }>;
  totalAnterior?: number | null;
  clienteNombre?: string | null;
  clienteTelefono?: string | null;
}

export interface EvidenciaRevisionDescargable {
  nombreArchivo: string;
  tipoMime: string;
  contenido: Buffer;
}

/** Puerto de persistencia para las oportunidades visibles al trabajador. */
export abstract class SolicitudDisponibleRepository {
  abstract listarDisponibles(trabajadorId: string): Promise<SolicitudDisponible[]>;
  abstract descargarEvidencia(
    trabajadorId: string,
    solicitudId: string,
    evidenciaId: string,
  ): Promise<EvidenciaRevisionDescargable | null>;
}
