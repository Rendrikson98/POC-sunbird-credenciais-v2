import type { DadosCertificadoConclusao } from '../dominio/certificado-conclusao.js';
import type { DadosCredencialEscolar } from '../dominio/credencial-escolar.js';
import type { Recebimento, TipoCredencial } from './repositorio-credenciais.js';

export class EmissorIndisponivel extends Error {
  constructor(detalhe: string) {
    super(detalhe);
    this.name = 'EmissorIndisponivel';
  }
}

export type DadosEmissao = DadosCredencialEscolar | DadosCertificadoConclusao;

export interface EmissorCredenciais {
  /** Garante o schema do tipo no emissor e cria a oferta pre-authorized. */
  criarOferta(tipo: TipoCredencial, dados: DadosEmissao, validadeSegundos: number): Promise<{ ofertaUri: string }>;
  /** null enquanto a carteira não resgatou a oferta. */
  buscarRecebimento(tipo: TipoCredencial, idEmissao: string): Promise<Recebimento | null>;
  /** Revoga a credencial recebida; repetir é seguro. Cada emissor usa o que precisa da referência (o Sunbird, só o credentialId). */
  revogar(ref: {
    credentialId: string;
    statusListUrl: string | null;
    statusListIndex: number | null;
    statusPurpose: string | null;
  }): Promise<void>;
}
