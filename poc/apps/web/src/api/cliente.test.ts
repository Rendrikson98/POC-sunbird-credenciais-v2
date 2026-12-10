import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiForaDoAr, ErroDaApi, RespostaInvalida, emitirCredencial, revogarCredencial, enviarPlanilha, listarAlunos, listarCredenciaisDoAluno, obterEmissao, listarLotes, obterAluno, obterSaude, zerarDados, contarElegiveis, criarLote, listarLotesEmissao, obterLote, reprocessarLote, listarChaves, definirChave, contarDesatualizadas, reemitirCredencial, listarModelos, concluirApresentacao, criarPedido } from './cliente';

function mockFetch(impl: () => Promise<Response>) {
  vi.stubGlobal('fetch', vi.fn(impl));
}

afterEach(() => vi.unstubAllGlobals());

describe('obterSaude', () => {
  it('devolve a resposta válida', async () => {
    const corpo = { estado: 'ok', servicos: [{ nome: 'banco', disponivel: true }] };
    mockFetch(async () => Response.json(corpo));
    await expect(obterSaude()).resolves.toEqual(corpo);
  });

  it('rejeita corpo fora do contrato', async () => {
    mockFetch(async () => Response.json({ estado: 'quebrado', servicos: [] }));
    await expect(obterSaude()).rejects.toBeInstanceOf(RespostaInvalida);
  });

  it('rede indisponível vira ApiForaDoAr', async () => {
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(obterSaude()).rejects.toBeInstanceOf(ApiForaDoAr);
  });

  it('HTTP diferente de 200 vira ApiForaDoAr', async () => {
    mockFetch(async () => new Response('', { status: 502 }));
    await expect(obterSaude()).rejects.toBeInstanceOf(ApiForaDoAr);
  });
});

describe('requisitar (funções do Hub)', () => {
  it('422 com ErroResposta vira ErroDaApi com colunasFaltando', async () => {
    mockFetch(async () => Response.json({ erro: 'faltam colunas', colunasFaltando: ['situacao'] }, { status: 422 }));
    const erro = await listarLotes().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDaApi);
    expect(erro).toMatchObject({ message: 'faltam colunas', colunasFaltando: ['situacao'] });
  });

  it('5xx e rede viram ApiForaDoAr', async () => {
    mockFetch(async () => new Response('', { status: 500 }));
    await expect(listarLotes()).rejects.toBeInstanceOf(ApiForaDoAr);
    mockFetch(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(zerarDados()).rejects.toBeInstanceOf(ApiForaDoAr);
  });

  it('5xx com corpo de erro da api vira ErroDaApi', async () => {
    mockFetch(async () => Response.json({ erro: 'Emissor indisponível.' }, { status: 502 }));
    await expect(emitirCredencial('M1')).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Emissor indisponível.' });
  });

  it('resposta fora do contrato vira RespostaInvalida', async () => {
    mockFetch(async () => Response.json({ alunos: 'x' }));
    await expect(zerarDados()).rejects.toBeInstanceOf(RespostaInvalida);
  });

  it('enviarPlanilha manda tipo, nome e conteúdo do arquivo', async () => {
    const lote = { id: '1', tipo: 'matricula', arquivo: 'm.csv', recebidoEm: 'x', total: 1, aceitas: 1, rejeitadas: 0, novas: 1, atualizadas: 0, rejeicoes: [] };
    const f = vi.fn<typeof fetch>(async () => Response.json(lote, { status: 201 }));
    vi.stubGlobal('fetch', f);
    await expect(enviarPlanilha(new File(['cpf\n1'], 'm.csv'), 'notas')).resolves.toEqual(lote);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('/api/planilhas');
    expect(JSON.parse(init!.body as string)).toEqual({ tipo: 'notas', arquivo: 'm.csv', conteudo: 'cpf\n1' });
  });

  it('zerarDados faz POST sem corpo e sem content-type JSON', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ alunos: 0, matriculas: 0, frequencias: 0, notas: 0, conclusoes: 0, credenciais: 0, lotes: 0, lotesEmissao: 0 }));
    vi.stubGlobal('fetch', f);
    await zerarDados();
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('/api/dados/zerar');
    expect(init).toEqual({ method: 'POST' });
  });
});

describe('alunos', () => {
  const pagina = { itens: [], total: 0, pagina: 1, tamanho: 50 };

  it('listarAlunos só leva na querystring os campos preenchidos', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json(pagina));
    vi.stubGlobal('fetch', f);
    await listarAlunos({ pagina: 2, busca: 'Júlia', escola: '', situacao: undefined });
    expect(f.mock.calls[0]![0]).toBe('/api/alunos?pagina=2&busca=J%C3%BAlia');
    await listarAlunos({});
    expect(f.mock.calls[1]![0]).toBe('/api/alunos');
  });

  it('obterAluno codifica o CPF e 404 vira ErroDaApi', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ erro: 'Aluno não encontrado.' }, { status: 404 }));
    vi.stubGlobal('fetch', f);
    await expect(obterAluno('1/2')).rejects.toMatchObject({ message: 'Aluno não encontrado.' });
    expect(f.mock.calls[0]![0]).toBe('/api/alunos/1%2F2');
  });
});

