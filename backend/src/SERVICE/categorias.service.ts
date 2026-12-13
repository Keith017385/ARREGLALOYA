import { Injectable } from '@nestjs/common';
import { CategoriasRepository } from '../CORE/categoria';
@Injectable()
export class CategoriasService {
  constructor(private readonly repositorio: CategoriasRepository) {}
  listar(busqueda: string) {
    const texto = busqueda.normalize('NFC').trim().replace(/\s+/g, ' ');
    // Los nombres de oficio se buscan dentro del catálogo real.
    const oficios = new Map([
      ['plomero', 'plomería'], ['plomera', 'plomería'], ['electricista', 'electricidad'],
      ['albañil', 'albañilería'], ['albanil', 'albañilería'], ['carpintero', 'carpintería'],
    ]);
    return this.repositorio.listar(oficios.get(texto.toLowerCase()) || texto);
  }
}
