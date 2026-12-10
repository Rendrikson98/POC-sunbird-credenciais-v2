// Roda a amostra (amostra/amostra.json) no verificador externo e no verify do Sunbird RC e grava os dois lado a lado.
// Uso: node verificador-externo/rodar-amostra.mjs [--sem-snapshot]
//   sem a opção, salva antes os snapshots oficiais (DID, status lists, contextos) com tudo no ar.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verificar } from './verificar.mjs';
import { salvar, carregarListas } from './snapshot.mjs';
import { verificarNoSunbird, verificarPorId } from '../lib/sunbird-verify.mjs';

const AMOSTRA = fileURLToPath(new URL('amostra/', import.meta.url));
const { itens } = JSON.parse(readFileSync(join(AMOSTRA, 'amostra.json'), 'utf8'));
const creds = itens.map((i) => JSON.parse(readFileSync(join(AMOSTRA, i.arquivo), 'utf8')));
if (!process.argv.includes('--sem-snapshot')) await salvar(creds.filter((_, n) => !itens[n].adulterada));
const listas = carregarListas();

// "ok" = bate com a verdade da amostra; nas adulteradas só a assinatura conta.
export const bate = (esp, assinatura, revogacao) => assinatura === esp.assinatura && (esp.revogacao === 'qualquer' || revogacao === esp.revogacao);

const linhas = [], csv = ['arquivo,tipo,esperado_assinatura,esperado_revogacao,externo_assinatura,externo_revogacao,externo_ok,verify_assinatura,verify_revogacao,verify_ok,porid_assinatura,porid_revogacao,porid_ok'];
for (const [n, it] of itens.entries()) {
  const ext = await verificar(creds[n], listas);
  const ver = await verificarNoSunbird(creds[n]);
  const porId = await verificarPorId(creds[n].id); // só há registro para as credenciais que o credentials-service emitiu
  const l = { ...it, externo: { ...ext, ok: bate(it.esperado, ext.assinatura, ext.revogacao) }, verify: { assinatura: ver.assinatura, revogacao: ver.revogacao, http: ver.http, ok: bate(it.esperado, ver.assinatura, ver.revogacao), bruto: ver.bruto },
    porId: { assinatura: porId.assinatura, revogacao: porId.revogacao, http: porId.http, ok: bate(it.esperado, porId.assinatura, porId.revogacao) } };
  linhas.push(l);
  csv.push([it.arquivo, it.tipo, it.esperado.assinatura, it.esperado.revogacao, ext.assinatura, ext.revogacao, l.externo.ok, ver.assinatura, ver.revogacao, l.verify.ok, porId.assinatura, porId.revogacao, l.porId.ok].join(','));
}
const resumo = (k) => ({ ok: linhas.filter((l) => l[k].ok).length, total: linhas.length, divergentes: linhas.filter((l) => !l[k].ok).map((l) => l.arquivo) });
const saida = { executadoEm: new Date().toISOString(), externo: resumo('externo'), verify: resumo('verify'), porId: resumo('porId'),
  // nas adulteradas a revogação não conta (o verify do Sunbird pode responder qualquer coisa sobre a lista quando a assinatura falha)
  divergencias: linhas.filter((l) => l.externo.assinatura !== l.verify.assinatura || (l.esperado.revogacao !== 'qualquer' && l.externo.revogacao !== l.verify.revogacao))
    .map((l) => ({ arquivo: l.arquivo, esperado: l.esperado, externo: [l.externo.assinatura, l.externo.revogacao], verify: [l.verify.assinatura, l.verify.revogacao] })),
  itens: linhas };
writeFileSync(join(AMOSTRA, 'resultado.json'), JSON.stringify(saida, null, 2));
writeFileSync(join(AMOSTRA, 'resultado.csv'), csv.join('\n') + '\n');
console.log(JSON.stringify({ externo: saida.externo, verify: saida.verify, porId: saida.porId, divergencias: saida.divergencias }, null, 1));
