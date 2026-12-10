import { isDeepStrictEqual } from 'node:util';
import { contextoDaTurma } from './catalogo.js';
import type { Situacao } from './matricula.js';

// Entrada estrutural, compatível com `AlunoDetalhado` (matrículas da mais recente para a mais antiga).
export interface MatriculaDoAluno {
  numero: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  frequencias: { anoLetivo: number; percentual: number }[];
  notas: { anoLetivo: number; disciplina: string; nota: number }[];
}

export interface AlunoParaCredencial {
  cpf: string;
  nome: string;
  dataNascimento: string;
  matriculas: MatriculaDoAluno[];
}

export interface EntradaHistorico {
  anoLetivo: number;
  etapa: string;
  serie: string;
  escola: string;
  frequencia?: number;
  disciplinas: { disciplina: string; nota: number }[];
}

export interface DadosCredencialEscolar {
  idEmissao: string;
  numeroMatricula: string;
  nomeCompleto: string;
  cpf: string;
  dataNascimento: string;
  escola: string;
  municipio: string;
  estado: string;
  etapa: string;
  serie: string;
  turma: string;
  turno: string;
  anoLetivo: number;
  situacaoMatricula: 'ATIVA';
  validoAte: string;
  historicoConsolidadoEm: string;
  historico: EntradaHistorico[];
}

const iso = (d: Date): string => d.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Uma entrada por ano com nota: etapa, série, escola, frequência e disciplinas. */
export function montarHistorico(aluno: AlunoParaCredencial): EntradaHistorico[] {
  const anos = [...new Set(aluno.matriculas.flatMap((m) => m.notas.map((n) => n.anoLetivo)))].sort((a, b) => a - b);
  return anos.map((ano): EntradaHistorico => {
    // Primeira do array no ano = a mais recente (ordem de `detalhar`).
    const mat = aluno.matriculas.find((m) => m.anoLetivo === ano);
    const c = mat ? contextoDaTurma(mat.escola, mat.turma) : null;
    const freq = mat?.frequencias.find((f) => f.anoLetivo === ano);
    const disciplinas = aluno.matriculas
      .flatMap((m) => m.notas)
      .filter((n) => n.anoLetivo === ano)
      .map(({ disciplina, nota }) => ({ disciplina, nota }))
      .sort((a, b) => a.disciplina.localeCompare(b.disciplina, 'pt-BR'));
    return {
      anoLetivo: ano,
      etapa: c?.etapa ?? '',
      serie: c?.serie ?? '',
      escola: c?.escola ?? mat?.escola ?? '',
      ...(freq ? { frequencia: freq.percentual } : {}),
      disciplinas,
    };
  });
}

export function montarCredencialEscolar(p: {
  aluno: AlunoParaCredencial;
  numeroMatricula: string;
  agora: Date;
  idEmissao: string;
}): DadosCredencialEscolar {
  const { aluno, numeroMatricula, agora, idEmissao } = p;
  const atual = aluno.matriculas.find((m) => m.numero === numeroMatricula);
  if (!atual) throw new Error(`Matrícula ${numeroMatricula} não pertence ao aluno.`);

  const ctx = contextoDaTurma(atual.escola, atual.turma);

  const historico = montarHistorico(aluno);

  return {
    idEmissao,
    numeroMatricula,
    nomeCompleto: aluno.nome,
    cpf: aluno.cpf,
    dataNascimento: aluno.dataNascimento,
    escola: ctx?.escola ?? atual.escola,
    municipio: ctx?.municipio ?? '',
    estado: ctx?.estado ?? '',
    etapa: ctx?.etapa ?? '',
    serie: ctx?.serie ?? '',
    turma: ctx?.turma ?? atual.turma,
    turno: ctx?.turno ?? '',
    anoLetivo: atual.anoLetivo,
    situacaoMatricula: 'ATIVA',
    validoAte: `${atual.anoLetivo}-12-31T23:59:59Z`,
    historicoConsolidadoEm: iso(agora),
    historico,
  };
}

export function podeEmitirEscolar(situacao: Situacao, temVigente: boolean): string | null {
  if (situacao !== 'ativa') return 'Só matrícula ativa recebe a Credencial Escolar.';
  if (temVigente) return 'A matrícula já tem uma Credencial Escolar vigente.';
  return null;
}

export type SituacaoEmissao = 'ofertada' | 'recebida' | 'expirada' | 'revogada' | 'substituida';

export function situacaoAtual(e: { situacao: SituacaoEmissao; expiraEm: Date }, agora: Date): SituacaoEmissao {
  return e.situacao === 'ofertada' && e.expiraEm < agora ? 'expirada' : e.situacao;
}

/** O jsonb não preserva a ordem das chaves; a igualdade profunda não depende dela. */
export function historicoMudou(emitido: unknown, atual: EntradaHistorico[]): boolean {
  return !isDeepStrictEqual(emitido, atual);
}

/** null = pode reemitir; senão, o motivo da recusa (emissão primeiro, depois a matrícula). */
export function podeReemitir(
  e: { situacao: SituacaoEmissao; expiraEm: Date; desatualizada: boolean },
  situacaoMatricula: Situacao,
  agora: Date,
): string | null {
  const s = situacaoAtual(e, agora);
  if ((s !== 'recebida' && s !== 'ofertada') || !e.desatualizada)
    return 'Só credencial vigente e desatualizada pode ser reemitida.';
  if (situacaoMatricula !== 'ativa') return 'Só matrícula ativa recebe a Credencial Escolar.';
  return null;
}
