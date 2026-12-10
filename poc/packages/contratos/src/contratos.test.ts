import { describe, expect, it } from 'vitest';
import {
  AlunoResumo,
  Catalogo,
  DetalheAluno,
  EmissaoCredencial,
  EmissaoCriada,
  EnvioPlanilha,
  ErroResposta,
  FiltroAlunos,
  ListaEmissoes,
  ListaLotes,
  NovaEmissao,
  PedidoRevogacao,
  PaginaAlunos,
  ResumoLote,
  ResumoZerar,
} from './index.js';

const lote = {
  id: 'a1',
  tipo: 'matricula',
  arquivo: 'm.csv',
  recebidoEm: '2026-01-01T00:00:00.000Z',
  total: 3,
  aceitas: 2,
  rejeitadas: 1,
  novas: 1,
  atualizadas: 1,
  rejeicoes: [{ linha: 3, motivo: 'CPF inválido' }],
};

describe('contratos de planilhas e erros', () => {
  it('EnvioPlanilha aceita os quatro tipos e recusa boletim ou arquivo vazio', () => {
    expect(
      EnvioPlanilha.safeParse({ tipo: 'matricula', arquivo: 'a.csv', conteudo: '' }).success,
    ).toBe(true);
    expect(
      EnvioPlanilha.safeParse({ tipo: 'notas', arquivo: 'a.csv', conteudo: 'x' }).success,
    ).toBe(true);
    expect(
      EnvioPlanilha.safeParse({ tipo: 'boletim', arquivo: 'a.csv', conteudo: 'x' }).success,
    ).toBe(false);
    expect(EnvioPlanilha.safeParse({ tipo: 'matricula', arquivo: '', conteudo: 'x' }).success).toBe(
      false,
    );
  });

  it('ResumoLote completo é aceito e incompleto não', () => {
    expect(ResumoLote.safeParse(lote).success).toBe(true);
    expect(ListaLotes.safeParse([lote]).success).toBe(true);
    expect(ResumoLote.safeParse({ ...lote, novas: undefined }).success).toBe(false);
  });

  it('ResumoZerar e ErroResposta', () => {
    expect(
      ResumoZerar.safeParse({
        alunos: 1,
        matriculas: 2,
        frequencias: 3,
        notas: 4,
        conclusoes: 5,
        credenciais: 0,
        lotes: 6,
        lotesEmissao: 0,
      }).success,
    ).toBe(true);
    expect(ResumoZerar.safeParse({ alunos: 1, matriculas: 2, lotes: 3 }).success).toBe(false);
    expect(ErroResposta.safeParse({ erro: 'x', colunasFaltando: ['cpf'] }).success).toBe(true);
    expect(ErroResposta.safeParse({}).success).toBe(false);
  });

  it('Catalogo exige as duas etapas em disciplinas', () => {
    const vazio = {
      estados: [],
      municipios: [],
      escolas: [],
      turmas: [],
      etapas: [],
      turnos: [],
      disciplinas: { EF: [], EM: [] },
    };
    expect(Catalogo.safeParse(vazio).success).toBe(true);
    expect(Catalogo.safeParse({ ...vazio, disciplinas: { EF: [] } }).success).toBe(false);
  });
});

const matricula = {
  numero: '1',
  escola: 'E1',
  escolaNome: 'Escola Um',
  turma: 'T1',
  turmaNome: 'Turma 1',
  anoLetivo: 2026,
  situacao: 'ativa',
};

