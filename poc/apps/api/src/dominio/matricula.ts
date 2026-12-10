import { data, normalizarTexto } from './planilha/valores.js';
import { validarBase, type ResultadoLinha } from './planilha/linha-base.js';

export const COLUNAS_MATRICULA = ['cpf', 'nome', 'data_nascimento', 'escola', 'turma', 'ano_letivo', 'situacao'] as const;

export const SITUACOES = ['ativa', 'transferida', 'cancelada', 'concluida'] as const;
export type Situacao = (typeof SITUACOES)[number];

export interface MatriculaValida {
  cpf: string;
  nome: string;
  nascimento: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  situacao: Situacao;
}

export const chaveMatricula = (m: { cpf: string; escola: string; turma: string }): string =>
  `${m.cpf}|${m.escola}|${m.turma}`;

export function validarLinhaMatricula(v: Record<string, string>): ResultadoLinha<MatriculaValida> {
  const base = validarBase(v, COLUNAS_MATRICULA);
  if (!base.ok) return base;
  const { cpf, escola, turma, anoLetivo } = base.dados;
  const nascBruto = v.data_nascimento ?? '';
  const sitBruta = v.situacao ?? '';

  const nascimento = data(nascBruto);
  if (!nascimento) {
    return { ok: false, motivo: `Data de nascimento inválida: "${nascBruto}" (use AAAA-MM-DD ou DD/MM/AAAA).` };
  }

  const situacao = SITUACOES.find((s) => s === normalizarTexto(sitBruta));
  if (!situacao) {
    return { ok: false, motivo: `Situação inválida: "${sitBruta}" (use ativa, transferida, cancelada ou concluida).` };
  }

  return { ok: true, dados: { cpf, nome: v.nome ?? '', nascimento, escola, turma, anoLetivo, situacao } };
}
