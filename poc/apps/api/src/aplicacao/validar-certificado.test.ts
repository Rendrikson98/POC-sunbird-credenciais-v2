import { describe, expect, it } from 'vitest';
import type { ResultadoVerificacaoCredencial } from '../dominio/validacao.js';
import type { EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import { VerificadorIndisponivel } from '../portas/verificador-apresentacoes.js';
import type { VerificadorCredenciais } from '../portas/verificador-credenciais.js';
import { validarArquivo, validarPorId } from './validar-certificado.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const EMISSOR = 'did:web:emissor.sunbird.test';
const UUID = '6f1c0f0e-2d7a-4a53-9e0e-8d1c2b3a4f5e';
const CRED_ID = 'did:rcw:abc';
const DADOS = {
  idEmissao: 'x', numeroMatricula: '2026-000093', nomeCompleto: 'Ana Souza', cpf: '70000155357', dataNascimento: '2010-03-12',
  escola: 'E1', municipio: 'Maceió', estado: 'AL', etapa: 'Ensino Fundamental', serie: '9º ano', turma: 'A', turno: 'M',
  anoLetivo: 2025, dataConclusao: '2025-12-12', historico: [{ anoLetivo: 2025 }],
};
const CERT: Emissao = {
  id: UUID, tipo: 'certificado', matriculaId: 'm', numeroMatricula: '2026-000093', cpf: '70000155357', situacao: 'recebida',
  ofertaUri: 'o', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: new Date('2026-12-01T12:00:00Z'), recebidaEm: AGORA,
  revogadaEm: null, motivoRevogacao: null, credentialId: CRED_ID, statusListUrl: null, statusListIndex: null, statusPurpose: null,
  dados: DADOS, desatualizada: false,
};
const ok: ResultadoVerificacaoCredencial = { assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } };

function montar(e: Partial<Emissao> | null, porId: VerificadorCredenciais['verificarPorId'] = async () => ok, id = UUID) {
  const emissao = e ? { ...CERT, ...e } : null;
  const repo = {
    obter: async (x: string) => (x === UUID ? emissao : null),
    obterPorCredentialId: async (x: string) => (x === CRED_ID ? emissao : null),
    marcarExpirada: async () => {},
    marcarRecebida: async () => {},
  } as unknown as RepositorioCredenciais;
  const emissor = { buscarRecebimento: async () => null } as unknown as EmissorCredenciais;
  const verificador = { verificarPorId: porId, verificar: async () => ok };
  return validarPorId({ repo, emissor, verificador, emissorConfiavel: EMISSOR, agora: () => AGORA })(id);
}

describe('validarPorId', () => {
  it('recebida e confirmada pelo Sunbird é válida, com os dados públicos e o CPF mascarado', async () => {
    const r = await montar({});
    expect(r).toEqual({
      situacao: 'valido', tipo: 'CertificadoConclusao', emissor: EMISSOR, emitidoEm: '2026-12-01T12:00:00.000Z',
      dados: {
        nomeCompleto: 'Ana Souza', cpf: '***.001.553-**', escola: 'E1', municipio: 'Maceió', estado: 'AL',
        etapa: 'Ensino Fundamental', serie: '9º ano', anoLetivo: 2025, dataConclusao: '2025-12-12',
      },
    });
    expect(JSON.stringify(r)).not.toMatch(/2010-03-12|2026-000093|historico/);
  });

  it('o credentialId do QR dá a mesma resposta que o uuid', async () => {
    expect(await montar({}, undefined, CRED_ID)).toEqual(await montar({}));
  });

  it('o Sunbird marcou como revogada: revogado', async () => {
    const r = await montar({}, async () => ({ ...ok, revogacao: { valida: false, erro: false } }));
    expect(r.situacao).toBe('revogado');
  });

  it('assinatura que não confere não é reconhecida e não devolve dados', async () => {
    expect(await montar({}, async () => ({ ...ok, assinaturaValida: false }))).toEqual({ situacao: 'nao_reconhecido' });
  });

  it('revogada na api é revogado com a data, sem o motivo e sem chamar o Sunbird', async () => {
    const r = await montar({ situacao: 'revogada', revogadaEm: AGORA, motivoRevogacao: 'segredo' }, async () => {
      throw new Error('não deveria consultar');
    });
    expect(r).toMatchObject({ situacao: 'revogado', revogadaEm: AGORA.toISOString() });
    expect(JSON.stringify(r)).not.toContain('segredo');
  });

  it('credentials-service fora do ar, credencial desconhecida ou sem credentialId é indeterminado, nunca válido', async () => {
    const fora = await montar({}, async () => {
      throw new VerificadorIndisponivel('x');
    });
    expect(fora.situacao).toBe('indeterminado');
    expect((await montar({}, async () => null)).situacao).toBe('indeterminado');
    expect((await montar({ credentialId: null })).situacao).toBe('indeterminado');
  });

  it('desconhecida, Credencial Escolar, ofertada, expirada e substituída são nao_encontrado sem dados', async () => {
    const naoDeveConsultar = async () => {
      throw new Error('não deveria consultar');
    };
    for (const e of [null, { tipo: 'escolar' as const }, { situacao: 'ofertada' as const }, { situacao: 'expirada' as const }, { situacao: 'ofertada' as const, expiraEm: new Date('2026-12-01T00:00:00Z') }, { situacao: 'substituida' as const }]) {
      expect(await montar(e, naoDeveConsultar)).toEqual({ situacao: 'nao_encontrado' });
    }
  });
});

