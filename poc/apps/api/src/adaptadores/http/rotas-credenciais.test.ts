import { EmissaoCredencial, EmissaoCriada, ErroResposta, ListaEmissoes } from '@poc/contratos';
import { describe, expect, it } from 'vitest';
import type { AlunoDetalhado, ConsultaAlunos } from '../../portas/consulta-alunos.js';
import { EmissorIndisponivel, type EmissorCredenciais } from '../../portas/emissor-credenciais.js';
import type {
  Emissao,
  MatriculaParaEmissao,
  RepositorioCredenciais,
} from '../../portas/repositorio-credenciais.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const CPF = '52998224725';
const ALUNO: AlunoDetalhado = {
  cpf: CPF, nome: 'Ana Souza', dataNascimento: '2014-03-12',
  matriculas: [
    { numero: 'M-1', escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa', frequencias: [], notas: [], conclusao: null },
  ],
};
const MATRICULA: MatriculaParaEmissao = {
  id: 'mat-1', numero: 'M-1', cpf: CPF, escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa', dataConclusao: null,
};
const ID = '11111111-1111-4111-8111-111111111111';
const EMISSAO: Emissao = {
  id: ID, tipo: 'escolar', matriculaId: 'mat-1', numeroMatricula: 'M-1', cpf: CPF, situacao: 'ofertada',
  ofertaUri: 'openid-credential-offer://?x=1', expiraEm: new Date('2026-12-03T12:00:00Z'), emitidaEm: AGORA,
  recebidaEm: null, revogadaEm: null, motivoRevogacao: null, credentialId: null, statusListUrl: null, statusListIndex: null, statusPurpose: null, dados: {}, desatualizada: false,
};

function servidor(o: { matricula?: MatriculaParaEmissao | null; vigente?: boolean; marcar?: boolean; emissao?: Partial<Emissao>; lista?: Emissao[]; emissor?: Partial<EmissorCredenciais> } = {}) {
  const { matricula = MATRICULA, vigente = false } = o;
  const repo = {
    matriculaPorNumero: async () => matricula,
    vigenteDaMatricula: async () => vigente,
    registrar: async (n: { id: string }) => ({ ...EMISSAO, id: n.id }),
    obter: async (id: string) => (id === ID ? { ...EMISSAO, ...o.emissao } : null),
    listarPorCpf: async () => o.lista ?? [EMISSAO],
    marcarRecebida: async () => {},
    marcarExpirada: async () => {},
    marcarRevogada: async () => o.marcar ?? true,
    marcarSubstituida: async () => true,
  } as unknown as RepositorioCredenciais;
  const emissor: EmissorCredenciais = {
    criarOferta: async () => ({ ofertaUri: EMISSAO.ofertaUri }),
    buscarRecebimento: async () => null,
    revogar: async () => {},
    ...o.emissor,
  };
  const consultaAlunos: ConsultaAlunos = {
    listar: async () => ({ itens: [], total: 0 }),
    detalhar: async (cpf) => (cpf === CPF ? ALUNO : null),
  };
  return criarServidor({
    sondas: [],
    repositorioMatriculas: {} as RepositorioMatriculas,
    consultaAlunos,
    credenciais: { repo, emissor, agora: () => AGORA },
  });
}

const emitir = (app: ReturnType<typeof servidor>, matricula = 'M-1') =>
  app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'escolar', matricula } });

const CONCLUIDA: MatriculaParaEmissao = { ...MATRICULA, situacao: 'concluida', dataConclusao: '2025-12-12' };
const RECEBIDA: Partial<Emissao> = {
  situacao: 'recebida', recebidaEm: AGORA, credentialId: 'did:rcw:1', statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation',
};
const emitirCertificado = (app: ReturnType<typeof servidor>) =>
  app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'certificado', matricula: 'M-1' } });

