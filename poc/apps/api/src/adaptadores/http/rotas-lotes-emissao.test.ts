import { ChaveEmissao, Desatualizadas, DetalheLote, Elegiveis, ErroResposta, ListaChaves, ListaLotesEmissao, LoteEmissao } from '@poc/contratos';
import { describe, expect, it, vi } from 'vitest';
import type { DepsLotes } from '../../aplicacao/lotes-emissao.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioCredenciais } from '../../portas/repositorio-credenciais.js';
import type { Lote, RepositorioLotesEmissao } from '../../portas/repositorio-lotes-emissao.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const ID = '0b1f1a4e-5c3a-4c0e-9f57-1f3a2f1d7a10';
const lote = (s: Partial<Lote> = {}): Lote => ({
  id: ID, tipo: 'escolar', origem: 'manual', situacao: 'concluido', criadoEm: new Date('2026-12-02T12:00:00Z'),
  concluidoEm: new Date('2026-12-02T12:01:00Z'), total: 3, pendentes: 0, emitidas: 1, ignoradas: 1, falhas: 1, ...s,
});

function montar(opcoes: { lote?: Lote | null; elegiveis?: number; desatualizadas?: number; chaveLigada?: boolean } = {}) {
  const { lote: l = lote(), elegiveis = 2, desatualizadas = 3, chaveLigada = false } = opcoes;
  const despertar = vi.fn(async () => {});
  const criar = vi.fn(async () => lote({ situacao: 'na_fila', concluidoEm: null, origem: 'manual' }));
  const repo = {
    criar,
    listar: async () => (l ? [l] : []),
    obter: async () => l,
    itensNaoEmitidos: async () => [
      { matriculaId: 'x', numeroMatricula: 'M-1', cpf: '52998224725', nome: 'Ana', situacao: 'falha', mensagem: 'Emissor indisponível.' },
    ],
    reabrirFalhas: async () => 1,
    chaves: async () => [{ tipo: 'escolar', ligada: chaveLigada }],
    definirChave: vi.fn(async () => {}),
  } as unknown as RepositorioLotesEmissao;
  const lotes: DepsLotes = {
    repo,
    credenciais: {
      matriculasElegiveis: async () => Array.from({ length: elegiveis }, (_, i) => ({ id: `${i}`, numero: `N${i}` })),
      matriculasDesatualizadas: async () => Array.from({ length: desatualizadas }, (_, i) => ({ id: `${i}`, numero: `D${i}` })),
    } as unknown as RepositorioCredenciais,
    processador: { despertar },
    agora: () => new Date('2026-12-02T12:00:00Z'),
  };
  const repositorioMatriculas = {
    gravarLote: async (l: { arquivo: string; total: number; tipo: string }) =>
      ({ id: 'p', tipo: l.tipo, arquivo: l.arquivo, recebidoEm: '2026-01-01T00:00:00.000Z', total: l.total, aceitas: 1, rejeitadas: 0, novas: 1, atualizadas: 0, rejeicoes: [] }),
  } as unknown as RepositorioMatriculas;
  const app = criarServidor({ sondas: [], repositorioMatriculas, consultaAlunos: {} as ConsultaAlunos, lotes });
  return { app, criar, despertar, repo };
}

