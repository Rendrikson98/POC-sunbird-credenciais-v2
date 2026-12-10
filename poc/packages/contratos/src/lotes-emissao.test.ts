import { describe, expect, it } from 'vitest';
import {
  AlteracaoChave, ChaveEmissao, DetalheLote, Elegiveis, ListaChaves, ListaLotesEmissao, LoteEmissao, NovoLote, Desatualizadas,
} from './lotes-emissao.js';

const lote = {
  id: '6f1c1b0e-8d4e-4c0a-9a53-0c1f2f3a4b5c', tipo: 'escolar', origem: 'manual', situacao: 'concluido',
  criadoEm: '2026-12-02T10:00:00.000Z', concluidoEm: '2026-12-02T10:00:05.000Z',
  total: 3, pendentes: 0, emitidas: 1, ignoradas: 1, falhas: 1,
};

describe('contratos de lotes de emissão', () => {
  it('NovoLote aceita escolar e certificado; reemissão só da escolar', () => {
    expect(NovoLote.safeParse({ tipo: 'escolar' }).success).toBe(true);
    expect(NovoLote.safeParse({ tipo: 'outro' }).success).toBe(false);
    expect(NovoLote.safeParse({ tipo: 'escolar', reemissao: true }).success).toBe(true);
    expect(NovoLote.safeParse({ tipo: 'escolar', reemissao: 'sim' }).success).toBe(false);
    expect(NovoLote.safeParse({ tipo: 'certificado' }).success).toBe(true);
    expect(NovoLote.safeParse({ tipo: 'certificado', reemissao: false }).success).toBe(true);
    expect(NovoLote.safeParse({ tipo: 'certificado', reemissao: true }).success).toBe(false);
    expect(ChaveEmissao.safeParse({ tipo: 'certificado', ligada: true }).success).toBe(false);
  });
  it('LoteEmissao aceita concluído e em andamento sem conclusão', () => {
    expect(LoteEmissao.safeParse(lote).success).toBe(true);
    expect(LoteEmissao.safeParse({ ...lote, situacao: 'em_andamento', concluidoEm: null }).success).toBe(true);
    expect(LoteEmissao.safeParse({ ...lote, situacao: 'parado' }).success).toBe(false);
    expect(LoteEmissao.safeParse({ ...lote, origem: 'reemissao' }).success).toBe(true);
    expect(LoteEmissao.safeParse({ ...lote, origem: 'x' }).success).toBe(false);
  });
  it('DetalheLote e ListaLotesEmissao', () => {
    const item = { cpf: '12345678909', nome: 'Ana', numeroMatricula: '2026-000001', situacao: 'falha', mensagem: 'Emissor indisponível.' };
    expect(DetalheLote.safeParse({ ...lote, itens: [item] }).success).toBe(true);
    expect(DetalheLote.safeParse({ ...lote, itens: [{ ...item, situacao: 'emitida' }] }).success).toBe(false);
    expect(ListaLotesEmissao.safeParse({ itens: [lote] }).success).toBe(true);
  });
  it('Elegiveis, chaves e alteração', () => {
    expect(Elegiveis.safeParse({ tipo: 'escolar', total: 531 }).success).toBe(true);
    expect(Desatualizadas.safeParse({ total: 4 }).success).toBe(true);
    expect(Desatualizadas.safeParse({}).success).toBe(false);
    expect(ChaveEmissao.safeParse({ tipo: 'escolar', ligada: true }).success).toBe(true);
    expect(ListaChaves.safeParse({ itens: [{ tipo: 'escolar', ligada: false }] }).success).toBe(true);
    expect(AlteracaoChave.safeParse({ ligada: 'sim' }).success).toBe(false);
  });
});
