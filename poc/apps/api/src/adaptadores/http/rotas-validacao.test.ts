import { ResultadoValidacao } from '@poc/contratos';
import { describe, expect, it } from 'vitest';
import type { EmissorCredenciais } from '../../portas/emissor-credenciais.js';
import type { GeradorPdf } from '../../portas/gerador-pdf.js';
import type { Emissao, RepositorioCredenciais } from '../../portas/repositorio-credenciais.js';
import { VerificadorIndisponivel } from '../../portas/verificador-apresentacoes.js';
import type { VerificadorCredenciais } from '../../portas/verificador-credenciais.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const EMISSOR = 'did:web:emissor.sunbird.test';
const ID = '11111111-1111-4111-8111-111111111111';
const CRED_ID = 'did:rcw:abc';
const ESCOLAR = '22222222-2222-4222-8222-222222222222';
const DADOS = {
  idEmissao: ID, numeroMatricula: '2026-000093', nomeCompleto: 'Ana Souza', cpf: '70000155357', dataNascimento: '2010-03-12',
  escola: 'E1', municipio: 'Maceió', estado: 'AL', etapa: 'Ensino Fundamental', serie: '9º ano', turma: 'A', turno: 'M',
  anoLetivo: 2025, dataConclusao: '2025-12-12', historico: [],
};
const CERT: Emissao = {
  id: ID, tipo: 'certificado', matriculaId: 'm', numeroMatricula: '2026-000093', cpf: '70000155357', situacao: 'recebida',
  ofertaUri: 'o', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: new Date('2026-12-01T12:00:00Z'), recebidaEm: AGORA,
  revogadaEm: null, motivoRevogacao: null, credentialId: CRED_ID, statusListUrl: null, statusListIndex: null, statusPurpose: null,
  dados: DADOS, desatualizada: false,
};
const OK = { assinaturaValida: true, validadeOk: true, revogacao: { valida: true, erro: false } };

function servidor(o: { emissao?: Partial<Emissao>; verificar?: VerificadorCredenciais['verificar']; porId?: VerificadorCredenciais['verificarPorId']; gerar?: GeradorPdf['gerarCertificado'] } = {}) {
  const repo = {
    obter: async (id: string) => (id === ID ? { ...CERT, ...o.emissao } : id === ESCOLAR ? { ...CERT, id: ESCOLAR, tipo: 'escolar' } : null),
    obterPorCredentialId: async (id: string) => (id === CRED_ID ? { ...CERT, ...o.emissao } : null),
    marcarExpirada: async () => {},
    marcarRecebida: async () => {},
  } as unknown as RepositorioCredenciais;
  const emissor = { buscarRecebimento: async () => null } as unknown as EmissorCredenciais;
  const gerador: GeradorPdf = {
    gerarCertificado: o.gerar ?? (async (credentialId) => new TextEncoder().encode(`%PDF-falso ${credentialId}`)),
  };
  return criarServidor({
    sondas: [],
    repositorioMatriculas: {} as RepositorioMatriculas,
    consultaAlunos: {} as ConsultaAlunos,
    credenciais: { repo, emissor, agora: () => AGORA },
    certificados: {
      gerador,
      verificador: { verificar: o.verificar ?? (async () => OK), verificarPorId: o.porId ?? (async () => OK) },
      emissorConfiavel: EMISSOR,
    },
  });
}

describe('GET /credenciais/:id/pdf', () => {
  it('devolve o PDF inline, gerado pelo credentialId', async () => {
    const r = await servidor().inject({ method: 'GET', url: `/credenciais/${ID}/pdf` });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toBe('inline; filename="certificado-2026-000093.pdf"');
    expect(r.body).toBe(`%PDF-falso ${CRED_ID}`);
  });

  it('?download=1 vem como anexo', async () => {
    const r = await servidor().inject({ method: 'GET', url: `/credenciais/${ID}/pdf?download=1` });
    expect(r.headers['content-disposition']).toBe('attachment; filename="certificado-2026-000093.pdf"');
  });

  it('ofertada no prazo dá 409: a credencial ainda não existe no Sunbird', async () => {
    const r = await servidor({ emissao: { situacao: 'ofertada' } }).inject({ method: 'GET', url: `/credenciais/${ID}/pdf` });
    expect([r.statusCode, r.json().erro]).toEqual([409, 'Certificado ainda não resgatado pela carteira.']);
  });

  it('credentials-service fora do ar dá 502', async () => {
    const { EmissorIndisponivel } = await import('../../portas/emissor-credenciais.js');
    const r = await servidor({
      gerar: async () => {
        throw new EmissorIndisponivel('x');
      },
    }).inject({ method: 'GET', url: `/credenciais/${ID}/pdf` });
    expect([r.statusCode, r.json().erro]).toEqual([502, 'Emissor indisponível.']);
  });

  it('Credencial Escolar e id desconhecido dão 404', async () => {
    for (const id of [ESCOLAR, '33333333-3333-4333-8333-333333333333']) {
      const r = await servidor().inject({ method: 'GET', url: `/credenciais/${id}/pdf` });
      expect([r.statusCode, r.json().erro]).toEqual([404, 'Certificado não encontrado.']);
    }
  });

  it('revogado, substituído e oferta expirada dão 409 de certificado não vigente', async () => {
    for (const e of [{ situacao: 'revogada' as const }, { situacao: 'substituida' as const }, { situacao: 'ofertada' as const, expiraEm: new Date('2026-12-01T00:00:00Z') }]) {
      const r = await servidor({ emissao: e }).inject({ method: 'GET', url: `/credenciais/${ID}/pdf` });
      expect([r.statusCode, r.json().erro]).toEqual([409, 'Só certificado vigente tem PDF.']);
    }
  });
});

