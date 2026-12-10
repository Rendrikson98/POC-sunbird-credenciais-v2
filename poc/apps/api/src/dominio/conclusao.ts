import type { Situacao } from './matricula.js';
import { validarBase, type ResultadoLinha } from './planilha/linha-base.js';
import { data } from './planilha/valores.js';

export const COLUNAS_CONCLUINTES = ['cpf', 'escola', 'turma', 'ano_letivo', 'data_conclusao'] as const;

export interface ConclusaoValida {
  cpf: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  dataConclusao: string;
}

export const podeConcluir = (situacao: Situacao): boolean => situacao !== 'transferida' && situacao !== 'cancelada';

export function validarLinhaConclusao(v: Record<string, string>): ResultadoLinha<ConclusaoValida> {
  const base = validarBase(v, COLUNAS_CONCLUINTES);
  if (!base.ok) return base;
  const { cpf, escola, turma, anoLetivo } = base.dados;
  const dataBruta = v.data_conclusao ?? '';
  const dataConclusao = data(dataBruta);
  if (!dataConclusao) {
    return { ok: false, motivo: `Data de conclusão inválida: "${dataBruta}" (use AAAA-MM-DD ou DD/MM/AAAA).` };
  }
  return { ok: true, dados: { cpf, escola, turma, anoLetivo, dataConclusao } };
}
