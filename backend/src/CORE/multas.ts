export abstract class RepositorioMultas {
  abstract listar(actor: string, personal: boolean): Promise<unknown>;
  abstract guardar(actor: string, id: string, importe: string, detalle: string,
    reserva: string | null, queja: string | null): Promise<unknown>;
}
