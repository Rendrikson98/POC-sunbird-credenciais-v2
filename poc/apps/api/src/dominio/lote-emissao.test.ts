import { describe, expect, it } from 'vitest';
import { podeReprocessar, resultadoDoItem } from './lote-emissao.js';

describe('resultadoDoItem', () => {
  it('ok vira emitida com o id da emissão', () => {
    expect(resultadoDoItem({ tipo: 'ok', emissao: { id: 'e1' } })).toEqual({
      situacao: 'emitida', mensagem: null, emissaoId: 'e1',
    });
  });
  it('recusada vira ignorada com a mensagem', () => {
    expect(resultadoDoItem({ tipo: 'recusada', mensagem: 'Já emitida.' })).toEqual({
      situacao: 'ignorada', mensagem: 'Já emitida.', emissaoId: null,
    });
  });
  it('matrícula inexistente vira ignorada', () => {
    expect(resultadoDoItem({ tipo: 'matricula-inexistente' })).toEqual({
      situacao: 'ignorada', mensagem: 'Matrícula não encontrada.', emissaoId: null,
    });
  });
  it('emissor indisponível vira falha', () => {
    expect(resultadoDoItem({ tipo: 'emissor-indisponivel' })).toEqual({
      situacao: 'falha', mensagem: 'Emissor indisponível.', emissaoId: null,
    });
  });
});

describe('podeReprocessar', () => {
  it('recusa lote que não terminou', () => {
    expect(podeReprocessar({ situacao: 'em_andamento', falhas: 2 })).toBe('O lote ainda não terminou.');
    expect(podeReprocessar({ situacao: 'na_fila', falhas: 0 })).toBe('O lote ainda não terminou.');
  });
  it('recusa lote sem falhas', () => {
    expect(podeReprocessar({ situacao: 'concluido', falhas: 0 })).toBe('O lote não tem falhas.');
  });
  it('aceita lote concluído com falhas', () => {
    expect(podeReprocessar({ situacao: 'concluido', falhas: 1 })).toBeNull();
  });
});