describe('validarArquivo', () => {
  const credencial = {
    id: CRED_ID, issuer: EMISSOR, type: ['VerifiableCredential', 'CertificadoConclusao'], issuanceDate: '2026-12-01T12:00:00Z',
    credentialSubject: DADOS,
  };
  function rodar(v: VerificadorCredenciais['verificar'], porId: VerificadorCredenciais['verificarPorId'] = async () => ok, nossa: Partial<Emissao> | null = null) {
    const repo = { obterPorCredentialId: async () => (nossa ? { ...CERT, ...nossa } : null) } as unknown as RepositorioCredenciais;
    return validarArquivo({ repo, verificador: { verificar: v, verificarPorId: porId }, emissorConfiavel: EMISSOR })(credencial);
  }

  it('válido devolve os dados públicos lidos da credencial', async () => {
    const r = await rodar(async () => ok);
    expect(r).toMatchObject({ tipo: 'ok', resultado: { situacao: 'valido', emitidoEm: '2026-12-01T12:00:00Z', dados: { cpf: '***.001.553-**' } } });
  });

  it('revogado e indeterminado seguem o verify', async () => {
    expect(await rodar(async () => ({ ...ok, revogacao: { valida: false, erro: false } }))).toMatchObject({ resultado: { situacao: 'revogado' } });
    expect(await rodar(async () => ({ ...ok, revogacao: null }))).toMatchObject({ resultado: { situacao: 'indeterminado' } });
  });

  it('não reconhecido não devolve dados e não confirma por id', async () => {
    const r = await rodar(async () => ({ ...ok, assinaturaValida: false }), async () => {
      throw new Error('não deveria consultar');
    }, {});
    expect(r).toEqual({ tipo: 'ok', resultado: { situacao: 'nao_reconhecido' } });
  });

  it('o id é de uma emissão nossa: a confirmação por id pode revogar o que o arquivo dava como válido (S32)', async () => {
    const revogada = async () => ({ ...ok, revogacao: { valida: false, erro: false } });
    expect(await rodar(async () => ok, revogada, { revogadaEm: AGORA })).toMatchObject({
      resultado: { situacao: 'revogado', revogadaEm: AGORA.toISOString() },
    });
  });

  it('o id é nosso mas a confirmação falha: não fica válido', async () => {
    expect(await rodar(async () => ok, async () => null, {})).toMatchObject({ resultado: { situacao: 'indeterminado' } });
    const fora = async () => {
      throw new VerificadorIndisponivel('x');
    };
    expect(await rodar(async () => ok, fora, {})).toMatchObject({ resultado: { situacao: 'indeterminado' } });
  });

  it('id que não é nosso vale só o resultado do arquivo, sem consultar por id', async () => {
    const r = await rodar(async () => ok, async () => {
      throw new Error('não deveria consultar');
    });
    expect(r).toMatchObject({ resultado: { situacao: 'valido' } });
  });

  it('credentials-service fora do ar', async () => {
    expect(
      await rodar(async () => {
        throw new VerificadorIndisponivel('x');
      }),
    ).toEqual({ tipo: 'verificador-indisponivel' });
  });
});