describe('rotas de lotes de emissão', () => {
  it('GET /emissoes/elegiveis', async () => {
    const res = await montar({ elegiveis: 5 }).app.inject({ method: 'GET', url: '/emissoes/elegiveis?tipo=escolar' });
    expect(Elegiveis.parse(res.json())).toEqual({ tipo: 'escolar', total: 5 });
    expect((await montar().app.inject({ method: 'GET', url: '/emissoes/elegiveis?tipo=x' })).statusCode).toBe(400);
  });

  it('certificado: elegíveis, lote 202 e reemissão 400; a chave do certificado não existe', async () => {
    const { app, criar } = montar({ elegiveis: 4 });
    const el = await app.inject({ method: 'GET', url: '/emissoes/elegiveis?tipo=certificado' });
    expect(Elegiveis.parse(el.json())).toEqual({ tipo: 'certificado', total: 4 });
    const ok = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'certificado' } });
    expect(ok.statusCode).toBe(202);
    expect(criar).toHaveBeenCalledWith('certificado', 'manual', ['0', '1', '2', '3']);
    const re = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'certificado', reemissao: true } });
    expect(re.statusCode).toBe(400);
    const chave = await app.inject({ method: 'PUT', url: '/chaves-emissao/certificado', payload: { ligada: true } });
    expect(chave.statusCode).toBe(400);
  });

  it('POST /lotes-emissao: 202 e desperta; 409 sem elegíveis', async () => {
    const { app, despertar } = montar();
    const res = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } });
    expect(res.statusCode).toBe(202);
    expect(LoteEmissao.parse(res.json())).toMatchObject({ situacao: 'na_fila', origem: 'manual' });
    expect(despertar).toHaveBeenCalledOnce();
    const vazio = await montar({ elegiveis: 0 }).app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } });
    expect([vazio.statusCode, ErroResposta.parse(vazio.json()).erro]).toEqual([409, 'Nenhuma matrícula elegível.']);
  });

  it('GET /emissoes/desatualizadas', async () => {
    const res = await montar({ desatualizadas: 4 }).app.inject({ method: 'GET', url: '/emissoes/desatualizadas?tipo=escolar' });
    expect(Desatualizadas.parse(res.json())).toEqual({ total: 4 });
  });

  it('POST /lotes-emissao com reemissao: origem reemissao; 409 sem desatualizadas', async () => {
    const { app, criar } = montar();
    const res = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar', reemissao: true } });
    expect(res.statusCode).toBe(202);
    expect(criar).toHaveBeenCalledWith('escolar', 'reemissao', ['0', '1', '2']);
    const vazio = await montar({ desatualizadas: 0 }).app.inject({
      method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar', reemissao: true },
    });
    expect([vazio.statusCode, vazio.json().erro]).toEqual([409, 'Nenhuma credencial desatualizada.']);
  });

  it('GET /lotes-emissao e /lotes-emissao/:id', async () => {
    const { app } = montar();
    expect(ListaLotesEmissao.parse((await app.inject({ method: 'GET', url: '/lotes-emissao' })).json()).itens).toHaveLength(1);
    const det = await app.inject({ method: 'GET', url: `/lotes-emissao/${ID}` });
    expect(DetalheLote.parse(det.json()).itens).toEqual([
      { numeroMatricula: 'M-1', cpf: '52998224725', nome: 'Ana', situacao: 'falha', mensagem: 'Emissor indisponível.' },
    ]);
    const falta = await montar({ lote: null }).app.inject({ method: 'GET', url: `/lotes-emissao/${ID}` });
    expect([falta.statusCode, falta.json().erro]).toEqual([404, 'Lote não encontrado.']);
  });

  it('POST /lotes-emissao/:id/reprocessamento: 202, 404 e 409', async () => {
    const ok = montar();
    const res = await ok.app.inject({ method: 'POST', url: `/lotes-emissao/${ID}/reprocessamento` });
    expect(res.statusCode).toBe(202);
    expect(ok.despertar).toHaveBeenCalledOnce();
    expect((await montar({ lote: null }).app.inject({ method: 'POST', url: `/lotes-emissao/${ID}/reprocessamento` })).statusCode).toBe(404);
    const sem = await montar({ lote: lote({ falhas: 0 }) }).app.inject({ method: 'POST', url: `/lotes-emissao/${ID}/reprocessamento` });
    expect([sem.statusCode, sem.json().erro]).toEqual([409, 'O lote não tem falhas.']);
    const andando = await montar({ lote: lote({ situacao: 'em_andamento' }) }).app.inject({ method: 'POST', url: `/lotes-emissao/${ID}/reprocessamento` });
    expect([andando.statusCode, andando.json().erro]).toEqual([409, 'O lote ainda não terminou.']);
  });

  it('GET e PUT /chaves-emissao', async () => {
    const { app, repo } = montar();
    expect(ListaChaves.parse((await app.inject({ method: 'GET', url: '/chaves-emissao' })).json()).itens).toEqual([{ tipo: 'escolar', ligada: false }]);
    const res = await app.inject({ method: 'PUT', url: '/chaves-emissao/escolar', payload: { ligada: true } });
    expect(ChaveEmissao.parse(res.json())).toEqual({ tipo: 'escolar', ligada: true });
    expect(repo.definirChave).toHaveBeenCalledWith('escolar', true);
    expect((await app.inject({ method: 'PUT', url: '/chaves-emissao/outra', payload: { ligada: true } })).statusCode).toBe(400);
  });
});

describe('gancho da planilha de matrícula', () => {
  const planilha = (tipo: string) => ({
    tipo, arquivo: 'a.csv',
    conteudo: 'cpf,nome,data_nascimento,escola,turma,ano_letivo,situacao\n11122230109,Ana Clara Ribeiro,2014-03-12,AL-MCZ-01,EF6A-M,2026,ativa',
  });

  it('chave ligada: cria o lote automático e responde 201', async () => {
    const { app, criar } = montar({ chaveLigada: true });
    const res = await app.inject({ method: 'POST', url: '/planilhas', payload: planilha('matricula') });
    expect(res.statusCode).toBe(201);
    expect(criar).toHaveBeenCalledWith('escolar', 'automatica', ['0', '1']);
  });

  it('chave desligada: nenhum lote', async () => {
    const { app, criar } = montar();
    expect((await app.inject({ method: 'POST', url: '/planilhas', payload: planilha('matricula') })).statusCode).toBe(201);
    expect(criar).not.toHaveBeenCalled();
  });

  it('planilha rejeitada não cria lote', async () => {
    const { app, criar } = montar({ chaveLigada: true });
    const res = await app.inject({ method: 'POST', url: '/planilhas', payload: { tipo: 'matricula', arquivo: 'a.csv', conteudo: 'cpf\n1' } });
    expect(res.statusCode).toBe(422);
    expect(criar).not.toHaveBeenCalled();
  });
});
