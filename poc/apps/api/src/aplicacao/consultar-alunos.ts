import { contextoDaTurma, type EtapaCod } from '../dominio/catalogo.js';
import { cpfValido, normalizarCpf } from '../dominio/cpf.js';
import type {
  AlunoDetalhado,
  AlunoResumo,
  ConsultaAlunos,
  HistoricoMatricula,
  MatriculaResumo,
  Situacao,
} from '../portas/consulta-alunos.js';

export interface FiltroListaAlunos {
  pagina: number;
  tamanho: number;
  busca?: string;
  escola?: string;
  situacao?: Situacao;
}

export interface NomesDaTurma {
  escolaNome: string;
  turmaNome: string;
  etapa: EtapaCod | null; // null quando a turma não está no catálogo
}

export type MatriculaResumoComNomes = MatriculaResumo & { escolaNome: string; turmaNome: string };
export type AlunoResumoComNomes = Omit<AlunoResumo, 'matriculaAtual'> & {
  matriculaAtual: MatriculaResumoComNomes | null;
};
export type HistoricoMatriculaComNomes = HistoricoMatricula & NomesDaTurma;
export type AlunoDetalhadoComNomes = Omit<AlunoDetalhado, 'matriculas'> & {
  matriculas: HistoricoMatriculaComNomes[];
};

export interface PaginaDeAlunos {
  itens: AlunoResumoComNomes[];
  total: number;
  pagina: number;
  tamanho: number;
}

export type ResultadoDetalhe =
  | { tipo: 'invalido' }
  | { tipo: 'inexistente' }
  | { tipo: 'ok'; aluno: AlunoDetalhadoComNomes };

// Sem acento e minúsculo, mantendo os espaços (normalizarTexto troca espaço por "_").
const semAcento = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');

function nomes(escola: string, turma: string): NomesDaTurma {
  const ctx = contextoDaTurma(escola, turma);
  return { escolaNome: ctx?.escola ?? escola, turmaNome: ctx?.turma ?? turma, etapa: ctx?.etapaCod ?? null };
}

function comNomes(m: MatriculaResumo): MatriculaResumoComNomes {
  const { escolaNome, turmaNome } = nomes(m.escola, m.turma);
  return { ...m, escolaNome, turmaNome };
}

export async function listarAlunos(
  porta: ConsultaAlunos,
  filtro: FiltroListaAlunos,
): Promise<PaginaDeAlunos> {
  const { busca, pagina, tamanho, escola, situacao } = filtro;
  const termo = busca?.trim() ?? '';
  const porCpf = /^[\d.-]+$/.test(termo);
  const { itens, total } = await porta.listar({
    pagina,
    tamanho,
    escola,
    situacao,
    ...(termo && porCpf ? { cpfContem: normalizarCpf(termo) } : {}),
    ...(termo && !porCpf ? { nomeContem: semAcento(termo) } : {}),
  });
  return {
    itens: itens.map((a) => ({
      ...a,
      matriculaAtual: a.matriculaAtual ? comNomes(a.matriculaAtual) : null,
    })),
    total,
    pagina,
    tamanho,
  };
}

export async function detalharAluno(porta: ConsultaAlunos, cpf: string): Promise<ResultadoDetalhe> {
  const limpo = normalizarCpf(cpf);
  if (!cpfValido(limpo)) return { tipo: 'invalido' };
  const aluno = await porta.detalhar(limpo);
  if (!aluno) return { tipo: 'inexistente' };
  return {
    tipo: 'ok',
    aluno: { ...aluno, matriculas: aluno.matriculas.map((m) => ({ ...m, ...nomes(m.escola, m.turma) })) },
  };
}
