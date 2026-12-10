import { disciplinasDa } from './catalogo.js';
import { validarBase, type ResultadoLinha } from './planilha/linha-base.js';
import { arredondar1, normalizarTexto, numero } from './planilha/valores.js';

export const COLUNAS_NOTAS = ['cpf', 'escola', 'turma', 'ano_letivo', 'disciplina', 'nota'] as const;

export interface NotaValida {
  cpf: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  disciplina: string;
  nota: number;
}

export function validarLinhaNota(v: Record<string, string>): ResultadoLinha<NotaValida> {
  const base = validarBase(v, COLUNAS_NOTAS);
  if (!base.ok) return base;
  const { cpf, escola, turma, anoLetivo, contexto } = base.dados;
  const discBruta = v.disciplina ?? '';
  const notaBruta = v.nota ?? '';

  const disciplina = disciplinasDa(contexto.etapaCod).find((d) => normalizarTexto(d) === normalizarTexto(discBruta));
  if (!disciplina) return { ok: false, motivo: `Disciplina "${discBruta}" não existe no ${contexto.etapa}.` };

  const n = numero(notaBruta);
  if (n === null || n < 0 || n > 10) {
    return { ok: false, motivo: `Nota inválida: "${notaBruta}" (use um número de 0 a 10).` };
  }
  return { ok: true, dados: { cpf, escola, turma, anoLetivo, disciplina, nota: arredondar1(n) } };
}
