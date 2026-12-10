import { describe, expect, it } from 'vitest';
import { criarPool } from './conexao.js';

describe('criarPool', () => {
  it('não derruba o processo quando uma conexão ociosa cai', async () => {
    const pool = criarPool('postgres://poc:poc@localhost:5437/gestao_escolar');
    // sem ouvinte, emit('error') lançaria a exceção aqui
    expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow();
    await pool.end();
  });
});
