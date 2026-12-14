/**
 * Contrato de la cuenta que recibe los anticipos.
 *
 * Antes vivía en el .env del backend, de modo que cambiarla obligaba a
 * reiniciar el servicio. Ahora la edita superadministración desde la web y el
 * dato vive en `arreglalo.cuenta_transferencia`.
 *
 * El QR es opcional por diseño: sin imagen, la pantalla de pago se comporta
 * como antes y solo muestra los datos de la transferencia.
 */
import type { ImagenAdjunta } from './imagen-adjunta';

/** Lo que se muestra de la cuenta. Nunca incluye los bytes del QR. */
export interface CuentaTransferencia {
  banco: string | null;
  titular: string | null;
  numeroCuenta: string | null;
  tieneQr: boolean;
  actualizadaEn: Date | null;
}

/** Los tres datos que escribe superadministración. */
export interface DatosCuentaTransferencia {
  banco: string;
  titular: string;
  numeroCuenta: string;
}

const LIMITES = {
  banco: { minimo: 2, maximo: 120, etiqueta: 'el banco' },
  titular: { minimo: 2, maximo: 160, etiqueta: 'el titular' },
  numeroCuenta: { minimo: 4, maximo: 60, etiqueta: 'el número de cuenta' },
} as const;

function texto(valor: unknown, campo: keyof typeof LIMITES): string {
  const { minimo, maximo, etiqueta } = LIMITES[campo];
  const limpio = typeof valor === 'string' ? valor.trim() : '';
  if (limpio.length < minimo || limpio.length > maximo) {
    throw new Error(`Escribe ${etiqueta} con ${minimo} a ${maximo} caracteres.`);
  }
  if (limpio.includes('\0')) {
    throw new Error(`Revisa ${etiqueta}: contiene caracteres no admitidos.`);
  }
  return limpio;
}

/**
 * Comprueba y normaliza lo que llega del formulario.
 * @throws Error con el motivo concreto si algún dato no sirve.
 */
export function prepararDatosCuenta(entrada: unknown): DatosCuentaTransferencia {
  const datos = (entrada ?? {}) as Record<string, unknown>;
  return {
    banco: texto(datos.banco, 'banco'),
    titular: texto(datos.titular, 'titular'),
    numeroCuenta: texto(datos.numeroCuenta, 'numeroCuenta'),
  };
}

/** La cuenta sirve para cobrar solo si están los tres datos. */
export function cuentaConfigurada(cuenta: CuentaTransferencia): boolean {
  return Boolean(cuenta.banco && cuenta.titular && cuenta.numeroCuenta);
}

/**
 * Las operaciones de escritura devuelven null o false cuando el actor no es un
 * superadministrador activo, siguiendo la convención del resto del proyecto:
 * el repositorio comprueba el rol en SQL y el controlador traduce a 403.
 */
export abstract class CuentaTransferenciaRepository {
  /** Lectura para la pantalla de pago: no exige rol, el dato ya se le muestra al cliente. */
  abstract leer(): Promise<CuentaTransferencia>;
  /** Lectura para la pantalla de edición: null si el actor no es superadministrador. */
  abstract leerParaEdicion(actorId: string): Promise<CuentaTransferencia | null>;
  abstract guardar(actorId: string, datos: DatosCuentaTransferencia): Promise<CuentaTransferencia | null>;
  abstract leerQr(): Promise<ImagenAdjunta | null>;
  abstract guardarQr(actorId: string, imagen: ImagenAdjunta): Promise<CuentaTransferencia | null>;
  abstract quitarQr(actorId: string): Promise<CuentaTransferencia | null>;
}
