import { describe, expect, it } from 'vitest';
import { SaudeResposta } from './saude.js';

describe('SaudeResposta', () => {
  it('aceita um exemplo válido', () => {
    const exemplo = {
      estado: 'degradado',
      servicos: [
        { nome: 'postgres', disponivel: true },
        { nome: 'certify', disponivel: false, detalhe: 'tempo esgotado' },
      ],
    };
    expect(SaudeResposta.safeParse(exemplo).success).toBe(true);
  });

  it('rejeita estado desconhecido', () => {
    const invalido = { estado: 'desconhecido', servicos: [] };
    expect(SaudeResposta.safeParse(invalido).success).toBe(false);
  });
});
