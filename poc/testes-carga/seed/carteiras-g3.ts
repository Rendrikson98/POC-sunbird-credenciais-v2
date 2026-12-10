// carteiras-g3.ts — prepara as carteiras do G3 (decisão 7 do design). Rode depois do seed.mjs, de testes-carga/:
//   npx tsx seed/carteiras-g3.ts [--carteiras 50]
// Resgata as primeiras ofertas de .dados/seed.json com o adaptador da carteira de teste (pasta .dados/carteiras/) e grava
// .dados/carteiras-g3.json com, por carteira: credencial, chave do titular e did:jwk (a apresentação é JWT-VP assinada no k6).
// Confere, para cada resgate, que a credencial é do aluno da oferta (a POC Inji achou o Certify trocando credenciais).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CarteiraTesteArquivos } from '../../apps/api/src/adaptadores/carteira-teste/carteira-teste.js';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const i = process.argv.indexOf('--carteiras');
const N = Number(i < 0 ? process.env.G3_CARTEIRAS || 50 : process.argv[i + 1]);

const seed = JSON.parse(readFileSync(join(RAIZ, '.dados', 'seed.json'), 'utf8')) as { escolares: { cpf: string; ofertaUri: string }[] };
if (seed.escolares.length < N) throw new Error(`seed.json tem ${seed.escolares.length} ofertas; o G3 precisa de ${N}.`);

const pasta = join(RAIZ, '.dados', 'carteiras');
const carteira = new CarteiraTesteArquivos({ pasta });

const saida = [];
for (const e of seed.escolares.slice(0, N)) {
  const { id, credencial } = await carteira.resgatar(e.ofertaUri);
  const s = (credencial as { credentialSubject?: { cpf?: string } }).credentialSubject;
  if (s?.cpf !== e.cpf) throw new Error(`credencial trocada: oferta do CPF ${e.cpf} devolveu a do CPF ${s?.cpf}`);
  const { chavePrivadaJwk, didJwk } = JSON.parse(readFileSync(join(pasta, id + '.json'), 'utf8'));
  saida.push({ cpf: e.cpf, didJwk, chavePrivadaJwk, credencial });
}

writeFileSync(join(RAIZ, '.dados', 'carteiras-g3.json'), JSON.stringify(saida));
console.log(`carteiras do G3: ${saida.length} gravadas em .dados/carteiras-g3.json (CPF de cada credencial conferido)`);
