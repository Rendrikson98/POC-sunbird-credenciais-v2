import { defineConfig } from 'vitest/config';

// Os testes de integração zeram o mesmo banco: um arquivo por vez quando eles rodam.
export default defineConfig({
  test: { fileParallelism: process.env.POC_TESTE_INTEGRACAO !== '1' },
});
