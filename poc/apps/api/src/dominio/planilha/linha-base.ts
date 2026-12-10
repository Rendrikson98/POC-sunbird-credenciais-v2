import { cpfValido, normalizarCpf } from '../cpf.js';
import { contextoDaTurma, type ContextoTurma } from '../catalogo.js';
import { anoLetivo } from './valores.js';

export type ResultadoLinha<T> = { ok: true; dados: T } | { ok: false; motivo: string };

export interface DadosBase {
  cpf: string;
  escola: string;
  turma: string;
  anoLetivo: number;
  contexto: ContextoTurma;
}

// Parte comum a todos os tipos: campos vazios, CPF, escola/turma do catálogo e ano letivo (nessa ordem).
export function validarBase(valores: Record<string, string>, colunas: readonly string[]): ResultadoLinha<DadosBase> {
  const vazios = colunas.filter((c) => !valores[c]);
  if (vazios.length) return { ok: false, motivo: `Campo obrigatório vazio: ${vazios.join(', ')}.` };

  const cpfBruto = valores.cpf ?? '';
  const cpf = normalizarCpf(cpfBruto);
  if (!cpfValido(cpf)) {
    return { ok: false, motivo: `CPF inválido: "${cpfBruto}" (precisa ter 11 dígitos e dígitos verificadores corretos).` };
  }

  const escolaBruta = valores.escola ?? '';
  const turmaBruta = valores.turma ?? '';
  const escola = escolaBruta.toUpperCase();
  const turma = turmaBruta.toUpperCase();
  const contexto = contextoDaTurma(escola, turma);
  if (!contexto) {
    return { ok: false, motivo: `Escola ou turma fora do catálogo: escola "${escolaBruta}", turma "${turmaBruta}".` };
  }

  const anoBruto = valores.ano_letivo ?? '';
  const ano = anoLetivo(anoBruto);
  if (ano === null) return { ok: false, motivo: `Ano letivo inválido: "${anoBruto}".` };

  return { ok: true, dados: { cpf, escola, turma, anoLetivo: ano, contexto } };
}
