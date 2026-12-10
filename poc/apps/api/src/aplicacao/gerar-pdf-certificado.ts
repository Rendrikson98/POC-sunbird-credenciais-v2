import { situacaoAtual } from '../dominio/credencial-escolar.js';
import type { GeradorPdf } from '../portas/gerador-pdf.js';
import { EmissorIndisponivel } from '../portas/emissor-credenciais.js';
import { atualizarRecebimento, type DepsConsulta } from './consultar-credenciais.js';

export interface DepsPdf extends Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'> {
  gerador: GeradorPdf;
}

export type ResultadoPdf =
  | { tipo: 'ok'; pdf: Uint8Array; numeroMatricula: string }
  | { tipo: 'inexistente' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'emissor-indisponivel' };

/** O PDF é do credentials-service e só existe depois do resgate: `ofertada` não tem credencial para renderizar (S35). */
export const gerarPdfCertificado =
  (deps: DepsPdf) =>
  async (id: string): Promise<ResultadoPdf> => {
    const lida = await deps.repo.obter(id);
    if (!lida || lida.tipo !== 'certificado') return { tipo: 'inexistente' };
    const e = await atualizarRecebimento(deps, lida);
    const situacao = situacaoAtual(e, deps.agora());
    if (situacao === 'ofertada') return { tipo: 'recusada', mensagem: 'Certificado ainda não resgatado pela carteira.' };
    if (situacao !== 'recebida' || e.credentialId === null) return { tipo: 'recusada', mensagem: 'Só certificado vigente tem PDF.' };
    try {
      return { tipo: 'ok', pdf: await deps.gerador.gerarCertificado(e.credentialId), numeroMatricula: e.numeroMatricula };
    } catch (erro) {
      if (erro instanceof EmissorIndisponivel) return { tipo: 'emissor-indisponivel' };
      throw erro;
    }
  };
