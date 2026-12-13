// Utilidades compartidas de autenticación para los controladores.
// La sesión la valida el middleware de main.ts: solo una cuenta activa
// (o suspendida voluntariamente, para consultar su perfil) recibe req.user.
// La autorización por rol se comprueba en cada servicio o función SQL.
import { UnauthorizedException } from '@nestjs/common';

export const MAX_BIGINT_POSTGRES = 9223372036854775807n;

export interface SolicitudConSesion {
  user?: { usuarioId?: unknown };
}

/** Identificador bigint positivo de PostgreSQL recibido como texto. */
export function esIdValido(valor: unknown): valor is string {
  return typeof valor === 'string'
    && /^[1-9][0-9]{0,18}$/.test(valor)
    && BigInt(valor) <= MAX_BIGINT_POSTGRES;
}

/** Devuelve el usuario autenticado o responde 401 si no hay sesión válida. */
export function exigirUsuario(
  solicitud: SolicitudConSesion,
  mensaje = 'Inicia sesión para continuar.',
): string {
  const usuarioId = solicitud.user?.usuarioId;
  if (!esIdValido(usuarioId)) throw new UnauthorizedException(mensaje);
  return usuarioId;
}
