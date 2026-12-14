/** Lo que la API devuelve de la cuenta que recibe los anticipos. */
export interface CuentaTransferencia {
  banco: string | null;
  titular: string | null;
  numeroCuenta: string | null;
  /** El QR es opcional: sin él la pantalla de pago queda como siempre. */
  tieneQr: boolean;
  actualizadaEn: string | null;
}
