/** Consulta de candidatos para revision de asistencia. */
export interface CandidatoAsistencia {
  respuestaId: string;
  asistenciaId: string;
  reservaId: string;
  reservaEstado: string;
  servicio: string;
  clienteNombre: string;
  trabajadorNombre: string;
  inicioProgramado: Date | null;
  rechazadaEn: Date;
  fechaVencimientoBolivia: string;
  diasVencidos: number;
}

export interface CandidatosAsistenciaRepository {
  listarVencidos(actorId: string): Promise<CandidatoAsistencia[] | null>;
}
