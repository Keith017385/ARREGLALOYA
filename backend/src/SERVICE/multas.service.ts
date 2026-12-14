import { BadRequestException, Injectable } from '@nestjs/common';
import { RepositorioMultas } from '../CORE/multas';

function identificador(valor: unknown): string {
  if (typeof valor !== 'string' || !/^[1-9]\d{0,18}$/.test(valor) || BigInt(valor)>9223372036854775807n) {
    throw new BadRequestException('Selecciona un registro válido.');
  }
  return valor;
}

@Injectable()
export class MultasService {
  constructor(private readonly repo: RepositorioMultas) {}

  listar(actor: string, personal: boolean) {
    return this.repo.listar(actor, personal);
  }

  guardar(actor: string, id: string, datos: Record<string, unknown>) {
    const { tipo, importe, detalle } = datos || {};
    if (tipo !== 'multa' && tipo !== 'retencion' && tipo !== 'pago') {
      throw new BadRequestException('Selecciona una operación.');
    }
    if (typeof importe !== 'string' || !/^\d{1,8}(\.\d{1,2})?$/.test(importe) || Number(importe)<=0) {
      throw new BadRequestException('Importe positivo con hasta dos decimales.');
    }
    const texto = typeof detalle === 'string' ? detalle.trim() : '';
    if (tipo === 'multa' ? texto.length < 10 || texto.length > 1000 : !/^[a-zA-Z0-9_-]{4,100}$/.test(texto)) {
      throw new BadRequestException('Revisa el fundamento o la referencia de la operación.');
    }
    return this.repo.guardar(actor,id,importe,texto,
      tipo === 'retencion' ? identificador(datos.reserva) : null,
      tipo === 'multa' ? identificador(datos.queja) : null);
  }
}
