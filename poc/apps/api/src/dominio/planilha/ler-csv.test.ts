import { describe, expect, it } from 'vitest';
import { colunasFaltando, lerCsv } from './ler-csv.js';

const ok = (r: ReturnType<typeof lerCsv>) => {
  if ('erro' in r) throw new Error(r.erro);
  return r;
};

describe('lerCsv', () => {
  it('lê vírgula e ponto e vírgula', () => {
    expect(ok(lerCsv('a,b\n1,2')).linhas[0]?.valores).toEqual({ a: '1', b: '2' });
    expect(ok(lerCsv('a;b\n1;2')).linhas[0]?.valores).toEqual({ a: '1', b: '2' });
  });

  it('respeita aspas com vírgula, quebra de linha e aspas duplas', () => {
    const r = ok(lerCsv('a,b\n"Silva, Ana","x\ny ""z"""\n'));
    expect(r.linhas).toHaveLength(1);
    expect(r.linhas[0]?.valores).toEqual({ a: 'Silva, Ana', b: 'x\ny "z"' });
  });

  it('ignora BOM e linhas em branco', () => {
    const r = ok(lerCsv('\uFEFFa,b\r\n\r\n1,2\r\n   ,  \r\n3,4\r\n'));
    expect(r.colunas).toEqual(['a', 'b']);
    expect(r.linhas.map((l) => l.valores.a)).toEqual(['1', '3']);
  });

  it('numera a partir da linha 2, com o cabeçalho na 1', () => {
    expect(ok(lerCsv('a\nx\ny\nz')).linhas.map((l) => l.numero)).toEqual([2, 3, 4]);
  });

  it('numera pela linha do arquivo, mesmo com linha em branco e quebra dentro de aspas', () => {
    const r = ok(lerCsv('a,b\r\n\r\n1,"x\r\ny"\r\n2,z\n'));
    expect(r.linhas.map((l) => l.numero)).toEqual([3, 5]);
  });

  it('normaliza o cabeçalho', () => {
    expect(ok(lerCsv('CPF;Nome;Data Nascimento;Ano-Letivo;Situação\n')).colunas).toEqual([
      'cpf', 'nome', 'data_nascimento', 'ano_letivo', 'situacao',
    ]);
  });

  it('devolve erro para arquivo vazio', () => {
    expect(lerCsv('')).toEqual({ erro: 'O arquivo está vazio.' });
    expect(lerCsv('\n  \n')).toHaveProperty('erro');
  });
});

describe('colunasFaltando', () => {
  it('lista as que não vieram', () => {
    expect(colunasFaltando(['a', 'b', 'c'], ['a', 'c'])).toEqual(['b']);
    expect(colunasFaltando(['a'], ['a', 'x'])).toEqual([]);
  });
});