describe('contratos de alunos', () => {
  it('FiltroAlunos usa os padrões e converte a querystring', () => {
    expect(FiltroAlunos.parse({})).toMatchObject({ pagina: 1, tamanho: 50 });
    expect(FiltroAlunos.parse({ pagina: '2', tamanho: '100' })).toMatchObject({
      pagina: 2,
      tamanho: 100,
    });
  });

  it('FiltroAlunos recusa valores fora do limite ou desconhecidos', () => {
    expect(FiltroAlunos.safeParse({ tamanho: '500' }).success).toBe(false);
    expect(FiltroAlunos.safeParse({ pagina: '0' }).success).toBe(false);
    expect(FiltroAlunos.safeParse({ situacao: 'x' }).success).toBe(false);
  });

  it('PaginaAlunos aceita uma página com e sem matrícula', () => {
    const pagina = {
      itens: [
        {
          cpf: '11122233344',
          nome: 'Ana',
          dataNascimento: '2010-01-01',
          matriculaAtual: matricula,
          credencialEscolar: 'recebida',
          credencialEscolarDesatualizada: true,
        },
        { cpf: '55566677788', nome: 'Bruno', dataNascimento: '2011-02-02', matriculaAtual: null, credencialEscolar: null, credencialEscolarDesatualizada: false },
      ],
      total: 2,
      pagina: 1,
      tamanho: 50,
    };
    expect(PaginaAlunos.safeParse(pagina).success).toBe(true);
  });

  it('DetalheAluno aceita histórico completo e matrícula sem notas', () => {
    const detalhe = {
      cpf: '11122233344',
      nome: 'Ana',
      dataNascimento: '2010-01-01',
      matriculas: [
        {
          ...matricula,
          situacao: 'concluida',
          etapa: 'EM',
          frequencias: [{ anoLetivo: 2025, aulasDadas: 800, faltas: 20, percentual: 97.5 }],
          notas: [{ anoLetivo: 2025, disciplina: 'Matemática', nota: 8.5 }],
          conclusao: { anoLetivo: 2025, dataConclusao: '2025-12-15' },
        },
        { ...matricula, etapa: null, frequencias: [], notas: [], conclusao: null },
      ],
    };
    expect(DetalheAluno.safeParse(detalhe).success).toBe(true);
  });

  it('credenciais: NovaEmissao, EmissaoCredencial e ListaEmissoes', () => {
    expect(NovaEmissao.safeParse({ tipo: 'escolar', matricula: '2026-000001' }).success).toBe(true);
    expect(NovaEmissao.safeParse({ tipo: 'certificado', matricula: 'x' }).success).toBe(true);
    expect(NovaEmissao.safeParse({ tipo: 'outro', matricula: 'x' }).success).toBe(false);
    expect(NovaEmissao.safeParse({ tipo: 'escolar', matricula: '' }).success).toBe(false);
    const e = {
      id: '8f14e45f-ceea-467a-9575-0f3b2a1c0d11',
      tipo: 'escolar',
      numeroMatricula: '2026-000001',
      situacao: 'ofertada',
      emitidaEm: '2026-03-01T10:00:00.000Z',
      expiraEm: '2026-03-02T10:00:00.000Z',
      recebidaEm: null,
      revogadaEm: null,
      motivoRevogacao: null,
      ofertaUri: 'openid-credential-offer://?x=1',
      desatualizada: false,
    };
    expect(EmissaoCredencial.safeParse(e).success).toBe(true);
    expect(EmissaoCriada.safeParse({ ...e, revogacao: 'pendente' }).success).toBe(true);
    expect(EmissaoCriada.safeParse({ ...e, revogacao: 'talvez' }).success).toBe(false);
    expect(EmissaoCredencial.safeParse({ ...e, situacao: 'revogada', revogadaEm: '2026-03-02T10:00:00.000Z', motivoRevogacao: 'x' }).success).toBe(true);
    expect(EmissaoCredencial.safeParse({ ...e, situacao: 'substituida' }).success).toBe(true);
    expect(EmissaoCredencial.safeParse({ ...e, desatualizada: undefined }).success).toBe(false);
    expect(EmissaoCredencial.safeParse({ ...e, situacao: 'cancelada' }).success).toBe(false);
    expect(EmissaoCredencial.safeParse({ ...e, revogadaEm: undefined }).success).toBe(false);
    expect(PedidoRevogacao.safeParse({ motivo: 'x' }).success).toBe(true);
    expect(PedidoRevogacao.safeParse({ motivo: '' }).success).toBe(false);
    expect(PedidoRevogacao.safeParse({ motivo: 'x'.repeat(501) }).success).toBe(false);
    expect(AlunoResumo.safeParse({ cpf: 'c', nome: 'n', dataNascimento: 'd', matriculaAtual: null }).success).toBe(false);
    expect(AlunoResumo.safeParse({ cpf: 'c', nome: 'n', dataNascimento: 'd', matriculaAtual: null, credencialEscolar: 'revogada', credencialEscolarDesatualizada: false }).success).toBe(true);
    expect(EmissaoCredencial.safeParse({ ...e, id: 'x' }).success).toBe(false);
    expect(ListaEmissoes.safeParse({ itens: [e] }).success).toBe(true);
  });
});
