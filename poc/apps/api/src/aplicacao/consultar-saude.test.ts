import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SondaSaude } from '../portas/sonda-saude.js';
import { consultarSaude } from './consultar-saude.js';

const ok = (nome: string): SondaSaude => ({ nome, verificar: async () => {} });
const falha = (nome: string): SondaSaude => ({
  nome,
  verificar: async () => {
    throw new Error('ECONNREFUSED conexão recusada');
  },
});

afterEach(() => vi.useRealTimers());

describe('consultarSaude', () => {
  it('estado ok quando todas as sondas respondem', async () => {
    const r = await consultarSaude([ok('banco'), ok('certify')]);
    expect(r.estado).toBe('ok');
    expect(r.servicos.every((s) => s.disponivel)).toBe(true);
  });

  it('degradado quando uma sonda falha, com detalhe', async () => {
    const r = await consultarSaude([ok('banco'), falha('certify')]);
    expect(r.estado).toBe('degradado');
    expect(r.servicos[0]).toEqual({ nome: 'banco', disponivel: true });
    expect(r.servicos[1]).toMatchObject({ nome: 'certify', disponivel: false });
    expect(r.servicos[1]?.detalhe).toContain('ECONNREFUSED');
  });

  it('sonda lenta é marcada indisponível em ~3 s sem atrasar as demais', async () => {
    vi.useFakeTimers();
    const lenta: SondaSaude = { nome: 'lenta', verificar: () => new Promise(() => {}) };
    const promessa = consultarSaude([ok('banco'), lenta]);
    let resolvida = false;
    void promessa.then(() => (resolvida = true));
    await vi.advanceTimersByTimeAsync(2999);
    expect(resolvida).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const r = await promessa;
    expect(r.estado).toBe('degradado');
    expect(r.servicos[0]?.disponivel).toBe(true);
    expect(r.servicos[1]).toMatchObject({ nome: 'lenta', disponivel: false, detalhe: 'tempo esgotado' });
  });
});
