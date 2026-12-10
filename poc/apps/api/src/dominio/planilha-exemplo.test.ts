import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { colunasFaltando, lerCsv } from './planilha/ler-csv.js';
import { PLANILHAS } from './planilha/tipos.js';
import { validarLinhaMatricula } from './matricula.js';

const exemplo = (nome: string) => readFileSync(new URL(`../../../../exemplos/${nome}`, import.meta.url), 'utf8');
const texto = exemplo('01-matriculas.csv');

describe('planilha de exemplo 01-matriculas.csv', () => {
  it('tem 550 linhas válidas, sem rejeição, com CPFs distintos', () => {
    const lido = lerCsv(texto);
    if ('erro' in lido) throw new Error(lido.erro);
    expect(lido.linhas).toHaveLength(550);

    const resultados = lido.linhas.map((l) => ({ numero: l.numero, r: validarLinhaMatricula(l.valores) }));
    const rejeicoes = resultados.flatMap(({ numero, r }) => (r.ok ? [] : [`linha ${numero}: ${r.motivo}`]));
    expect(rejeicoes).toEqual([]);

    const cpfs = resultados.flatMap(({ r }) => (r.ok ? [r.dados.cpf] : []));
    expect(new Set(cpfs).size).toBe(550);
  });
});

const casos = [
  ['02-frequencia.csv', 'frequencia'],
  ['03-notas-parcial.csv', 'notas'],
  ['04-concluintes-2025.csv', 'concluintes'],
  ['05-notas-atualizacao.csv', 'notas'],
  ['06-concluintes-2026.csv', 'concluintes'],
] as const;

describe.each(casos)('planilha de exemplo %s', (arquivo, tipo) => {
  it('tem as colunas obrigatórias e nenhuma linha rejeitada', () => {
    const lido = lerCsv(exemplo(arquivo));
    if ('erro' in lido) throw new Error(lido.erro);
    const planilha = PLANILHAS[tipo];
    expect(colunasFaltando(planilha.colunas, lido.colunas)).toEqual([]);

    const rejeicoes = lido.linhas.flatMap((l) => {
      const r = planilha.validar(l.valores);
      return r.ok ? [] : [`linha ${l.numero}: ${r.motivo}`];
    });
    expect(rejeicoes).toEqual([]);
  });
});

it('nenhum CSV de exemplos usa o CPF antigo 111222333NN', () => {
  const dir = new URL('../../../../exemplos/', import.meta.url);
  const comAntigo = readdirSync(dir)
    .filter((f) => f.endsWith('.csv'))
    .filter((f) => /111222333\d\d/.test(readFileSync(new URL(f, dir), 'utf8')));
  expect(comAntigo).toEqual([]);
});
