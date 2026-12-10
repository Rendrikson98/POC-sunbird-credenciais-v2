import { describe, expect, it } from 'vitest';
import { chaveMatricula, type Situacao } from '../dominio/matricula.js';
import type {
  LoteGravado,
  LoteNovo,
  RegistrosLote,
  RepositorioMatriculas,
} from '../portas/repositorio-matriculas.js';
import { importarPlanilha } from './importar-planilha.js';
import { listarLotes } from './listar-lotes.js';
import { zerarDados } from './zerar-dados.js';

const CAB = 'cpf,nome,data_nascimento,escola,turma,ano_letivo,situacao';
const OK = (cpf: string) => `${cpf},Ana Souza,2012-03-04,AL-MCZ-01,EF6A-M,2026,ativa`;

function repoFalso(situacoes: Record<string, Situacao> = {}) {
  const chamadas: { lote: LoteNovo; registros: RegistrosLote }[] = [];
  const consultas: number[] = [];
  const gravado = (lote: LoteNovo, n: number): LoteGravado => ({
    id: 'lote-1',
    tipo: lote.tipo,
    arquivo: lote.arquivo,
    recebidoEm: '2026-01-01T00:00:00.000Z',
    total: lote.total,
    aceitas: n,
    rejeitadas: lote.rejeicoes.length,
    novas: n,
    atualizadas: 0,
    rejeicoes: lote.rejeicoes,
  });
  const repo: RepositorioMatriculas = {
    ativaNoAno: async () => false,
    matricularManual: async () => ({ tipo: 'repetida' }),
    transferir: async () => ({ tipo: 'origem-inativa' }),
    gravarLote: async (lote, registros) => {
      chamadas.push({ lote, registros });
      return gravado(lote, registros.itens.length);
    },
    situacoesDasMatriculas: async (chaves) => {
      consultas.push(chaves.length);
      return new Map(
        chaves.flatMap((c) => {
          const s = situacoes[chaveMatricula(c)];
          return s ? [[chaveMatricula(c), s] as const] : [];
        }),
      );
    },
    listarLotes: async () => [
      gravado({ tipo: 'matricula', arquivo: 'a.csv', total: 0, rejeicoes: [] }, 0),
    ],
    zerar: async () => ({
      alunos: 2,
      matriculas: 3,
      lotes: 1,
      lotesEmissao: 0,
      frequencias: 0,
      notas: 0,
      conclusoes: 0, credenciais: 0,
    }),
  };
  return { repo, chamadas, consultas };
}

const entrada = (conteudo: string) => ({ tipo: 'matricula' as const, arquivo: 'a.csv', conteudo });

describe('importarPlanilha', () => {
  it('recusa arquivo vazio sem chamar a porta', async () => {
    const { repo, chamadas } = repoFalso();
    expect(await importarPlanilha(repo, entrada('  \n'))).toEqual({
      recusada: 'O arquivo está vazio.',
    });
    expect(chamadas).toHaveLength(0);
  });

  it('recusa coluna faltando sem chamar a porta', async () => {
    const { repo, chamadas } = repoFalso();
    const r = await importarPlanilha(repo, entrada('cpf,nome\n52998224725,Ana'));
    expect(r).toEqual({
      recusada: 'Faltam colunas: data_nascimento, escola, turma, ano_letivo, situacao.',
      colunasFaltando: ['data_nascimento', 'escola', 'turma', 'ano_letivo', 'situacao'],
    });
    expect(chamadas).toHaveLength(0);
  });

  it('envia só as válidas, com rejeições numeradas pela linha do arquivo', async () => {
    const { repo, chamadas } = repoFalso();
    // linha 2 válida, 3 em branco, 4 CPF inválido, 5 válida
    const csv = [CAB, OK('52998224725'), '', OK('11111111111'), OK('52998224725')].join('\n');
    const r = await importarPlanilha(repo, entrada(csv));
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]!.registros.itens).toHaveLength(2);
    expect(chamadas[0]!.lote).toMatchObject({ tipo: 'matricula', arquivo: 'a.csv', total: 3 });
    expect(chamadas[0]!.lote.rejeicoes).toHaveLength(1);
    expect(chamadas[0]!.lote.rejeicoes[0]!.linha).toBe(4);
    expect('lote' in r && r.lote.rejeitadas).toBe(1);
  });

  it('matrícula não consulta situações', async () => {
    const { repo, consultas } = repoFalso();
    await importarPlanilha(repo, entrada([CAB, OK('52998224725')].join('\n')));
    expect(consultas).toHaveLength(0);
  });
});