describe('GET /validacao/:id', () => {
  it('certificado em dia é válido, sem autenticação e com o CPF mascarado', async () => {
    const r = await servidor().inject({ method: 'GET', url: `/validacao/${ID}` });
    expect(r.statusCode).toBe(200);
    expect(ResultadoValidacao.parse(r.json())).toMatchObject({ situacao: 'valido', dados: { cpf: '***.001.553-**', nomeCompleto: 'Ana Souza' } });
    expect(r.body).not.toMatch(/70000155357|2010-03-12|2026-000093/);
  });

  it('o credentialId do QR também vale', async () => {
    const r = await servidor().inject({ method: 'GET', url: `/validacao/${encodeURIComponent(CRED_ID)}` });
    expect(r.json()).toMatchObject({ situacao: 'valido', dados: { nomeCompleto: 'Ana Souza' } });
  });

  it('revogado no Sunbird', async () => {
    const r = await servidor({ porId: async () => ({ ...OK, revogacao: { valida: false, erro: false } }) }).inject({ method: 'GET', url: `/validacao/${ID}` });
    expect(r.json().situacao).toBe('revogado');
  });

  it('credentials-service fora do ar dá indeterminado', async () => {
    const r = await servidor({
      porId: async () => {
        throw new VerificadorIndisponivel('x');
      },
    }).inject({ method: 'GET', url: `/validacao/${ID}` });
    expect(r.json().situacao).toBe('indeterminado');
  });

  it('oferta ainda não resgatada é nao_encontrado', async () => {
    const r = await servidor({ emissao: { situacao: 'ofertada' } }).inject({ method: 'GET', url: `/validacao/${ID}` });
    expect(r.json()).toEqual({ situacao: 'nao_encontrado' });
  });

  it('id desconhecido ou de Credencial Escolar não devolve dado nenhum', async () => {
    for (const id of ['33333333-3333-4333-8333-333333333333', ESCOLAR]) {
      const r = await servidor().inject({ method: 'GET', url: `/validacao/${id}` });
      expect(r.json()).toEqual({ situacao: 'nao_encontrado' });
    }
  });

  it('texto que não é id de nenhuma emissão é nao_encontrado', async () => {
    expect((await servidor().inject({ method: 'GET', url: '/validacao/abc' })).json()).toEqual({ situacao: 'nao_encontrado' });
  });
});

describe('POST /validacao/arquivo', () => {
  const credencial = { issuer: EMISSOR, type: ['VerifiableCredential', 'CertificadoConclusao'], credentialSubject: DADOS };
  const enviar = (app: ReturnType<typeof servidor>, payload: unknown) => app.inject({ method: 'POST', url: '/validacao/arquivo', payload: payload as object });

  it('arquivo válido', async () => {
    const r = await enviar(servidor(), { credencial });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ situacao: 'valido', dados: { cpf: '***.001.553-**' } });
  });

  it('assinatura inválida é nao_reconhecido', async () => {
    const r = await enviar(servidor({ verificar: async () => ({ ...OK, assinaturaValida: false }) }), { credencial });
    expect(r.json()).toEqual({ situacao: 'nao_reconhecido' });
  });

  it('credentials-service fora do ar dá 502', async () => {
    const r = await enviar(
      servidor({
        verificar: async () => {
          throw new VerificadorIndisponivel('x');
        },
      }),
      { credencial },
    );
    expect([r.statusCode, r.json().erro]).toEqual([502, 'Verificador indisponível.']);
  });

  it('corpo que não é um objeto JSON dá 400', async () => {
    for (const corpo of [{ credencial: 'texto' }, { credencial: [1] }, {}]) expect((await enviar(servidor(), corpo)).statusCode).toBe(400);
  });

  it('corpo acima de 256 KB dá 413', async () => {
    const r = await enviar(servidor(), { credencial: { lixo: 'x'.repeat(300 * 1024) } });
    expect(r.statusCode).toBe(413);
  });
});