describe('credenciais', () => {
  const emissao = {
    id: '3f1c1b5e-6c1a-4a53-9a38-1d9f3c0a1b11', tipo: 'escolar', numeroMatricula: 'M1', situacao: 'ofertada',
    emitidaEm: '2026-01-01T10:00:00Z', expiraEm: '2026-01-01T10:15:00Z', recebidaEm: null, revogadaEm: null, motivoRevogacao: null, ofertaUri: 'openid-credential-offer://x', desatualizada: false,
  };

  it('emitirCredencial faz POST com tipo e matrícula', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json(emissao, { status: 201 }));
    vi.stubGlobal('fetch', f);
    await expect(emitirCredencial('M1')).resolves.toEqual(emissao);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe('/api/credenciais');
    expect(JSON.parse(init!.body as string)).toEqual({ tipo: 'escolar', matricula: 'M1' });
  });

  it('revogarCredencial faz POST do motivo; 409 vira ErroDaApi', async () => {
    const f = vi.fn<typeof fetch>(async () => Response.json({ ...emissao, situacao: 'revogada', revogadaEm: '2026-01-02T10:00:00Z', motivoRevogacao: 'Erro' }));
    vi.stubGlobal('fetch', f);
    await expect(revogarCredencial(emissao.id, 'Erro')).resolves.toMatchObject({ situacao: 'revogada' });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe(`/api/credenciais/${emissao.id}/revogacao`);
    expect(JSON.parse(init!.body as string)).toEqual({ motivo: 'Erro' });
    mockFetch(async () => Response.json({ erro: 'Já revogada.' }, { status: 409 }));
    await expect(revogarCredencial(emissao.id, 'x')).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Já revogada.' });
  });

  it('obterEmissao e listarCredenciaisDoAluno chamam as rotas certas', async () => {
    const f = vi.fn<typeof fetch>(async (u) => Response.json(String(u).endsWith('credenciais') ? { itens: [emissao] } : emissao));
    vi.stubGlobal('fetch', f);
    await obterEmissao(emissao.id);
    await listarCredenciaisDoAluno('111');
    expect(f.mock.calls.map(([u]) => u)).toEqual([`/api/credenciais/${emissao.id}`, '/api/alunos/111/credenciais']);
  });
});

describe('lotes de emissão', () => {
  const lote = { id: '3f6c1c0e-6a0e-4c43-9a55-0d6a0a0f2a11', tipo: 'escolar', origem: 'manual', situacao: 'na_fila', criadoEm: '2026-01-01T12:00:00.000Z', concluidoEm: null, total: 2, pendentes: 2, emitidas: 0, ignoradas: 0, falhas: 0 };

  it('chama as rotas da decisão 6 com método e corpo certos', async () => {
    const f = vi.fn<typeof fetch>(async (url, init) => {
      const u = String(url);
      if (u.startsWith('/api/emissoes/elegiveis')) return Response.json({ tipo: 'escolar', total: 5 });
      if (u === '/api/lotes-emissao') return init?.method === 'POST' ? Response.json(lote, { status: 202 }) : Response.json({ itens: [lote] });
      if (u === '/api/chaves-emissao') return Response.json({ itens: [{ tipo: 'escolar', ligada: false }] });
      if (u === '/api/chaves-emissao/escolar') return Response.json({ tipo: 'escolar', ligada: true });
      if (u.endsWith('/reprocessamento')) return Response.json(lote, { status: 202 });
      return Response.json({ ...lote, itens: [] });
    });
    vi.stubGlobal('fetch', f);
    await expect(contarElegiveis()).resolves.toEqual({ tipo: 'escolar', total: 5 });
    await expect(listarLotesEmissao()).resolves.toEqual({ itens: [lote] });
    await expect(listarChaves()).resolves.toEqual({ itens: [{ tipo: 'escolar', ligada: false }] });
    await expect(definirChave(true)).resolves.toEqual({ tipo: 'escolar', ligada: true });
    await criarLote();
    await reprocessarLote(lote.id);
    await obterLote(lote.id);
    expect(f.mock.calls.map(([u, i]) => `${i?.method ?? 'GET'} ${u}`)).toEqual([
      'GET /api/emissoes/elegiveis?tipo=escolar',
      'GET /api/lotes-emissao',
      'GET /api/chaves-emissao',
      'PUT /api/chaves-emissao/escolar',
      'POST /api/lotes-emissao',
      `POST /api/lotes-emissao/${lote.id}/reprocessamento`,
      `GET /api/lotes-emissao/${lote.id}`,
    ]);
    expect(JSON.parse(f.mock.calls[3]![1]!.body as string)).toEqual({ ligada: true });
    expect(JSON.parse(f.mock.calls[4]![1]!.body as string)).toEqual({ tipo: 'escolar' });
  });

  it('409 vira ErroDaApi com a mensagem', async () => {
    mockFetch(async () => Response.json({ erro: 'Nenhuma matrícula elegível.' }, { status: 409 }));
    await expect(criarLote()).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Nenhuma matrícula elegível.' });
  });

  it('reemissão: rotas e corpo do lote', async () => {
    const f = vi.fn<typeof fetch>(async (url) => {
      const u = String(url);
      if (u.includes('desatualizadas')) return Response.json({ total: 2 });
      if (u.endsWith('/reemissao')) return Response.json({ erro: 'Emissor indisponível.' }, { status: 502 });
      return Response.json(lote, { status: 202 });
    });
    vi.stubGlobal('fetch', f);
    await expect(contarDesatualizadas()).resolves.toEqual({ total: 2 });
    await expect(reemitirCredencial('abc')).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Emissor indisponível.' });
    await criarLote({ reemissao: true });
    expect(f.mock.calls.map(([u, i]) => `${i?.method ?? 'GET'} ${u}`)).toEqual([
      'GET /api/emissoes/desatualizadas?tipo=escolar',
      'POST /api/credenciais/abc/reemissao',
      'POST /api/lotes-emissao',
    ]);
    expect(JSON.parse(f.mock.calls[2]![1]!.body as string)).toEqual({ tipo: 'escolar', reemissao: true });
  });
});

