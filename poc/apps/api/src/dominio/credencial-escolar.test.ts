import { describe, expect, it } from 'vitest';
import {
  historicoMudou,
  podeReemitir,
  montarCredencialEscolar,
  podeEmitirEscolar,
  situacaoAtual,
  type AlunoParaCredencial,
} from './credencial-escolar.js';
import { SITUACOES } from './matricula.js';

const agora = new Date('2026-12-02T12:00:00.123Z');

const aluno: AlunoParaCredencial = {
  cpf: '12345678909',
  nome: 'Maria "Mari" da Silva',
  dataNascimento: '2012-03-04',
  matriculas: [
    {
      numero: 'M2026',
      escola: 'AL-MCZ-01',
      turma: 'EF6A-M',
      anoLetivo: 2026,
      frequencias: [],
      notas: [],
    },
    {
      numero: 'M2025',
      escola: 'AL-MCZ-01',
      turma: 'EF5B-T',
      anoLetivo: 2025,
      frequencias: [{ anoLetivo: 2025, percentual: 91.5 }],
      notas: [
        { anoLetivo: 2025, disciplina: 'Matemática', nota: 8.5 },
        { anoLetivo: 2025, disciplina: 'Arte', nota: 9 },
        { anoLetivo: 2025, disciplina: 'Ciências', nota: 7 },
      ],
    },
  ],
};

const montar = (a = aluno, numero = 'M2026') =>
  montarCredencialEscolar({ aluno: a, numeroMatricula: numero, agora, idEmissao: 'id-1' });

describe('montarCredencialEscolar', () => {
  it('monta os dados da matrícula pelo catálogo', () => {
    const d = montar();
    expect(d).toMatchObject({
      idEmissao: 'id-1',
      numeroMatricula: 'M2026',
      nomeCompleto: 'Maria "Mari" da Silva',
      cpf: '12345678909',
      dataNascimento: '2012-03-04',
      escola: 'Escola Municipal Jaraguá',
      municipio: 'Maceió',
      estado: 'Alagoas',
      etapa: 'Ensino Fundamental',
      serie: '6º ano',
      turma: '6º ano A (manhã)',
      turno: 'Manhã',
      anoLetivo: 2026,
      situacaoMatricula: 'ATIVA',
      validoAte: '2026-12-31T23:59:59Z',
      historicoConsolidadoEm: '2026-12-02T12:00:00Z',
    });
  });

  it('histórico só com anos que têm notas, disciplinas em ordem alfabética e frequência do ano', () => {
    const { historico } = montar();
    expect(historico).toEqual([
      {
        anoLetivo: 2025,
        etapa: 'Ensino Fundamental',
        serie: '5º ano',
        escola: 'Escola Municipal Jaraguá',
        frequencia: 91.5,
        disciplinas: [
          { disciplina: 'Arte', nota: 9 },
          { disciplina: 'Ciências', nota: 7 },
          { disciplina: 'Matemática', nota: 8.5 },
        ],
      },
    ]);
  });

  it('omite a chave frequencia quando não há frequência no ano', () => {
    const a: AlunoParaCredencial = {
      ...aluno,
      matriculas: [aluno.matriculas[0]!, { ...aluno.matriculas[1]!, frequencias: [] }],
    };
    expect('frequencia' in montar(a).historico[0]!).toBe(false);
  });

  it('histórico de dois anos em ordem crescente', () => {
    const a: AlunoParaCredencial = {
      ...aluno,
      matriculas: [
        { ...aluno.matriculas[0]!, notas: [{ anoLetivo: 2026, disciplina: 'Arte', nota: 10 }] },
        aluno.matriculas[1]!,
      ],
    };
    expect(montar(a).historico.map((h) => h.anoLetivo)).toEqual([2025, 2026]);
  });

  it('matrícula sem notas e sem histórico gera histórico vazio', () => {
    const a: AlunoParaCredencial = { ...aluno, matriculas: [aluno.matriculas[0]!] };
    expect(montar(a).historico).toEqual([]);
  });

  it('no mesmo ano vence a matrícula que vem primeiro (a mais recente)', () => {
    const a: AlunoParaCredencial = {
      ...aluno,
      matriculas: [
        aluno.matriculas[0]!,
        { ...aluno.matriculas[1]!, numero: 'N2', escola: 'AL-MCZ-03', turma: 'EF5A-M', notas: [], frequencias: [] },
        aluno.matriculas[1]!,
      ],
    };
    const h = montar(a).historico[0]!;
    expect(h.escola).toBe('Escola Municipal Monteiro Lobato');
    expect(h.disciplinas).toHaveLength(3);
    expect('frequencia' in h).toBe(false);
  });

  it('usa os códigos quando a turma não está no catálogo', () => {
    const a: AlunoParaCredencial = {
      ...aluno,
      matriculas: [{ ...aluno.matriculas[0]!, escola: 'XX-00-00', turma: 'ZZ' }],
    };
    const d = montar(a);
    expect(d.escola).toBe('XX-00-00');
    expect(d.turma).toBe('ZZ');
  });

  it('lança quando a matrícula não é do aluno', () => {
    expect(() => montar(aluno, 'OUTRA')).toThrow();
  });
});

