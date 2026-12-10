import { describe, expect, it } from 'vitest';
import { avaliarMatriculaPorCertificado, montarCertificadoConclusao, podeEmitirCertificado } from './certificado-conclusao.js';
import type { Avaliacao } from './apresentacao.js';
import type { AlunoParaCredencial } from './credencial-escolar.js';

const ALUNO: AlunoParaCredencial = {
  cpf: '52998224725',
  nome: 'Ana Souza',
  dataNascimento: '2010-03-12',
  matriculas: [
    {
      numero: '2025-000001', escola: 'AL-MCZ-01', turma: 'EF9A-M', anoLetivo: 2025,
      frequencias: [{ anoLetivo: 2025, percentual: 92.5 }],
      notas: [{ anoLetivo: 2025, disciplina: 'Matemática', nota: 8 }],
    },
  ],
};

describe('montarCertificadoConclusao', () => {
  const dados = montarCertificadoConclusao({ aluno: ALUNO, numeroMatricula: '2025-000001', dataConclusao: '2025-12-12', idEmissao: 'e1' });

  it('traz a conclusão, o contexto da turma e o histórico, sem validade', () => {
    expect(dados).toMatchObject({
      idEmissao: 'e1', numeroMatricula: '2025-000001', nomeCompleto: 'Ana Souza', cpf: '52998224725',
      escola: 'Escola Municipal Jaraguá', municipio: 'Maceió', estado: 'Alagoas', etapa: 'Ensino Fundamental',
      serie: '9º ano', turno: 'Manhã', anoLetivo: 2025, dataConclusao: '2025-12-12',
    });
    expect(dados.historico).toEqual([
      { anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '9º ano', escola: 'Escola Municipal Jaraguá', frequencia: 92.5, disciplinas: [{ disciplina: 'Matemática', nota: 8 }] },
    ]);
    expect(dados).not.toHaveProperty('validoAte');
    expect(dados).not.toHaveProperty('situacaoMatricula');
  });

  it('matrícula de outro aluno falha', () => {
    expect(() => montarCertificadoConclusao({ aluno: ALUNO, numeroMatricula: 'X', dataConclusao: '2025-12-12', idEmissao: 'e' })).toThrow();
  });
});

describe('podeEmitirCertificado', () => {
  it('só concluída com data de conclusão e sem certificado vigente', () => {
    expect(podeEmitirCertificado('concluida', '2025-12-12', false)).toBeNull();
    expect(podeEmitirCertificado('ativa', null, false)).toBe('Só matrícula concluída recebe o Certificado de Conclusão.');
    expect(podeEmitirCertificado('concluida', null, false)).toBe('Só matrícula concluída recebe o Certificado de Conclusão.');
    expect(podeEmitirCertificado('concluida', '2025-12-12', true)).toBe('A matrícula já tem um Certificado de Conclusão vigente.');
  });
});

describe('avaliarMatriculaPorCertificado', () => {
  const aceita: Avaliacao = { decisao: 'aceita', motivos: [], campos: [] };
  const origem = { escola: 'AL-MCZ-01', turma: 'EF9A-M', anoLetivo: 2025, situacao: 'concluida' as const };
  const avaliar = (p: Partial<Parameters<typeof avaliarMatriculaPorCertificado>[0]> = {}) =>
    avaliarMatriculaPorCertificado({ avaliacao: aceita, origem, escolaDestino: 'AL-MCZ-03', ativaNoAno: false, ...p });

  it('aceita o 9º ano numa escola com a 1ª série do Ensino Médio: ano 2026 e a turma da manhã sugerida', () => {
    const r = avaliar();
    expect(r).toMatchObject({ decisao: 'aceita', motivos: [], anoLetivo: 2026, sugerida: 'EM1A-M' });
    expect(r.turmas.map((t) => t.cod)).toEqual(['EM1A-M', 'EM1B-N', 'EM1C-I']);
  });

  it('sem turma no mesmo turno, sugere a primeira', () => {
    expect(avaliar({ origem: { ...origem, turma: 'EF9B-T' } }).sugerida).toBe('EM1A-M');
  });

  it('dentro do Fundamental, a série seguinte é a do mesmo ano + 1', () => {
    const r = avaliar({ origem: { ...origem, turma: 'EF5B-T' }, escolaDestino: 'AL-ARA-02' });
    expect(r.turmas.map((t) => t.cod)).toEqual(['EF6A-M', 'EF6B-T']);
    expect(r.sugerida).toBe('EF6B-T');
  });

  it('mantém os motivos da apresentação (certificado revogado)', () => {
    const r = avaliar({ avaliacao: { decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'], campos: [] } });
    expect(r).toMatchObject({ decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'] });
  });

  it('recusa origem inexistente e não concluída', () => {
    expect(avaliar({ origem: null })).toMatchObject({ motivos: ['Matrícula do certificado não encontrada.'], anoLetivo: null });
    expect(avaliar({ origem: { ...origem, situacao: 'ativa' } }).motivos).toEqual(['A matrícula do certificado não está concluída.']);
  });

  it('recusa a 3ª série do Ensino Médio', () => {
    const r = avaliar({ origem: { ...origem, escola: 'AL-MCZ-02', turma: 'EM3A-M' } });
    expect(r.motivos).toEqual(['Não há série seguinte à 3ª série do Ensino Médio.']);
    expect(r.turmas).toEqual([]);
  });

  it('recusa escola que não oferece a série seguinte', () => {
    expect(avaliar({ escolaDestino: 'AL-MCZ-01' }).motivos).toEqual(['A escola não oferece 1ª série do Ensino Médio.']);
  });

  it('recusa quem já tem matrícula ativa no ano seguinte', () => {
    expect(avaliar({ ativaNoAno: true }).motivos).toEqual(['O aluno já tem matrícula ativa em 2026.']);
  });
});