describe('importarPlanilha: histórico', () => {
  const NOTAS = 'cpf,escola,turma,ano_letivo,disciplina,nota';
  const nota = (cpf: string, turma = 'EF6A-M') =>
    `${cpf},AL-MCZ-01,${turma},2026,Língua Portuguesa,8`;
  const MAT = chaveMatricula({ cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF6A-M' });
  const em = (tipo: 'notas' | 'frequencia' | 'concluintes', conteudo: string) => ({
    tipo,
    arquivo: 'h.csv',
    conteudo,
  });

  it('notas: grava só as válidas com matrícula e rejeita sem matrícula, na ordem das linhas', async () => {
    const { repo, chamadas, consultas } = repoFalso({ [MAT]: 'ativa' });
    // 2 válida, 3 CPF inválido, 4 sem matrícula, 5 válida
    const csv = [
      NOTAS,
      nota('52998224725'),
      nota('11111111111'),
      nota('11122230109'),
      nota('52998224725'),
    ].join('\n');
    const r = await importarPlanilha(repo, em('notas', csv));
    expect(consultas).toEqual([2]);
    expect(chamadas[0]!.registros.tipo).toBe('notas');
    expect(chamadas[0]!.registros.itens).toHaveLength(2);
    const rej = chamadas[0]!.lote.rejeicoes;
    expect(rej.map((x) => x.linha)).toEqual([3, 4]);
    expect(rej[1]!.motivo).toBe(
      'Nenhuma matrícula encontrada para CPF 11122230109, escola AL-MCZ-01 e turma EF6A-M. Envie antes a planilha de matrícula.',
    );
    expect('lote' in r && r.lote.aceitas).toBe(2);
  });

  it('concluintes: rejeita matrícula transferida e aceita ativa', async () => {
    const { repo, chamadas } = repoFalso({
      [MAT]: 'transferida',
      [chaveMatricula({ cpf: '11122230109', escola: 'AL-MCZ-01', turma: 'EF6A-M' })]: 'ativa',
    });
    const l = (cpf: string) => `${cpf},AL-MCZ-01,EF6A-M,2026,2026-12-10`;
    await importarPlanilha(
      repo,
      em(
        'concluintes',
        ['cpf,escola,turma,ano_letivo,data_conclusao', l('52998224725'), l('11122230109')].join(
          '\n',
        ),
      ),
    );
    expect(chamadas[0]!.registros).toMatchObject({
      tipo: 'concluintes',
      itens: [{ cpf: '11122230109' }],
    });
    expect(chamadas[0]!.lote.rejeicoes).toEqual([
      { linha: 2, motivo: 'Matrícula transferida não pode ser concluída.' },
    ]);
  });

  it('frequência enviada como matrícula é recusada pelas colunas', async () => {
    const { repo, chamadas } = repoFalso();
    const csv =
      'cpf,escola,turma,ano_letivo,aulas_dadas,faltas,percentual\n52998224725,AL-MCZ-01,EF6A-M,2026,200,5,97.5';
    const r = await importarPlanilha(repo, entrada(csv));
    expect(r).toMatchObject({ colunasFaltando: ['nome', 'data_nascimento', 'situacao'] });
    expect(chamadas).toHaveLength(0);
  });
});

describe('listarLotes e zerarDados', () => {
  it('delegam à porta', async () => {
    const { repo } = repoFalso();
    expect(await listarLotes(repo)).toHaveLength(1);
    expect(await zerarDados(repo)).toEqual({
      alunos: 2,
      matriculas: 3,
      lotes: 1,
      lotesEmissao: 0,
      frequencias: 0,
      notas: 0,
      conclusoes: 0, credenciais: 0,
    });
  });
});
