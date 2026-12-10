import { describe, expect, it } from 'vitest';
import { SondaHealth } from './sonda-health.js';
import { SondaIdentity } from './sonda-identity.js';

const identity = process.env.IDENTITY_URL ?? 'http://localhost:3532';
const schema = process.env.SCHEMA_URL ?? 'http://localhost:3533';
const credential = process.env.CREDENTIAL_URL ?? 'http://localhost:3100';
const oid4vc = process.env.OID4VC_URL ?? 'http://localhost:3500';

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('sondas do Sunbird (integração)', () => {
  it('Identity resolve o DID do emissor', async () => {
    await expect(new SondaIdentity(identity).verificar()).resolves.toBeUndefined();
  });

  it.each([
    ['credential-schema', schema],
    ['credential', credential],
    ['oid4vc', oid4vc],
  ])('%s está no ar', async (nome, url) => {
    await expect(new SondaHealth(nome, url).verificar()).resolves.toBeUndefined();
  });
});
