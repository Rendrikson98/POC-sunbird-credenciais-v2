import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpf, blocos, BASE_CONCLUINTES } from './seed.mjs';

// algoritmo de referência, independente do seed
function cpfValido(c) {
  if (!/^\d{11}$/.test(c) || /^(\d)\1+$/.test(c)) return false;
  const d = c.split('').map(Number);
  for (const t of [9, 10]) {
    const r = ((d.slice(0, t).reduce((s, x, i) => s + x * (t + 1 - i), 0) * 10) % 11) % 10;
    if (r !== d[t]) return false;
  }
  return true;
}

test('CPFs válidos, com prefixo 9 e sem colisão entre ativos e concluintes', () => {
  const ativos = Array.from({ length: 20000 }, (_, i) => cpf(i + 1));
  const conc = Array.from({ length: 20000 }, (_, i) => cpf(BASE_CONCLUINTES + i + 1));
  for (const c of [...ativos, ...conc]) {
    assert.ok(cpfValido(c), c);
    assert.equal(c[0], '9');
  }
  assert.equal(new Set([...ativos, ...conc]).size, 40000);
  assert.equal(cpf(1), '90000000175');
});

test('blocos repetem o cabeçalho e não perdem linhas', () => {
  const linhas = Array.from({ length: 25 }, (_, i) => `l${i}`);
  const b = blocos('cab', linhas, 10);
  assert.equal(b.length, 3);
  assert.ok(b.every((x) => x.startsWith('cab\n')));
  assert.deepEqual(b.flatMap((x) => x.trim().split('\n').slice(1)), linhas);
});
