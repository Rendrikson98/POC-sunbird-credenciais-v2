import { cpfValido, normalizarCpf } from '../dominio/cpf.js';
import type { ConsultaAlunos } from '../portas/consulta-alunos.js';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';

export interface DepsConsulta {
  repo: RepositorioCredenciais;
  consulta: ConsultaAlunos;
  emissor: EmissorCredenciais;
  agora: () => Date;
}

const MOTIVO_SUBSTITUIDA = 'Substituída por emissão com dados atualizados.';

/** Só `ofertada` e `substituida` no prazo consultam o emissor. Erro do emissor deixa a emissão como estava. */
export async function atualizarRecebimento(
  { repo, emissor, agora }: Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'>,
  emissao: Emissao,
): Promise<Emissao> {
  if (emissao.situacao === 'substituida') return resgatarSubstituida({ repo, emissor, agora }, emissao);
  if (emissao.situacao !== 'ofertada') return emissao;
  try {
    const r = await emissor.buscarRecebimento(emissao.tipo, emissao.id);
    if (r) {
      await repo.marcarRecebida(emissao.id, r);
      return { ...emissao, ...r, situacao: 'recebida' };
    }
  } catch (erro) {
    if (erro instanceof EmissorIndisponivel) return emissao;
    throw erro;
  }
  if (emissao.expiraEm < agora()) {
    await repo.marcarExpirada(emissao.id);
    return { ...emissao, situacao: 'expirada' };
  }
  return emissao;
}

// O oid4vc-service não cancela a oferta: se a carteira resgatou uma já substituída, revoga na hora.
async function resgatarSubstituida(
  { repo, emissor, agora }: Pick<DepsConsulta, 'repo' | 'emissor' | 'agora'>,
  emissao: Emissao,
): Promise<Emissao> {
  if (emissao.expiraEm < agora()) return emissao;
  try {
    const r = await emissor.buscarRecebimento(emissao.tipo, emissao.id);
    if (!r) return emissao;
    // Revoga antes de gravar: se o emissor falhar segue `substituida` e a próxima varredura repete.
    if (r.statusListUrl !== null && r.statusListIndex !== null && r.statusPurpose !== null) {
      await emissor.revogar({
        credentialId: r.credentialId,
        statusListUrl: r.statusListUrl,
        statusListIndex: r.statusListIndex,
        statusPurpose: r.statusPurpose,
      });
    }
    await repo.marcarRecebida(emissao.id, r);
    const revogadaEm = agora();
    await repo.marcarRevogada(emissao.id, { revogadaEm, motivo: MOTIVO_SUBSTITUIDA });
    return { ...emissao, ...r, situacao: 'revogada', revogadaEm, motivoRevogacao: MOTIVO_SUBSTITUIDA };
  } catch (erro) {
    if (erro instanceof EmissorIndisponivel) return emissao;
    throw erro;
  }
}

export async function obterEmissao(deps: DepsConsulta, id: string): Promise<Emissao | null> {
  const e = await deps.repo.obter(id);
  return e && atualizarRecebimento(deps, e);
}

export type ResultadoLista =
  | { tipo: 'invalido' }
  | { tipo: 'inexistente' }
  | { tipo: 'ok'; emissoes: Emissao[] };

export async function listarEmissoesDoAluno(deps: DepsConsulta, cpf: string): Promise<ResultadoLista> {
  const limpo = normalizarCpf(cpf);
  if (!cpfValido(limpo)) return { tipo: 'invalido' };
  if (!(await deps.consulta.detalhar(limpo))) return { tipo: 'inexistente' };
  const emissoes = await Promise.all((await deps.repo.listarPorCpf(limpo)).map((e) => atualizarRecebimento(deps, e)));
  return { tipo: 'ok', emissoes };
}