describe('rotas de credenciais: certificado', () => {
  it('POST 201 com a oferta e revogacao nenhuma', async () => {
    const res = await emitirCertificado(servidor({ matricula: CONCLUIDA }));
    expect(res.statusCode).toBe(201);
    expect(EmissaoCriada.parse(res.json())).toMatchObject({ situacao: 'ofertada', revogacao: 'nenhuma' });
  });

  it('POST 201 revogada e pendente, conforme o credentials-service na revogação', async () => {
    const recebida = { ...EMISSAO, ...RECEBIDA };
    const a = await emitirCertificado(servidor({ matricula: CONCLUIDA, emissao: RECEBIDA, lista: [recebida] }));
    expect([a.statusCode, a.json().revogacao]).toEqual([201, 'revogada']);
    const falha = async () => {
      throw new EmissorIndisponivel('HTTP 500');
    };
    const b = await emitirCertificado(servidor({ matricula: CONCLUIDA, emissao: RECEBIDA, lista: [recebida], emissor: { revogar: falha } }));
    expect([b.statusCode, b.json().revogacao]).toEqual([201, 'pendente']);
  });

  it('a Credencial Escolar não traz revogacao', async () => {
    expect((await emitir(servidor())).json()).not.toHaveProperty('revogacao');
  });

  it('POST 404, 409 e 502', async () => {
    expect((await emitirCertificado(servidor({ matricula: null }))).statusCode).toBe(404);
    const a = await emitirCertificado(servidor());
    expect([a.statusCode, a.json().erro]).toEqual([409, 'Só matrícula concluída recebe o Certificado de Conclusão.']);
    const b = await emitirCertificado(servidor({ matricula: CONCLUIDA, vigente: true }));
    expect([b.statusCode, b.json().erro]).toEqual([409, 'A matrícula já tem um Certificado de Conclusão vigente.']);
    const fora = async () => {
      throw new EmissorIndisponivel('x');
    };
    const c = await emitirCertificado(servidor({ matricula: CONCLUIDA, emissor: { criarOferta: fora } }));
    expect([c.statusCode, c.json().erro]).toEqual([502, 'Emissor indisponível.']);
  });
});

