import { ConferenciaCertificado, ConferenciaTransferencia, ErroResposta, MatriculaCriada, ModeloPedido, TransferenciaConfirmada } from '@poc/contratos';
import { describe, expect, it } from 'vitest';
import { EmissorIndisponivel, type EmissorCredenciais } from '../../portas/emissor-credenciais.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { Emissao, MatriculaParaEmissao, RepositorioCredenciais } from '../../portas/repositorio-credenciais.js';
import type { RepositorioMatriculas, ResultadoMatricular, ResultadoTransferir } from '../../portas/repositorio-matriculas.js';
import { VerificadorIndisponivel, type ResultadoVerificacao } from '../../portas/verificador-apresentacoes.js';
import type { DepsLotes } from '../../aplicacao/lotes-emissao.js';
import { criarServidor } from './servidor.js';

const EMISSOR = 'did:web:emissor.sunbird.test';
const AGORA = new Date('2026-06-01T12:00:00Z');
const ORIGEM: MatriculaParaEmissao = {
  id: 'm1', numero: '2026-000007', cpf: '52998224725', escola: 'AL-MCZ-01', turma: 'EF5B-T', anoLetivo: 2026, situacao: 'ativa', dataConclusao: null,
};
const RESULTADO: ResultadoVerificacao = {
  credenciais: [
    {
      credencial: {
        issuer: EMISSOR,
        type: ['VerifiableCredential', 'CredencialEscolar'],
        validUntil: '2026-12-31T23:59:59Z',
        credentialSubject: {
          nomeCompleto: 'Ana', cpf: ORIGEM.cpf, dataNascimento: '2012-03-04', numeroMatricula: ORIGEM.numero, escola: 'Jaraguá',
          etapa: 'Ensino Fundamental', serie: '5º ano', turma: '5º ano B', turno: 'Tarde', anoLetivo: 2026, situacaoMatricula: 'ATIVA',
        },
      },
      assinaturaValida: true,
      titularValido: true,
      validadeOk: true,
      revogacao: { valida: true, erro: false },
    },
  ],
};
const RECEBIDA = {
  id: 'e1', tipo: 'escolar', matriculaId: 'm1', situacao: 'recebida', statusListUrl: 'https://s/l', statusListIndex: 1, statusPurpose: 'revocation',
} as Emissao;

interface Opcoes {
  verifica?: () => Promise<ResultadoVerificacao | 'pendente' | null>;
  criaPedido?: () => Promise<{ transactionId: string; qr: string }>;
  manual?: ResultadoMatricular;
  transferir?: ResultadoTransferir;
  emissorFalha?: boolean;
  emissoes?: Emissao[];
  origem?: MatriculaParaEmissao;
  ativa?: boolean;
}
function servidor(o: Opcoes = {}) {
  let lotes = 0;
  const app = criarServidor({
    sondas: [],
    repositorioMatriculas: {
      ativaNoAno: async () => o.ativa ?? false,
      matricularManual: async () => o.manual ?? { tipo: 'ok', numero: '2026-000001' },
      transferir: async () => o.transferir ?? { tipo: 'ok', numero: '2026-000099' },
    } as unknown as RepositorioMatriculas,
    consultaAlunos: {} as ConsultaAlunos,
    credenciais: {
      repo: {
        matriculaPorNumero: async () => o.origem ?? ORIGEM,
        listarPorCpf: async () => o.emissoes ?? [],
        obter: async () => (o.emissoes ?? [])[0] ?? null,
        marcarRevogada: async () => true,
      } as unknown as RepositorioCredenciais,
      emissor: {
        revogar: async () => {
          if (o.emissorFalha) throw new EmissorIndisponivel('x');
        },
      } as unknown as EmissorCredenciais,
      agora: () => AGORA,
    },
    lotes: {
      repo: { chaves: async () => [{ tipo: 'escolar', ligada: true }], criar: async () => (lotes++, {}) },
      credenciais: { matriculasElegiveis: async () => [{ id: 'm', numero: 'n' }] },
      processador: { despertar: async () => {} },
      agora: () => AGORA,
    } as unknown as DepsLotes,
    apresentacoes: {
      verificador: {
        resultado: o.verifica ?? (async () => RESULTADO),
        criarPedido: o.criaPedido ?? (async () => ({ transactionId: 'tx-1', qr: 'openid4vp://?x' })),
      },
      emissorConfiavel: EMISSOR,
      agora: () => AGORA,
    },
  });
  return { app, lotes: () => lotes };
}
const post = (app: ReturnType<typeof servidor>['app'], url: string, payload: object) => app.inject({ method: 'POST', url, payload });

