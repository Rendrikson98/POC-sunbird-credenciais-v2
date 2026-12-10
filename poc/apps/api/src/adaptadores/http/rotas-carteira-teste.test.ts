import { describe, expect, it } from 'vitest';
import { ErroCarteira, type CarteiraTeste } from '../../portas/carteira-teste.js';
import type { ConsultaAlunos } from '../../portas/consulta-alunos.js';
import type { RepositorioMatriculas } from '../../portas/repositorio-matriculas.js';
import { criarServidor } from './servidor.js';

const CREDENCIAL = { type: ['VerifiableCredential', 'CredencialEscolar'], credentialSubject: { nomeCompleto: 'Ana' } };
const falsa = (falha?: ErroCarteira): CarteiraTeste => ({
  listar: async () => [
    { id: 'a', tipos: CREDENCIAL.type, nome: 'Ana', cpf: '1', numeroMatricula: 'M', emissor: 'did:web:x', recebidaEm: new Date('2026-12-06T10:00:00Z') },
  ],
  obter: async (id) => (id === 'a' ? CREDENCIAL : null),
  resgatar: async () => {
    if (falha) throw falha;
    return { id: 'a', credencial: CREDENCIAL };
  },
  apresentar: async () => {
    if (falha) throw falha;
  },
});
const servidor = (carteiraTeste?: CarteiraTeste) =>
  criarServidor({ sondas: [], repositorioMatriculas: {} as RepositorioMatriculas, consultaAlunos: {} as ConsultaAlunos, carteiraTeste });

describe('rotas da carteira de teste', () => {
  it('não existem com a carteira desligada', async () => {
    const r = await servidor().inject({ method: 'GET', url: '/carteira-teste/credenciais' });
    expect(r.statusCode).toBe(404);
  });

  it('lista, obtém, resgata e apresenta', async () => {
    const app = servidor(falsa());
    const lista = await app.inject({ method: 'GET', url: '/carteira-teste/credenciais' });
    expect(lista.json().itens[0]).toMatchObject({ id: 'a', recebidaEm: '2026-12-06T10:00:00.000Z' });
    expect((await app.inject({ method: 'GET', url: '/carteira-teste/credenciais/a' })).json()).toEqual(CREDENCIAL);
    expect((await app.inject({ method: 'GET', url: '/carteira-teste/credenciais/b' })).statusCode).toBe(404);
    const resgate = await app.inject({ method: 'POST', url: '/carteira-teste/resgates', payload: { oferta: 'x' } });
    expect([resgate.statusCode, resgate.json().id]).toEqual([201, 'a']);
    expect((await app.inject({ method: 'POST', url: '/carteira-teste/apresentacoes', payload: { pedido: 'x' } })).json()).toEqual({ enviada: true });
    for (const r of [lista, resgate]) expect(r.body).not.toContain('chavePrivadaJwk');
  });

  it.each([
    [new ErroCarteira('link-invalido', 'Link de pedido inválido.'), 400],
    [new ErroCarteira('nao-atende', 'A credencial escolhida não atende ao pedido.'), 409],
    [new ErroCarteira('nenhuma', 'Nenhuma credencial guardada atende ao pedido.'), 409],
    [new ErroCarteira('servico', 'Verify recusou (HTTP 500).'), 502],
  ])('erro %s vira %i com a mensagem', async (erro, status) => {
    const r = await servidor(falsa(erro)).inject({ method: 'POST', url: '/carteira-teste/apresentacoes', payload: { pedido: 'x', credencial: 'a' } });
    expect([r.statusCode, r.json().erro]).toEqual([status, erro.message]);
  });

  it('corpo sem link dá 400', async () => {
    const r = await servidor(falsa()).inject({ method: 'POST', url: '/carteira-teste/resgates', payload: {} });
    expect(r.statusCode).toBe(400);
  });
});
