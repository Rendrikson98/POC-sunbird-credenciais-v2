import { describe, expect, it } from 'vitest';
import { avaliarApresentacao, consultaDcql, MODELO_CERTIFICADO, MODELOS, type CredencialVerificada } from './apresentacao.js';

const EMISSOR = 'did:web:emissor.sunbird.test';
const agora = new Date('2026-06-01T12:00:00Z');
const biblioteca = MODELOS.find((m) => m.id === 'biblioteca')!;
const transporte = MODELOS.find((m) => m.id === 'transporte')!;

function verificada(troca: Partial<CredencialVerificada> = {}, credencial: Record<string, unknown> = {}): CredencialVerificada {
  return {
    credencial: {
      issuer: EMISSOR,
      type: ['VerifiableCredential', 'CredencialEscolar'],
      validUntil: '2026-12-31T23:59:59Z',
      credentialSubject: {
        nomeCompleto: 'Ana Souza',
        escola: 'Escola A',
        anoLetivo: 2026,
        situacaoMatricula: 'ATIVA',
        dataNascimento: '2012-03-04',
        municipio: 'Maceió',
        turma: '6A',
        turno: 'Manhã',
      },
      ...credencial,
    },
    assinaturaValida: true,
    titularValido: true,
    validadeOk: true,
    revogacao: { valida: true, erro: false },
    ...troca,
  };
}

const avaliar = (c: CredencialVerificada | null, modelo = biblioteca) =>
  avaliarApresentacao({ modelo, resultado: { credenciais: c ? [c] : [] }, emissorConfiavel: EMISSOR, agora });

describe('modelos e consulta DCQL', () => {
  it('biblioteca pede os quatro campos e os de conferência, sem credentialSubject no caminho', () => {
    expect(consultaDcql(biblioteca)).toEqual({
      credentials: [
        {
          id: 'CredencialEscolar',
          format: 'ldp_vc',
          meta: { type_values: [['CredencialEscolar']] },
          claims: [
            { path: ['nomeCompleto'] },
            { path: ['escola'] },
            { path: ['anoLetivo'] },
            { path: ['situacaoMatricula'] },
            { path: ['numeroMatricula'] },
            { path: ['validoAte'] },
          ],
        },
      ],
    });
  });

  it('transporte não repete situacaoMatricula e pede a conferência', () => {
    const caminhos = (consultaDcql(transporte).credentials[0]!.claims as { path: string[] }[]).map((c) => c.path[0]);
    expect(caminhos).toEqual([...transporte.campos.map((c) => c.caminho[0]), 'numeroMatricula', 'situacaoMatricula', 'validoAte']);
  });

  it('transporte tem os seis campos', () => {
    expect(transporte.campos.map((c) => c.rotulo)).toEqual([
      'Nome',
      'Data de nascimento',
      'Escola',
      'Município',
      'Turma',
      'Turno',
    ]);
    expect(transporte.campos.map((c) => c.caminho[0])).toEqual([
      'nomeCompleto',
      'dataNascimento',
      'escola',
      'municipio',
      'turma',
      'turno',
    ]);
  });
});

