import type { Revogacao } from '../portas/repositorio-credenciais.js';
import { atualizarRecebimento, type DepsConsulta } from './consultar-credenciais.js';
import { revogarCredencial } from './revogar-credencial.js';

/**
 * Tira de circulação a Credencial Escolar da matrícula: a oferta ainda no prazo vira `substituida` e a recebida é
 * revogada no Sunbird RC. `pendente`: o Sunbird RC falhou em alguma revogação e a emissão segue `recebida` (o módulo revoga depois).
 */
export const revogarEscolarDaMatricula =
  (deps: Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'>) =>
  async (matricula: { id: string; cpf: string }, motivo: string): Promise<Revogacao> => {
    // A carteira pode ter resgatado a oferta sem a api saber: atualiza antes de marcá-la como substituída.
    const escolares = await Promise.all(
      (await deps.repo.listarPorCpf(matricula.cpf))
        .filter((e) => e.matriculaId === matricula.id && e.tipo === 'escolar')
        .map((e) => atualizarRecebimento(deps, e)),
    );
    for (const e of escolares) if (e.situacao === 'ofertada') await deps.repo.marcarSubstituida(e.id);

    const recebidas = escolares.filter((e) => e.situacao === 'recebida');
    let resultado: Revogacao = recebidas.length ? 'revogada' : 'nenhuma';
    for (const e of recebidas) {
      if ((await revogarCredencial(deps)(e.id, motivo)).tipo !== 'ok') resultado = 'pendente';
    }
    return resultado;
  };