describe('portal de serviços', () => {
  it('listarModelos valida o contrato', async () => {
    const modelo = { id: 'biblioteca', nome: 'Biblioteca', descricao: 'd', tipoCredencial: 'CredencialEscolar', campos: [{ rotulo: 'Nome', caminho: ['nomeCompleto'] }], dcqlQuery: { credentials: [] } };
    mockFetch(async () => Response.json({ modelos: [modelo] }));
    await expect(listarModelos()).resolves.toEqual({ modelos: [modelo] });
    mockFetch(async () => Response.json({ modelos: [{ id: 'x' }] }));
    await expect(listarModelos()).rejects.toBeInstanceOf(RespostaInvalida);
  });

  it('concluirApresentacao envia modelo e transação e devolve a decisão', async () => {
    const corpo = { decisao: 'aceita', motivos: [], campos: [{ rotulo: 'Nome', valor: 'Ana' }] };
    const fetchFalso = vi.fn<typeof fetch>(async () => Response.json(corpo));
    vi.stubGlobal('fetch', fetchFalso);
    await expect(concluirApresentacao('biblioteca', 't1')).resolves.toEqual(corpo);
    expect(fetchFalso).toHaveBeenCalledWith('/api/servicos/apresentacoes', expect.objectContaining({ method: 'POST', body: JSON.stringify({ modelo: 'biblioteca', transactionId: 't1' }) }));
  });

  it('concluirApresentacao devolve o pendente do 202', async () => {
    mockFetch(async () => Response.json({ estado: 'pendente' }, { status: 202 }));
    await expect(concluirApresentacao('biblioteca', 't1')).resolves.toEqual({ estado: 'pendente' });
  });

  it('404 de pedido expirado vira ErroDaApi', async () => {
    mockFetch(async () => Response.json({ erro: 'Pedido expirado.' }, { status: 404 }));
    await expect(concluirApresentacao('biblioteca', 't1')).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Pedido expirado.' });
  });

  it('criarPedido envia o modelo e devolve transação e QR', async () => {
    const corpo = { transactionId: 't1', qr: 'openid4vp://x' };
    const fetchFalso = vi.fn<typeof fetch>(async () => Response.json(corpo, { status: 201 }));
    vi.stubGlobal('fetch', fetchFalso);
    await expect(criarPedido('biblioteca')).resolves.toEqual(corpo);
    expect(fetchFalso).toHaveBeenCalledWith('/api/servicos/pedidos', expect.objectContaining({ method: 'POST', body: JSON.stringify({ modelo: 'biblioteca' }) }));
  });

  it('502 com erro vira ErroDaApi com a mensagem', async () => {
    mockFetch(async () => Response.json({ erro: 'Verificador indisponível.' }, { status: 502 }));
    await expect(concluirApresentacao('biblioteca', 't1')).rejects.toMatchObject({ name: 'ErroDaApi', message: 'Verificador indisponível.' });
  });
});
