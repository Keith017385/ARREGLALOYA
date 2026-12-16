import { TrabajadorCatalogo } from './catalogo-trabajadores';

export interface ServicioRelacionado {
  id: string;
  descripcion: string;
  categoriaNombre: string;
  publicadoEn: Date;
  estado: string;
  trabajador: TrabajadorCatalogo | null;
}

export abstract class ServiciosRelacionadosRepository{

abstract relacionados(
    usuarioId: string,
    solicitudId: string,
    numero: number,
    limite: number, 
):Promise<ServicioRelacionado[] | null>;
}

