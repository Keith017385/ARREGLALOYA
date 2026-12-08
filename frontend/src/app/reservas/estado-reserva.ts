const ETIQUETAS: { [estado: string]: string } = {
  pendiente_anticipo: 'Pendiente de acreditar el anticipo',
  reservada: 'Reserva confirmada',
  en_ejecucion: 'Servicio en curso',
  finalizada: 'Servicio finalizado',
  cancelada: 'Reserva cancelada',
};

export function etiquetaEstadoReserva(estado: string | null): string {
  return estado && Object.prototype.hasOwnProperty.call(ETIQUETAS, estado)
    ? ETIQUETAS[estado]
    : 'Estado no disponible';
}

export function mensajeCancelacion(estadoHttp: number, detalle: unknown): string {
  if (estadoHttp === 401) return 'Inicia sesión y vuelve a abrir la reserva.';
  if (estadoHttp === 403) return 'Tu cuenta no tiene permiso para cancelar esta reserva.';
  if (estadoHttp === 404) return 'No encontramos esta reserva en tu cuenta. Vuelve a tus solicitudes y revisa cuál seleccionaste.';
  if (estadoHttp === 409) {
    const motivo = typeof detalle === 'string' ? detalle.toLowerCase() : '';
    if (motivo.includes('conciliar')) {
      return 'Hay un movimiento pendiente de revisión. Pide a Administración que lo revise antes de volver a intentar.';
    }
    if (motivo.includes('inicio programado') || motivo.includes('no esta disponible')) {
      return 'La reserva ya no admite cancelación en su estado actual. Vuelve a consultarla.';
    }
    return 'La reserva o el cálculo cambiaron. Vuelve a consultarla antes de confirmar.';
  }
  if (estadoHttp === 400) return 'Revisa el motivo y vuelve a consultar el resumen de cancelación.';
  return 'No pudimos comprobar el resultado. Vuelve a consultar la reserva antes de intentar cancelar otra vez.';
}
