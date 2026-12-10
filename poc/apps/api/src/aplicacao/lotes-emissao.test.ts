import { describe, expect, it, vi } from 'vitest';
import { EmissorIndisponivel, type EmissorCredenciais } from '../portas/emissor-credenciais.js';
import type { Emissao, Recebimento, RepositorioCredenciais } from '../portas/repositorio-credenciais.js';
import type { Lote, RepositorioLotesEmissao } from '../portas/repositorio-lotes-emissao.js';
import type { ResultadoItem } from '../dominio/lote-emissao.js';
import { aoImportarMatriculas } from './emissao-automatica.js';
import type { ResultadoEmissao } from './emitir-credencial.js';
import { criarLote, ProcessadorLotes, reprocessar, recuperarInterrompidos, type DepsLotes } from './lotes-emissao.js';
import { varrerRecebimentos } from './varrer-recebimentos.js';

const AGORA = new Date('2026-12-02T12:00:00Z');
const ok: ResultadoEmissao = { tipo: 'ok', emissao: { id: 'e' } as Emissao };
const silenciar = () => vi.spyOn(console, 'error').mockImplementation(() => {});

/** Repositório em memória: lotes na ordem de criação, itens por número de matrícula. */
function repoFalso(chaveLigada = false) {
  const lotes: { lote: Lote; itens: Map<string, ResultadoItem | null> }[] = [];
  const repo = {
    criar: async (tipo, origem, ids) => {
      const lote: Lote = {
        id: `l${lotes.length + 1}`, tipo, origem, situacao: 'na_fila', criadoEm: AGORA, concluidoEm: null,
        total: ids.length, pendentes: ids.length, emitidas: 0, ignoradas: 0, falhas: 0,
      };
      lotes.push({ lote, itens: new Map(ids.map((i) => [i, null])) });
      return lote;
    },
    obter: async (id) => {
      const l = lotes.find((x) => x.lote.id === id);
      if (!l) return null;
      const r = [...l.itens.values()];
      const conta = (s: string) => r.filter((x) => x?.situacao === s).length;
      return { ...l.lote, pendentes: r.filter((x) => !x).length, emitidas: conta('emitida'), ignoradas: conta('ignorada'), falhas: conta('falha') };
    },
    proximoNaFila: async () => {
      const l = lotes.find((x) => x.lote.situacao === 'na_fila');
      if (!l) return null;
      l.lote.situacao = 'em_andamento';
      return { lote: l.lote, itens: [...l.itens].filter(([, r]) => !r).map(([m]) => ({ matriculaId: m, numero: `N-${m}` })) };
    },
    registrarItem: async (id, m, r) => void lotes.find((x) => x.lote.id === id)!.itens.set(m, r),
    concluir: async (id) => void (lotes.find((x) => x.lote.id === id)!.lote.situacao = 'concluido'),
    reabrirFalhas: async (id) => {
      const l = lotes.find((x) => x.lote.id === id)!;
      let n = 0;
      for (const [m, r] of l.itens) {
        if (r?.situacao !== 'falha') continue;
        l.itens.set(m, null);
        n++;
      }
      l.lote.situacao = 'na_fila';
      return n;
    },
    recuperarInterrompidos: async () => 7,
    chaves: async () => [{ tipo: 'escolar', ligada: chaveLigada }],
  } as Partial<RepositorioLotesEmissao> as RepositorioLotesEmissao;
  return { repo, lotes };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`);
const esperar = () => new Promise<void>((r) => setTimeout(r, 5));
const situacoes = (l: { itens: Map<string, ResultadoItem | null> }) => [...l.itens.values()].map((r) => r?.situacao);

describe('ProcessadorLotes', () => {
  it('passa a origem do lote para emitir', async () => {
    const { repo } = repoFalso();
    await repo.criar('escolar', 'reemissao', ids(2));
    const origens: string[] = [];
    await new ProcessadorLotes(repo, async (_t, _n, o) => (origens.push(o), ok), () => AGORA).despertar();
    expect(origens).toEqual(['reemissao', 'reemissao']);
  });

  it('emite pelo tipo do lote', async () => {
    const { repo } = repoFalso();
    await repo.criar('certificado', 'manual', ids(2));
    const tipos: string[] = [];
    await new ProcessadorLotes(repo, async (t) => (tipos.push(t), ok), () => AGORA).despertar();
    expect(tipos).toEqual(['certificado', 'certificado']);
  });

  it('10 itens com 2 falhas: 8 emitidas, 2 falhas e o lote concluído', async () => {
    const { repo, lotes } = repoFalso();
    await repo.criar('escolar', 'manual', ids(10));
    const emitir = async (_t: string, n: string): Promise<ResultadoEmissao> =>
      n === 'N-m3' || n === 'N-m7' ? { tipo: 'emissor-indisponivel' } : ok;
    await new ProcessadorLotes(repo, emitir, () => AGORA).despertar();
    expect(lotes[0]!.lote.situacao).toBe('concluido');
    expect(situacoes(lotes[0]!).filter((s) => s === 'emitida')).toHaveLength(8);
    expect(situacoes(lotes[0]!).filter((s) => s === 'falha')).toHaveLength(2);
  });

  it('no máximo 4 emissões ao mesmo tempo', async () => {
    const { repo } = repoFalso();
    await repo.criar('escolar', 'manual', ids(12));
    let ativas = 0;
    let maximo = 0;
    const emitir = async (): Promise<ResultadoEmissao> => {
      maximo = Math.max(maximo, ++ativas);
      await esperar();
      ativas--;
      return ok;
    };
    await new ProcessadorLotes(repo, emitir, () => AGORA).despertar();
    expect(maximo).toBe(4);
  });

  it('despertar durante a execução não roda em paralelo e pega o lote novo', async () => {
    const { repo, lotes } = repoFalso();
    await repo.criar('escolar', 'manual', ids(4));
    let ativas = 0;
    let maximo = 0;
    const emitir = async (): Promise<ResultadoEmissao> => {
      maximo = Math.max(maximo, ++ativas);
      await esperar();
      ativas--;
      return ok;
    };
    const p = new ProcessadorLotes(repo, emitir, () => AGORA);
    const primeira = p.despertar();
    await repo.criar('escolar', 'manual', ['x']);
    const segunda = p.despertar();
    await Promise.all([primeira, segunda]);
    expect(lotes.map((l) => l.lote.situacao)).toEqual(['concluido', 'concluido']);
    expect(maximo).toBe(4); // dois laços somariam 5 (4 do primeiro lote + 1 do segundo)
  });

  it('dois lotes saem em ordem de criação e um só por vez', async () => {
    const { repo } = repoFalso();
    await repo.criar('escolar', 'manual', ['a1', 'a2']);
    await repo.criar('escolar', 'automatica', ['b1']);
    const ordem: string[] = [];
    const emitir = async (_t: string, n: string): Promise<ResultadoEmissao> => (ordem.push(n), await esperar(), ok);
    await new ProcessadorLotes(repo, emitir, () => AGORA).despertar();
    expect(ordem.at(-1)).toBe('N-b1');
    expect(ordem.slice(0, 2).sort()).toEqual(['N-a1', 'N-a2']);
  });

  it('erro inesperado vira falha "Erro inesperado." e vai para o log', async () => {
    const log = silenciar();
    const { repo, lotes } = repoFalso();
    await repo.criar('escolar', 'manual', ids(2));
    const emitir = async (_t: string, n: string): Promise<ResultadoEmissao> => {
      if (n === 'N-m0') throw new Error('boom');
      return ok;
    };
    await new ProcessadorLotes(repo, emitir, () => AGORA).despertar();
    expect(lotes[0]!.itens.get('m0')).toMatchObject({ situacao: 'falha', mensagem: 'Erro inesperado.' });
    expect(lotes[0]!.itens.get('m1')?.situacao).toBe('emitida');
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('erro de banco ao buscar o lote é logado e o processador para; despertar de novo funciona', async () => {
    const log = silenciar();
    const { repo, lotes } = repoFalso();
    await repo.criar('escolar', 'manual', ids(1));
    const original = repo.proximoNaFila.bind(repo);
    let falhar = true;
    repo.proximoNaFila = async () => {
      if (falhar) throw new Error('banco fora');
      return original();
    };
    const p = new ProcessadorLotes(repo, async () => ok, () => AGORA);
    await p.despertar();
    expect(lotes[0]!.lote.situacao).toBe('na_fila');
    expect(log).toHaveBeenCalled();
    falhar = false;
    await p.despertar();
    expect(lotes[0]!.lote.situacao).toBe('concluido');
    log.mockRestore();
  });
});

describe('criarLote, reprocessar e recuperar', () => {
  const montar = (elegiveis: number, chaveLigada = false) => {
    const { repo, lotes } = repoFalso(chaveLigada);
    const despertar = vi.fn(async () => {});
    const deps: DepsLotes = {
      repo,
      credenciais: { matriculasElegiveis: async () => ids(elegiveis).map((id) => ({ id, numero: `N-${id}` })) } as unknown as RepositorioCredenciais,
      processador: { despertar },
      agora: () => AGORA,
    };
    return { deps, lotes, despertar };
  };

  it('criarLote sem elegíveis não cria nada; com elegíveis cria e desperta', async () => {
    const vazio = montar(0);
    expect(await criarLote(vazio.deps)('escolar', 'manual')).toEqual({ tipo: 'nenhuma-elegivel' });
    expect(vazio.lotes).toHaveLength(0);
    const cheio = montar(3);
    const r = await criarLote(cheio.deps)('escolar', 'manual');
    expect(r).toMatchObject({ tipo: 'ok', lote: { total: 3, origem: 'manual' } });
    expect(cheio.despertar).toHaveBeenCalledOnce();
  });

  it('criarLote de certificado busca as elegíveis do tipo e grava o tipo no lote', async () => {
    const { repo, lotes } = repoFalso();
    const tipos: string[] = [];
    const deps: DepsLotes = {
      repo,
      credenciais: { matriculasElegiveis: async (t: string) => (tipos.push(t), ids(2).map((id) => ({ id, numero: `N-${id}` }))) } as unknown as RepositorioCredenciais,
      processador: { despertar: async () => {} },
      agora: () => AGORA,
    };
    expect(await criarLote(deps)('certificado', 'manual')).toMatchObject({ tipo: 'ok', lote: { tipo: 'certificado', total: 2 } });
    expect(tipos).toEqual(['certificado']);
    expect(lotes[0]!.lote.tipo).toBe('certificado');
  });

  it('criarLote de reemissão usa as desatualizadas; sem nenhuma, nenhuma-desatualizada', async () => {
    const { repo, lotes } = repoFalso();
    const montarR = (n: number): DepsLotes => ({
      repo,
      credenciais: {
        matriculasDesatualizadas: async () => ids(n).map((id) => ({ id, numero: `N-${id}` })),
        matriculasElegiveis: async () => [],
      } as unknown as RepositorioCredenciais,
      processador: { despertar: async () => {} },
      agora: () => AGORA,
    });
    expect(await criarLote(montarR(0))('escolar', 'reemissao')).toEqual({ tipo: 'nenhuma-desatualizada' });
    expect(lotes).toHaveLength(0);
    expect(await criarLote(montarR(2))('escolar', 'reemissao')).toMatchObject({
      tipo: 'ok', lote: { total: 2, origem: 'reemissao' },
    });
  });

  it('reprocessar só reabre falhas de lote concluído', async () => {
    const { deps, lotes, despertar } = montar(2);
    expect(await reprocessar(deps)('nao-existe')).toEqual({ tipo: 'inexistente' });
    await criarLote(deps)('escolar', 'manual');
    expect(await reprocessar(deps)('l1')).toEqual({ tipo: 'recusada', mensagem: 'O lote ainda não terminou.' });
    lotes[0]!.lote.situacao = 'concluido';
    lotes[0]!.itens.set('m0', { situacao: 'emitida', mensagem: null, emissaoId: 'e' });
    lotes[0]!.itens.set('m1', { situacao: 'ignorada', mensagem: 'x', emissaoId: null });
    expect(await reprocessar(deps)('l1')).toEqual({ tipo: 'recusada', mensagem: 'O lote não tem falhas.' });
    lotes[0]!.itens.set('m1', { situacao: 'falha', mensagem: 'Emissor indisponível.', emissaoId: null });
    despertar.mockClear();
    expect(await reprocessar(deps)('l1')).toMatchObject({ tipo: 'ok', lote: { situacao: 'na_fila', pendentes: 1 } });
    expect(situacoes(lotes[0]!)).toEqual(['emitida', undefined]);
    expect(despertar).toHaveBeenCalledOnce();
  });

  it('recuperarInterrompidos devolve o que o repositório recuperou', async () => {
    expect(await recuperarInterrompidos(montar(0).deps)).toBe(7);
  });

  it('emissão automática: chave ligada cria lote automático; desligada, nada', async () => {
    const ligada = montar(2, true);
    await aoImportarMatriculas(ligada.deps)();
    expect(ligada.lotes.map((l) => l.lote.origem)).toEqual(['automatica']);
    const desligada = montar(2, false);
    await aoImportarMatriculas(desligada.deps)();
    expect(desligada.lotes).toHaveLength(0);
    await aoImportarMatriculas(montar(0, true).deps)(); // sem elegíveis: sem erro
  });
});

describe('varrerRecebimentos', () => {
  const emissao = (id: string, expiraEm: Date): Emissao => ({ id, situacao: 'ofertada', expiraEm }) as Emissao;
  const RECEBIMENTO: Recebimento = { credentialId: 'c', recebidaEm: AGORA, statusListUrl: null, statusListIndex: null, statusPurpose: null };
  const montar = (recebimento: (id: string) => Recebimento | null | Error) => {
    const marcas: string[] = [];
    const repo = {
      listarOfertadas: async () => [
        emissao('recebe', new Date('2026-12-03T00:00:00Z')),
        emissao('expira', new Date('2026-12-01T00:00:00Z')),
      ],
      marcarRecebida: async (id: string) => void marcas.push(`recebida:${id}`),
      marcarExpirada: async (id: string) => void marcas.push(`expirada:${id}`),
    } as unknown as RepositorioCredenciais;
    const emissor = {
      buscarRecebimento: async (_tipo: string, id: string) => {
        const r = recebimento(id);
        if (r instanceof Error) throw r;
        return r;
      },
    } as unknown as EmissorCredenciais;
    return { deps: { repo, emissor, agora: () => AGORA }, marcas };
  };

  it('marca recebida e expirada', async () => {
    const { deps, marcas } = montar((id) => (id === 'recebe' ? RECEBIMENTO : null));
    await varrerRecebimentos(deps);
    expect(marcas).toEqual(['recebida:recebe', 'expirada:expira']);
  });

  it('com o emissor fora do ar não muda nada', async () => {
    const { deps, marcas } = montar(() => new EmissorIndisponivel('fora'));
    await varrerRecebimentos(deps);
    expect(marcas).toEqual([]);
  });
});