describe('avaliarApresentacao', () => {
  it('aceita credencial em dia, com os campos', () => {
    expect(avaliar(verificada())).toEqual({
      decisao: 'aceita',
      motivos: [],
      campos: [
        { rotulo: 'Nome', valor: 'Ana Souza' },
        { rotulo: 'Escola', valor: 'Escola A' },
        { rotulo: 'Ano letivo', valor: 2026 },
        { rotulo: 'Situação da matrícula', valor: 'ATIVA' },
      ],
    });
  });

  it('aceita para transporte com os seis campos preenchidos', () => {
    const r = avaliar(verificada(), transporte);
    expect(r.decisao).toBe('aceita');
    expect(r.campos).toHaveLength(6);
  });

  it('nenhuma credencial', () => {
    const r = avaliar(null);
    expect(r.decisao).toBe('recusada');
    expect(r.motivos).toEqual(['Nenhuma credencial apresentada.']);
    expect(r.campos.every((c) => c.valor === null)).toBe(true);
  });

  const casos: [string, CredencialVerificada, string][] = [
    ['assinatura inválida', verificada({ assinaturaValida: false }), 'Assinatura da credencial inválida.'],
    ['titular não provado', verificada({ titularValido: false }), 'A apresentação não foi feita pelo titular da credencial.'],
    ['titular ausente', verificada({ titularValido: null }), 'A apresentação não foi feita pelo titular da credencial.'],
    ['emissor desconhecido', verificada({}, { issuer: 'did:web:outro' }), 'Emissor não reconhecido.'],
    ['emissor objeto desconhecido', verificada({}, { issuer: { id: 'did:web:outro' } }), 'Emissor não reconhecido.'],
    ['tipo diferente', verificada({}, { type: ['VerifiableCredential'] }), 'Tipo de credencial diferente do pedido.'],
    ['status com erro', verificada({ revogacao: { valida: false, erro: true } }), 'Não foi possível confirmar que a credencial não foi revogada.'],
    ['revogada', verificada({ revogacao: { valida: false, erro: false } }), 'Credencial revogada pelo emissor.'],
    ['sem status', verificada({ revogacao: null }), 'Credencial revogada pelo emissor.'],
    ['validade do verificador', verificada({ validadeOk: false }), 'Credencial fora da validade.'],
    ['validUntil vencido', verificada({}, { validUntil: '2025-12-31T23:59:59Z' }), 'Credencial fora da validade.'],
  ];
  it.each(casos)('recusa: %s', (_n, c, motivo) => {
    const r = avaliar(c);
    expect(r.decisao).toBe('recusada');
    expect(r.motivos).toContain(motivo);
  });

  it('sem validUntil, lê a validade de credentialSubject.validoAte (S31)', () => {
    const base = { nomeCompleto: 'Ana', escola: 'E', anoLetivo: 2026, situacaoMatricula: 'ATIVA' };
    const sem = (validoAte: string) => verificada({}, { validUntil: undefined, credentialSubject: { ...base, validoAte } });
    expect(avaliar(sem('2026-12-31T23:59:59Z')).decisao).toBe('aceita');
    expect(avaliar(sem('2025-12-31T23:59:59Z')).motivos).toEqual(['Credencial fora da validade.']);
  });

  it('emissor como objeto com id confiável passa', () => {
    expect(avaliar(verificada({}, { issuer: { id: EMISSOR } })).decisao).toBe('aceita');
  });

  it('matrícula não ativa', () => {
    const c = verificada();
    (c.credencial['credentialSubject'] as Record<string, unknown>)['situacaoMatricula'] = 'TRANSFERIDA';
    expect(avaliar(c).motivos).toEqual(['Matrícula não está ativa.']);
  });

  it('campo ausente vira null e motivo', () => {
    const c = verificada();
    delete (c.credencial['credentialSubject'] as Record<string, unknown>)['escola'];
    const r = avaliar(c);
    expect(r.motivos).toEqual(['Faltou o campo Escola.']);
    expect(r.campos[1]).toEqual({ rotulo: 'Escola', valor: null });
  });

  it('sem credentialSubject falha fechada', () => {
    const r = avaliar(verificada({}, { credentialSubject: undefined }));
    expect(r.decisao).toBe('recusada');
    expect(r.motivos).toContain('Matrícula não está ativa.');
  });
});

describe('regra de matrícula ativa por tipo de credencial', () => {
  const certificado = verificada(
    {},
    {
      type: ['VerifiableCredential', 'CertificadoConclusao'],
      validUntil: undefined,
      credentialSubject: {
        nomeCompleto: 'Ana', cpf: '52998224725', dataNascimento: '2010-03-12', numeroMatricula: '2025-000001', escola: 'Escola A',
        etapa: 'Ensino Fundamental', serie: '9º ano', turno: 'Manhã', anoLetivo: 2025, dataConclusao: '2025-12-12',
      },
    },
  );

  it('certificado sem situacaoMatricula é aceito no modelo do certificado', () => {
    expect(avaliar(certificado, MODELO_CERTIFICADO)).toMatchObject({ decisao: 'aceita', motivos: [] });
  });

  it('o modelo do certificado pede o tipo CertificadoConclusao e a data de conclusão', () => {
    const q = consultaDcql(MODELO_CERTIFICADO).credentials[0]!;
    expect(q.meta.type_values).toEqual([['CertificadoConclusao']]);
    expect(q.claims).toContainEqual({ path: ['dataConclusao'] });
    expect(q.id).toBe('CertificadoConclusao');
    // O certificado não tem situação nem validade: pedir esses campos faria o oid4vc recusar (S34).
    expect(q.claims).not.toContainEqual({ path: ['situacaoMatricula'] });
    expect(q.claims).not.toContainEqual({ path: ['validoAte'] });
    expect(MODELOS.map((m) => m.id)).not.toContain('certificado');
  });

  it('certificado apresentado ao modelo da Credencial Escolar é recusado pelo tipo, e a escolar sem ATIVA, pela situação', () => {
    expect(avaliar(certificado, biblioteca).motivos).toContain('Tipo de credencial diferente do pedido.');
    const inativa = verificada({}, { credentialSubject: { ...(verificada().credencial['credentialSubject'] as object), situacaoMatricula: 'CONCLUIDA' } });
    expect(avaliar(inativa, biblioteca).motivos).toEqual(['Matrícula não está ativa.']);
  });

  it('certificado revogado é recusado', () => {
    expect(avaliar({ ...certificado, revogacao: { valida: false, erro: false } }, MODELO_CERTIFICADO).motivos).toEqual([
      'Credencial revogada pelo emissor.',
    ]);
  });
});
