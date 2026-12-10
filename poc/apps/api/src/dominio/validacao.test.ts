import { describe, expect, it } from 'vitest';
import { dadosPublicos, mascararCpf, situacaoPorChecks, situacaoPorVerificacao } from './validacao.js';

describe('mascararCpf', () => {
  it('mostra só os seis dígitos do meio', () => {
    expect(mascararCpf('70000155357')).toBe('***.001.553-**');
    expect(mascararCpf('700.001.553-57')).toBe('***.001.553-**');
  });
  it('CPF malformado não vaza dígitos', () => {
    expect(mascararCpf('123')).toBe('***.***.***-**');
  });
});

describe('dadosPublicos', () => {
  const fonte = {
    idEmissao: 'x', numeroMatricula: '2026-000093', nomeCompleto: 'Ana Souza', cpf: '70000155357',
    dataNascimento: '2010-01-01', escola: 'E1', municipio: 'Maceió', estado: 'AL', etapa: 'Ensino Fundamental',
    serie: '9º ano', turma: 'A', turno: 'M', anoLetivo: 2025, dataConclusao: '2025-12-12', historico: [{ anoLetivo: 2025 }],
  };
  it('devolve só os campos públicos, com o CPF mascarado', () => {
    expect(dadosPublicos(fonte)).toEqual({
      nomeCompleto: 'Ana Souza', cpf: '***.001.553-**', escola: 'E1', municipio: 'Maceió', estado: 'AL',
      etapa: 'Ensino Fundamental', serie: '9º ano', anoLetivo: 2025, dataConclusao: '2025-12-12',
    });
  });
  it('fonte inesperada vira campos vazios', () => {
    expect(dadosPublicos(null)).toMatchObject({ nomeCompleto: '', anoLetivo: 0, cpf: '***.***.***-**' });
  });
});

describe('situacaoPorChecks', () => {
  const ok = { assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } };
  it.each([
    [ok, 'valido'],
    [{ ...ok, assinaturaValida: false }, 'nao_reconhecido'],
    [{ ...ok, validadeOk: false }, 'nao_reconhecido'],
    [{ ...ok, revogacao: { valida: false, erro: false } }, 'revogado'],
    [{ ...ok, revogacao: { valida: true, erro: true } }, 'indeterminado'],
    [{ ...ok, revogacao: null }, 'indeterminado'],
  ] as const)('%j dá %s', (resultado, esperado) => {
    expect(situacaoPorChecks(resultado)).toBe(esperado);
  });
});

describe('situacaoPorVerificacao', () => {
  const emissorConfiavel = 'did:web:emissor.sunbird.test';
  const credencial = { issuer: emissorConfiavel, type: ['VerifiableCredential', 'CertificadoConclusao'] };
  const ok = { assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } };
  const decidir = (resultado: Parameters<typeof situacaoPorVerificacao>[0]['resultado'], c: Record<string, unknown> = credencial) =>
    situacaoPorVerificacao({ resultado, credencial: c, emissorConfiavel });

  it('tudo certo é válido', () => expect(decidir(ok)).toBe('valido'));
  it('emissor como objeto também vale', () => {
    expect(decidir(ok, { ...credencial, issuer: { id: emissorConfiavel } })).toBe('valido');
  });
  it('assinatura inválida, outro emissor ou outro tipo não são reconhecidos', () => {
    expect(decidir({ ...ok, assinaturaValida: false })).toBe('nao_reconhecido');
    expect(decidir(ok, { ...credencial, issuer: 'did:web:outro' })).toBe('nao_reconhecido');
    expect(decidir(ok, { ...credencial, type: ['VerifiableCredential', 'CredencialEscolar'] })).toBe('nao_reconhecido');
    expect(decidir(ok, { issuer: emissorConfiavel })).toBe('nao_reconhecido');
  });
  it('validade vencida não é reconhecida', () => {
    expect(decidir({ ...ok, validadeOk: false })).toBe('nao_reconhecido');
  });
  it('revogação ausente ou com erro é indeterminada', () => {
    expect(decidir({ ...ok, revogacao: null })).toBe('indeterminado');
    expect(decidir({ ...ok, revogacao: { valida: true, erro: true } })).toBe('indeterminado');
  });
  it('revogação inválida é revogado', () => {
    expect(decidir({ ...ok, revogacao: { valida: false, erro: false } })).toBe('revogado');
  });
});
