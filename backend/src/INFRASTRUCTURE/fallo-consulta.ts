import { Logger, ServiceUnavailableException } from '@nestjs/common';

/**
 * Registra el fallo real de una consulta y devuelve el error que verá el cliente.
 *
 * El SQLSTATE y el mensaje de PostgreSQL quedan en el log del servidor, donde
 * sirven para diagnosticar; hacia fuera se expone solo una frase sin detalles
 * internos del esquema. Centralizarlo evita que cada repositorio escriba su
 * propia versión de este mismo bloque.
 */
export function falloDeConsulta(
  logger: Logger,
  accion: string,
  error: unknown,
  mensajePublico: string,
): ServiceUnavailableException {
  const codigo = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : 'desconocido';
  const causa = error instanceof Error ? error.message : 'Error no identificado';
  logger.error(`Falló ${accion} (SQLSTATE ${codigo}): ${causa}`);
  return new ServiceUnavailableException(mensajePublico);
}