describe('podeEmitirEscolar', () => {
  it('só ativa, sem vigente', () => {
    expect(podeEmitirEscolar('ativa', false)).toBeNull();
    expect(podeEmitirEscolar('ativa', true)).toBe('A matrícula já tem uma Credencial Escolar vigente.');
    for (const s of SITUACOES.filter((x) => x !== 'ativa')) {
      expect(podeEmitirEscolar(s, false)).toBe('Só matrícula ativa recebe a Credencial Escolar.');
      expect(podeEmitirEscolar(s, true)).toBe('Só matrícula ativa recebe a Credencial Escolar.');
    }
  });
});

describe('situacaoAtual', () => {
  const expiraEm = new Date('2026-12-02T12:00:00Z');
  it('ofertada vencida vira expirada; no prazo e demais ficam', () => {
    expect(situacaoAtual({ situacao: 'ofertada', expiraEm }, new Date('2026-12-02T12:00:01Z'))).toBe('expirada');
    expect(situacaoAtual({ situacao: 'ofertada', expiraEm }, new Date('2026-12-02T11:59:59Z'))).toBe('ofertada');
    expect(situacaoAtual({ situacao: 'recebida', expiraEm }, new Date('2027-01-01T00:00:00Z'))).toBe('recebida');
    expect(situacaoAtual({ situacao: 'expirada', expiraEm }, new Date('2026-01-01T00:00:00Z'))).toBe('expirada');
  });
});

describe('historicoMudou', () => {
  const h = [{ anoLetivo: 2024, etapa: 'e', serie: 's', escola: 'x', frequencia: 90, disciplinas: [{ disciplina: 'Arte', nota: 7 }] }];
  it('igual, mesmo com chaves em outra ordem, não mudou', () => {
    const emitido = [{ disciplinas: [{ nota: 7, disciplina: 'Arte' }], frequencia: 90, escola: 'x', serie: 's', etapa: 'e', anoLetivo: 2024 }];
    expect(historicoMudou(emitido, h)).toBe(false);
  });
  it('nota, ano ou frequência diferentes mudaram', () => {
    const nota = [{ ...h[0]!, disciplinas: [{ disciplina: 'Arte', nota: 8 }] }];
    expect(historicoMudou(nota, h)).toBe(true);
    expect(historicoMudou(h, [...h, { ...h[0]!, anoLetivo: 2025 }])).toBe(true);
    expect(historicoMudou([{ ...h[0]!, frequencia: undefined }], h)).toBe(true);
    expect(historicoMudou(undefined, h)).toBe(true);
  });
});

describe('podeReemitir', () => {
  const agora = new Date('2026-12-02T12:00:00Z');
  const futuro = new Date('2026-12-03T12:00:00Z');
  const base = { situacao: 'recebida' as const, expiraEm: futuro, desatualizada: true };
  const msgEmissao = 'Só credencial vigente e desatualizada pode ser reemitida.';
  it('aceita recebida ou ofertada no prazo, desatualizada, matrícula ativa', () => {
    expect(podeReemitir(base, 'ativa', agora)).toBeNull();
    expect(podeReemitir({ ...base, situacao: 'ofertada' }, 'ativa', agora)).toBeNull();
  });
  it('recusa emissão não vigente ou em dia', () => {
    expect(podeReemitir({ ...base, desatualizada: false }, 'ativa', agora)).toBe(msgEmissao);
    expect(podeReemitir({ ...base, situacao: 'ofertada', expiraEm: new Date('2026-12-01T00:00:00Z') }, 'ativa', agora)).toBe(msgEmissao);
    for (const s of ['revogada', 'expirada', 'substituida'] as const)
      expect(podeReemitir({ ...base, situacao: s }, 'ativa', agora)).toBe(msgEmissao);
  });
  it('recusa matrícula não ativa, depois da emissão', () => {
    expect(podeReemitir(base, 'transferida', agora)).toBe('Só matrícula ativa recebe a Credencial Escolar.');
    expect(podeReemitir({ ...base, desatualizada: false }, 'transferida', agora)).toBe(msgEmissao);
  });
});