describe('rotas de credenciais', () => {
  it('POST /credenciais 201 com a oferta', async () => {
    const res = await emitir(servidor());
    expect(res.statusCode).toBe(201);
    expect(EmissaoCredencial.parse(res.json())).toMatchObject({ situacao: 'ofertada', ofertaUri: EMISSAO.ofertaUri });
  });

  it('POST 404 matrícula inexistente', async () => {
    const res = await emitir(servidor({ matricula: null }));
    expect(res.statusCode).toBe(404);
    expect(ErroResposta.parse(res.json()).erro).toBe('Matrícula não encontrada.');
  });

  it('POST 409 matrícula não ativa e com vigente', async () => {
    const r1 = await emitir(servidor({ matricula: { ...MATRICULA, situacao: 'concluida' } }));
    expect([r1.statusCode, r1.json().erro]).toEqual([409, 'Só matrícula ativa recebe a Credencial Escolar.']);
    const r2 = await emitir(servidor({ vigente: true }));
    expect([r2.statusCode, r2.json().erro]).toEqual([409, 'A matrícula já tem uma Credencial Escolar vigente.']);
  });

  it('POST 502 sem vazar a URL do emissor', async () => {
    const res = await emitir(
      servidor({
        emissor: {
          criarOferta: async () => {
            throw new EmissorIndisponivel('http://localhost:8190 recusou');
          },
        },
      }),
    );
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ erro: 'Emissor indisponível.' });
  });

  it('POST 400 com corpo inválido', async () => {
    const res = await servidor().inject({
      method: 'POST',
      url: '/credenciais',
      payload: { tipo: 'outro', matricula: 'M-1' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('GET /credenciais/:id 200 e 404', async () => {
    const app = servidor();
    const ok = await app.inject({ method: 'GET', url: `/credenciais/${ID}` });
    expect(ok.statusCode).toBe(200);
    expect(EmissaoCredencial.parse(ok.json()).id).toBe(ID);
    const nao = await app.inject({ method: 'GET', url: '/credenciais/22222222-2222-4222-8222-222222222222' });
    expect([nao.statusCode, nao.json().erro]).toEqual([404, 'Emissão não encontrada.']);
  });

  it('GET /alunos/:cpf/credenciais 200, 400 e 404', async () => {
    const app = servidor();
    const ok = await app.inject({ method: 'GET', url: `/alunos/${CPF}/credenciais` });
    expect(ok.statusCode).toBe(200);
    expect(ListaEmissoes.parse(ok.json()).itens).toHaveLength(1);
    expect((await app.inject({ method: 'GET', url: '/alunos/123/credenciais' })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/alunos/11144477735/credenciais' })).statusCode).toBe(404);
  });

  it('a oferta some quando a emissão deixa de ser ofertada', async () => {
    const recebimento = { credentialId: 'c', recebidaEm: AGORA, statusListUrl: null, statusListIndex: null, statusPurpose: null };
    const res = await servidor({ emissor: { buscarRecebimento: async () => recebimento } }).inject({
      method: 'GET',
      url: `/credenciais/${ID}`,
    });
    expect(res.json()).toMatchObject({ situacao: 'recebida', ofertaUri: null });
  });

  describe('POST /credenciais/:id/revogacao', () => {
    const REC = { situacao: 'recebida' as const, recebidaEm: AGORA, credentialId: 'c', statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation' };
    const revogar = (app: ReturnType<typeof servidor>, payload: object = { motivo: ' Transferido ' }, id = ID) =>
      app.inject({ method: 'POST', url: `/credenciais/${id}/revogacao`, payload });

    it('200 com a emissão revogada', async () => {
      const res = await revogar(servidor({ emissao: REC }));
      expect(res.statusCode).toBe(200);
      expect(EmissaoCredencial.parse(res.json())).toMatchObject({ situacao: 'revogada', motivoRevogacao: 'Transferido', ofertaUri: null });
    });

    it('400 com motivo em branco ou longo demais', async () => {
      for (const motivo of ['   ', 'x'.repeat(201)]) {
        const res = await revogar(servidor({ emissao: REC }), { motivo });
        expect([res.statusCode, res.json().erro]).toEqual([400, 'Informe o motivo da revogação (até 200 caracteres).']);
      }
    });

    it('404 emissão inexistente', async () => {
      const res = await revogar(servidor(), undefined, '22222222-2222-4222-8222-222222222222');
      expect(res.statusCode).toBe(404);
    });

    it('409 não recebida e já revogada', async () => {
      const r1 = await revogar(servidor());
      expect([r1.statusCode, r1.json().erro]).toEqual([409, 'Só credencial recebida pela carteira pode ser revogada.']);
      const r2 = await revogar(servidor({ emissao: { ...REC, situacao: 'revogada' } }));
      expect([r2.statusCode, r2.json().erro]).toEqual([409, 'A credencial já está revogada.']);
    });

    it('502 sem vazar detalhes', async () => {
      const res = await revogar(
        servidor({
          emissao: REC,
          emissor: {
            revogar: async () => {
              throw new EmissorIndisponivel('http://localhost:8190 recusou');
            },
          },
        }),
      );
      expect([res.statusCode, res.json()]).toEqual([502, { erro: 'Emissor indisponível.' }]);
    });
  });

  describe('POST /credenciais/:id/reemissao', () => {
    const DESAT = { desatualizada: true };
    const REC = { ...DESAT, situacao: 'recebida' as const, recebidaEm: AGORA, credentialId: 'c', statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation' };
    const reemitir = (app: ReturnType<typeof servidor>, id = ID) =>
      app.inject({ method: 'POST', url: `/credenciais/${id}/reemissao` });

    it('201 com a nova emissão (ofertada e recebida)', async () => {
      for (const emissao of [DESAT, REC]) {
        const res = await reemitir(servidor({ emissao }));
        expect(res.statusCode).toBe(201);
        expect(EmissaoCredencial.parse(res.json())).toMatchObject({ situacao: 'ofertada', ofertaUri: EMISSAO.ofertaUri });
      }
    });

    it('404 emissão inexistente', async () => {
      const res = await reemitir(servidor(), '22222222-2222-4222-8222-222222222222');
      expect([res.statusCode, res.json().erro]).toEqual([404, 'Emissão não encontrada.']);
    });

    it('409 em dia e matrícula não ativa', async () => {
      const r1 = await reemitir(servidor());
      expect([r1.statusCode, r1.json().erro]).toEqual([409, 'Só credencial vigente e desatualizada pode ser reemitida.']);
      const r2 = await reemitir(servidor({ emissao: DESAT, matricula: { ...MATRICULA, situacao: 'concluida' } }));
      expect([r2.statusCode, r2.json().erro]).toEqual([409, 'Só matrícula ativa recebe a Credencial Escolar.']);
    });

    it('502 na revogação e na emissão, sem vazar detalhes', async () => {
      const falha = async () => {
        throw new EmissorIndisponivel('http://localhost:8190 recusou');
      };
      const r1 = await reemitir(servidor({ emissao: REC, emissor: { revogar: falha } }));
      expect([r1.statusCode, r1.json()]).toEqual([502, { erro: 'Emissor indisponível.' }]);
      const r2 = await reemitir(servidor({ emissao: DESAT, emissor: { criarOferta: falha } }));
      expect([r2.statusCode, r2.json()]).toEqual([502, { erro: 'Emissor indisponível.' }]);
    });
  });
});
