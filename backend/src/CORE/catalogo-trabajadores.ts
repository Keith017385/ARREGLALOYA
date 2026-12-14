export interface TrabajadorCatalogo {
  id: string;
  nombre: string;
  zonaId: string;
  zona: string;
  opiniones: number;
  puntuacion: string | null;
  trabajosCompletados?: number;
}

export interface TrabajadorConocido extends TrabajadorCatalogo {
  reservasCompartidas: number;
  ultimoServicio: Date | null;
  categoriaId: string | null;
  categoriaNombre: string | null;
  disponible: boolean;
}

export abstract class CatalogoTrabajadoresRepository {
  abstract listar(categoriaId: string): Promise<TrabajadorCatalogo[]>;
  abstract listarConocidos(clienteId: string): Promise<TrabajadorConocido[]>;
}
