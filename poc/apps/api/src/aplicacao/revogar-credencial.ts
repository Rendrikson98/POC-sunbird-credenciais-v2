import { motivoValido, podeRevogar } from '../dominio/revogacao.js';
import { EmissorIndisponivel } from '../portas/emissor-credenciais.js';
import type { Emissao } from '../portas/repositorio-credenciais.js';
import { atualizarRecebimento, type DepsConsulta } from './consultar-credenciais.js';

export type ResultadoRevogacao =
  | { tipo: 'ok'; emissao: Emissao }
  | { tipo: 'inexistente' }
  | { tipo: 'motivo-invalido' }
  | { tipo: 'recusada'; mensagem: string }
  | { tipo: 'emissor-indisponivel' };

export const revogarCredencial =
  (deps: Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'>) =>
  async (id: string, motivoInformado: string): Promise<ResultadoRevogacao> => {
    const motivo = motivoValido(motivoInformado);
    if (!motivo) return { tipo: 'motivo-invalido' };
    const lida = await deps.repo.obter(id);
    if (!lida) return { tipo: 'inexistente' };
    // Uma oferta resgatada sem a tela saber passa a recebida antes da regra.
    const e = await atualizarRecebimento(deps, lida);
    const recusa = podeRevogar(e.situacao);
    if (recusa) return { tipo: 'recusada', mensagem: recusa };
    if (e.credentialId === null) {
      return { tipo: 'recusada', mensagem: 'A credencial recebida não tem referência de revogação.' };
    }
    // Emissor primeiro: se ele falhar, nada é gravado; repetir depois de falha no banco é seguro.
    try {
      await deps.emissor.revogar({
        credentialId: e.credentialId,
        statusListUrl: e.statusListUrl,
        statusListIndex: e.statusListIndex,
        statusPurpose: e.statusPurpose,
      });
    } catch (erro) {
      if (erro instanceof EmissorIndisponivel) return { tipo: 'emissor-indisponivel' };
      throw erro;
    }
    const revogadaEm = deps.agora();
    if (!(await deps.repo.marcarRevogada(id, { revogadaEm, motivo }))) {
      return { tipo: 'recusada', mensagem: podeRevogar('revogada')! };
    }
    return { tipo: 'ok', emissao: { ...e, situacao: 'revogada', revogadaEm, motivoRevogacao: motivo } };
  };
