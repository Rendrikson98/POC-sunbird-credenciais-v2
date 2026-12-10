// Testes do verificador externo sobre a amostra real (amostra/) e os snapshots (dids/, listas/, contextos/).
// Rode com: npm test (de avaliacao/conformidade). Sem rede: fetch global é bloqueado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { base64urlnopad } from '@scure/base';
import { verificar, bitDaLista, contextosLidos } from './verificar.mjs';
import { carregarListas } from './snapshot.mjs';

globalThis.fetch = () => { throw new Error('o verificador não pode acessar a rede'); };
const dir = new URL('amostra/', import.meta.url);
const { itens } = JSON.parse(readFileSync(new URL('amostra.json', dir)));
const ler = (it) => JSON.parse(readFileSync(new URL(it.arquivo, dir)));
const listas = carregarListas();
const integra = itens.find((i) => !i.adulterada && i.esperado.revogacao === 'nao_revogada');
const revogada = itens.find((i) => i.esperado.revogacao === 'revogada');

test('íntegra e não revogada', async () => {
  const r = await verificar(ler(integra), listas);
  assert.equal(r.assinatura, 'valida');
  assert.equal(r.revogacao, 'nao_revogada');
});

test('revogada', async () => {
  const r = await verificar(ler(revogada), listas);
  assert.equal(r.assinatura, 'valida');
  assert.equal(r.revogacao, 'revogada');
});

for (const it of itens.filter((i) => i.adulterada)) {
  test(`adulterada: ${it.adulterada}`, async () => {
    assert.equal((await verificar(ler(it), listas)).assinatura, 'invalida');
  });
}

test('lista forjada (bit da revogada apagado) dá lista_invalida', async () => {
  const c = ler(revogada), st = c.credentialStatus, idx = Number(st.revocationListIndex);
  const lista = structuredClone(listas[st.revocationListCredential]);
  const bytes = Buffer.from(require_gunzip(lista.credentialSubject.encodedList));
  bytes[idx >> 3] &= ~(0x80 >> (idx & 7));
  lista.credentialSubject.encodedList = base64urlnopad.encode(gzipSync(bytes));
  assert.equal(bitDaLista(lista.credentialSubject.encodedList, idx), false);
  const r = await verificar(c, { ...listas, [st.revocationListCredential]: lista });
  assert.equal(r.revogacao, 'lista_invalida');
});

test('DID fora do snapshot dá assinatura indisponível', async () => {
  const r = await verificar(ler(integra), listas, fileURLToPath(new URL('nao-existe/', dir)));
  assert.equal(r.assinatura, 'indisponivel');
});

test('contextos só do disco', () => {
  assert.ok(contextosLidos.length > 0);
  // o carregador local lança se o snapshot não existir; aqui basta não ter havido fetch (bloqueado acima)
});

import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
function require_gunzip(u) { return gunzipSync(Buffer.from(u, 'base64url')); }