const MANUAL = { escola: 'AL-MCZ-01', turma: 'EF5A-M', anoLetivo: 2026, cpf: '52998224725', nome: 'Ana', dataNascimento: '2012-03-04' };

describe('rotas da escola', () => {
  it('POST /escola/matriculas 201 e dispara o lote automático', async () => {
    const { app, lotes } = servidor();
    const res = await post(app, '/escola/matriculas', MANUAL);
    expect(res.statusCode).toBe(201);
    expect(MatriculaCriada.parse(res.json())).toEqual({
      numero: '2026-000001', escola: 'AL-MCZ-01', turma: 'EF5A-M', anoLetivo: 2026, situacao: 'ativa',
    });
    expect(lotes()).toBe(1);
  });

  it('POST /escola/matriculas 400 e 409 com a mensagem', async () => {
    const a = await post(servidor().app, '/escola/matriculas', { ...MANUAL, cpf: '11111111111' });
    expect([a.statusCode, ErroResposta.parse(a.json()).erro]).toEqual([400, 'CPF inválido.']);
    const b = await post(servidor().app, '/escola/matriculas', { ...MANUAL, turma: 'EM1A-M' });
    expect(b.statusCode).toBe(400);
    const c = await post(servidor({ manual: { tipo: 'ativa-no-ano', ano: 2026 } }).app, '/escola/matriculas', MANUAL);
    expect([c.statusCode, c.json().erro]).toEqual([409, 'O aluno já tem matrícula ativa em 2026. Use a transferência.']);
    const d = await post(servidor({ manual: { tipo: 'repetida' } }).app, '/escola/matriculas', MANUAL);
    expect([d.statusCode, d.json().erro]).toEqual([409, 'O aluno já tem matrícula nesta turma.']);
    const e = await post(servidor().app, '/escola/matriculas', { ...MANUAL, nome: undefined });
    expect(e.statusCode).toBe(400);
  });

  it('o modelo de transferência existe e não aparece nos modelos do portal', async () => {
    const { app } = servidor();
    const m = await app.inject({ method: 'GET', url: '/escola/transferencias/modelo' });
    expect(m.statusCode).toBe(200);
    const modelo = ModeloPedido.parse(m.json());
    expect(modelo.id).toBe('transferencia');
    expect(modelo.campos).toHaveLength(11);
    expect(JSON.stringify(modelo.dcqlQuery)).toContain('CredencialEscolar');
    const lista = await app.inject({ method: 'GET', url: '/servicos/modelos' });
    expect(lista.json().modelos.map((x: { id: string }) => x.id)).not.toContain('transferencia');
  });

  it('pedido de transferência 201, 400 e 502', async () => {
    const a = await post(servidor().app, '/escola/transferencias/pedido', { escola: 'AL-ARA-02' });
    expect([a.statusCode, a.json()]).toEqual([201, { transactionId: 'tx-1', qr: 'openid4vp://?x' }]);
    const b = await post(servidor().app, '/escola/transferencias/pedido', { escola: 'XX' });
    expect([b.statusCode, b.json().erro]).toEqual([400, 'Escola fora do catálogo.']);
    const c = await post(
      servidor({ criaPedido: async () => { throw new VerificadorIndisponivel('x'); } }).app,
      '/escola/transferencias/pedido',
      { escola: 'AL-ARA-02' },
    );
    expect([c.statusCode, c.json().erro]).toEqual([502, 'Verificador indisponível.']);
  });

  it('conferência 200 com origem, turmas e sugerida', async () => {
    const res = await post(servidor().app, '/escola/transferencias/conferencia', { escola: 'AL-ARA-02', transactionId: 't' });
    expect(res.statusCode).toBe(200);
    expect(ConferenciaTransferencia.parse(res.json())).toMatchObject({
      decisao: 'aceita',
      origem: { numero: ORIGEM.numero, escola: 'AL-MCZ-01', turma: 'EF5B-T', anoLetivo: 2026 },
      turmas: [{ cod: 'EF5A-M' }, { cod: 'EF5B-T' }],
      sugerida: 'EF5B-T',
    });
  });

  it('conferência 202, 400, 404 e 502', async () => {
    const corpo = { escola: 'AL-ARA-02', transactionId: 't' };
    const a = await post(servidor().app, '/escola/transferencias/conferencia', { ...corpo, escola: 'XX' });
    expect([a.statusCode, a.json().erro]).toEqual([400, 'Escola fora do catálogo.']);
    const b = await post(servidor({ verifica: async () => null }).app, '/escola/transferencias/conferencia', corpo);
    expect([b.statusCode, b.json().erro]).toEqual([404, 'Pedido expirado.']);
    const p = await post(servidor({ verifica: async () => 'pendente' }).app, '/escola/transferencias/conferencia', corpo);
    expect([p.statusCode, p.json()]).toEqual([202, { estado: 'pendente' }]);
    const c = await post(
      servidor({ verifica: async () => { throw new VerificadorIndisponivel('x'); } }).app,
      '/escola/transferencias/conferencia',
      corpo,
    );
    expect([c.statusCode, c.json()]).toEqual([502, { erro: 'Verificador indisponível.' }]);
  });

  it('confirmação 201 revogada e 201 pendente', async () => {
    const corpo = { escola: 'AL-ARA-02', transactionId: 't', turma: 'EF5B-T' };
    const a = await post(servidor({ emissoes: [RECEBIDA] }).app, '/escola/transferencias', corpo);
    expect(a.statusCode).toBe(201);
    expect(TransferenciaConfirmada.parse(a.json())).toMatchObject({
      matricula: { numero: '2026-000099', escola: 'AL-ARA-02', turma: 'EF5B-T', situacao: 'ativa' },
      origem: { numero: ORIGEM.numero, situacao: 'transferida' },
      revogacao: 'revogada',
    });
    const b = await post(servidor({ emissoes: [RECEBIDA], emissorFalha: true }).app, '/escola/transferencias', corpo);
    expect([b.statusCode, b.json().revogacao]).toEqual([201, 'pendente']);
  });

  it('confirmação 400, 404, 409 e 502', async () => {
    const corpo = { escola: 'AL-ARA-02', transactionId: 't', turma: 'EF5B-T' };
    const a = await post(servidor().app, '/escola/transferencias', { ...corpo, turma: 'EM1A-M' });
    expect(a.statusCode).toBe(400);
    const b = await post(servidor({ verifica: async () => null }).app, '/escola/transferencias', corpo);
    expect([b.statusCode, b.json().erro]).toEqual([404, 'Pedido expirado.']);
    const pend = await post(servidor({ verifica: async () => 'pendente' }).app, '/escola/transferencias', corpo);
    expect([pend.statusCode, pend.json().erro]).toEqual([409, 'A apresentação ainda não chegou.']);
    const c = await post(servidor({ transferir: { tipo: 'origem-inativa' } }).app, '/escola/transferencias', corpo);
    expect([c.statusCode, c.json().erro]).toEqual([409, 'A matrícula de origem não está ativa.']);
    const d = await post(servidor().app, '/escola/transferencias', { ...corpo, escola: 'AL-MCZ-01' });
    expect([d.statusCode, d.json().erro]).toEqual([409, 'O aluno já está matriculado nesta escola.']);
    const e = await post(
      servidor({ verifica: async () => { throw new VerificadorIndisponivel('x'); } }).app,
      '/escola/transferencias',
      corpo,
    );
    expect([e.statusCode, e.json().erro]).toEqual([502, 'Verificador indisponível.']);
  });

  describe('matrícula com certificado', () => {
    const CONCLUIDA: MatriculaParaEmissao = { ...ORIGEM, numero: '2025-000009', turma: 'EF9A-M', anoLetivo: 2025, situacao: 'concluida', dataConclusao: '2025-12-12' };
    const CERTIFICADO: ResultadoVerificacao = {
      credenciais: [
        {
          credencial: {
            issuer: EMISSOR,
            type: ['VerifiableCredential', 'CertificadoConclusao'],
            credentialSubject: {
              nomeCompleto: 'Ana', cpf: ORIGEM.cpf, dataNascimento: '2010-03-12', numeroMatricula: CONCLUIDA.numero, escola: 'Jaraguá',
              etapa: 'Ensino Fundamental', serie: '9º ano', turno: 'Manhã', anoLetivo: 2025, dataConclusao: '2025-12-12',
            },
          },
          assinaturaValida: true,
          titularValido: true,
          validadeOk: true,
          revogacao: { valida: true, erro: false },
        },
      ],
    };
    const cert = (o: Opcoes = {}) => servidor({ verifica: async () => CERTIFICADO, origem: CONCLUIDA, ...o });
    const corpo = { escola: 'AL-MCZ-03', transactionId: 't' };

    it('o modelo existe e não aparece nos modelos do portal', async () => {
      const { app } = servidor();
      const m = await app.inject({ method: 'GET', url: '/escola/certificados/modelo' });
      expect(m.statusCode).toBe(200);
      const modelo = ModeloPedido.parse(m.json());
      expect(modelo.id).toBe('certificado');
      expect(JSON.stringify(modelo.dcqlQuery)).toContain('CertificadoConclusao');
      const lista = await app.inject({ method: 'GET', url: '/servicos/modelos' });
      expect(lista.json().modelos.map((x: { id: string }) => x.id)).not.toContain('certificado');
    });

    it('conferência 200 com a origem, o ano novo, as turmas e a sugerida', async () => {
      const res = await post(cert().app, '/escola/certificados/conferencia', corpo);
      expect(res.statusCode).toBe(200);
      expect(ConferenciaCertificado.parse(res.json())).toMatchObject({
        decisao: 'aceita',
        origem: { numero: CONCLUIDA.numero, turma: 'EF9A-M', anoLetivo: 2025, etapa: 'Ensino Fundamental', serie: '9º ano' },
        anoLetivo: 2026,
        turmas: [{ cod: 'EM1A-M' }, { cod: 'EM1B-N' }, { cod: 'EM1C-I' }],
        sugerida: 'EM1A-M',
      });
    });

    it('conferência 200 recusada, 400, 404 e 502', async () => {
      const r = await post(cert({ ativa: true }).app, '/escola/certificados/conferencia', corpo);
      expect(r.json()).toMatchObject({ decisao: 'recusada', motivos: ['O aluno já tem matrícula ativa em 2026.'] });
      const a = await post(cert().app, '/escola/certificados/conferencia', { ...corpo, escola: 'XX' });
      expect([a.statusCode, a.json().erro]).toEqual([400, 'Escola fora do catálogo.']);
      const b = await post(cert({ verifica: async () => null }).app, '/escola/certificados/conferencia', corpo);
      expect([b.statusCode, b.json().erro]).toEqual([404, 'Pedido expirado.']);
      const c = await post(cert({ verifica: async () => { throw new VerificadorIndisponivel('x'); } }).app, '/escola/certificados/conferencia', corpo);
      expect([c.statusCode, c.json()]).toEqual([502, { erro: 'Verificador indisponível.' }]);
    });

    it('confirmação 201 com a nova matrícula ativa e o lote automático', async () => {
      const { app, lotes } = cert();
      const res = await post(app, '/escola/certificados', { ...corpo, turma: 'EM1A-M' });
      expect(res.statusCode).toBe(201);
      expect(MatriculaCriada.parse(res.json())).toEqual({ numero: '2026-000001', escola: 'AL-MCZ-03', turma: 'EM1A-M', anoLetivo: 2026, situacao: 'ativa' });
      expect(lotes()).toBe(1);
    });

    it('confirmação 400, 404, 409 e 502', async () => {
      const turma = 'EM1A-M';
      const a = await post(cert().app, '/escola/certificados', { ...corpo, turma: 'EF9A-M' });
      expect([a.statusCode, a.json().erro]).toEqual([400, 'Turma inválida para esta matrícula.']);
      const b = await post(cert({ verifica: async () => null }).app, '/escola/certificados', { ...corpo, turma });
      expect(b.statusCode).toBe(404);
      const c = await post(cert({ ativa: true }).app, '/escola/certificados', { ...corpo, turma });
      expect([c.statusCode, c.json().erro]).toEqual([409, 'O aluno já tem matrícula ativa em 2026.']);
      const d = await post(cert({ verifica: async () => { throw new VerificadorIndisponivel('x'); } }).app, '/escola/certificados', { ...corpo, turma });
      expect([d.statusCode, d.json().erro]).toEqual([502, 'Verificador indisponível.']);
    });
  });
});
