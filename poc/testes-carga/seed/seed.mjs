#!/usr/bin/env node
// seed.mjs — prepara a base da POC pela api para os testes de carga (decisão 7 do design).
//
//   node seed/seed.mjs [--alunos 5000] [--concluintes 5000] [--api http://127.0.0.1:4100] [--sem-escolar]
//
// 1. desliga a emissão automática e zera os dados (para com erro se o zerar for recusado);
// 2. gera planilhas sintéticas: ativos (2026, CPFs 9 + 00000001..) e concluintes (2025, CPFs 9 + 10000000..),
//    com frequência e 4 notas; escolas e turmas sorteadas do catálogo;
// 3. envia em blocos de 10.000 linhas (o corpo da api aceita até 2 MB);
// 4. emite o lote da Credencial Escolar e espera concluir (salvo --sem-escolar);
// 5. lê as ofertas de cada aluno ativo e grava .dados/seed.json.
// Rode a partir de testes-carga/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BLOCO = 10_000;
export const BASE_CONCLUINTES = 10_000_000;

/** CPF válido de 11 dígitos: '9' + n com 8 dígitos + 2 dígitos verificadores. */
export function cpf(n) {
  const d = ('9' + String(n).padStart(8, '0')).split('').map(Number);
  for (const tam of [9, 10]) {
    const soma = d.slice(0, tam).reduce((s, x, i) => s + x * (tam + 1 - i), 0);
    const r = (soma * 10) % 11;
    d.push(r === 10 ? 0 : r);
  }
  return d.join('');
}

/** Divide as linhas (sem cabeçalho) em blocos de `tam`, cada um com o cabeçalho na frente. */
export function blocos(cabecalho, linhas, tam = BLOCO) {
  const out = [];
  for (let i = 0; i < linhas.length; i += tam) out.push([cabecalho, ...linhas.slice(i, i + tam)].join('\n') + '\n');
  return out;
}

const arg = (nome, padrao) => {
  const i = process.argv.indexOf('--' + nome);
  return i < 0 ? padrao : process.argv[i + 1];
};

async function chamar(api, metodo, rota, corpo, esperado = [200]) {
  const r = await fetch(api + rota, {
    method: metodo,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
    signal: AbortSignal.timeout(600_000),
  });
  const texto = await r.text();
  if (!esperado.includes(r.status)) throw new Error(`${metodo} ${rota} -> HTTP ${r.status}: ${texto.slice(0, 500)}`);
  return texto ? JSON.parse(texto) : null;
}

/** Roda `fn` sobre os itens com no máximo `n` chamadas ao mesmo tempo. */
async function emParalelo(itens, n, fn) {
  const saida = new Array(itens.length);
  let prox = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (prox < itens.length) {
      const i = prox++;
      saida[i] = await fn(itens[i], i);
    }
  }));
  return saida;
}

const sortear = (lista, i) => lista[i % lista.length];
const nota = (i, k) => (5 + ((i * 7 + k * 3) % 50) / 10).toFixed(1);

function planilhas(cat, alunos, concluintes) {
  // ativos em turmas do EF (qualquer série), concluintes no 9º ano do EF
  const turmasEf = cat.turmas.filter((t) => t.etapa === 'EF');
  const turmas9 = turmasEf.filter((t) => t.serie === 9);
  const disc = cat.disciplinas.EF.slice(0, 4);
  const pessoas = [
    ...Array.from({ length: alunos }, (_, i) => ({ cpf: cpf(i + 1), turma: sortear(turmasEf, i), ano: 2026, i })),
    ...Array.from({ length: concluintes }, (_, i) => ({ cpf: cpf(BASE_CONCLUINTES + i + 1), turma: sortear(turmas9, i), ano: 2025, i, conclui: true })),
  ];
  const nasc = (p) => `${p.conclui ? 2010 : 2013}-${String((p.i % 12) + 1).padStart(2, '0')}-${String((p.i % 28) + 1).padStart(2, '0')}`;
  const base = (p) => `${p.cpf},${p.turma.escola},${p.turma.cod},${p.ano}`;
  return {
    matricula: ['cpf,nome,data_nascimento,escola,turma,ano_letivo,situacao',
      pessoas.map((p) => `${p.cpf},Aluno Carga ${p.conclui ? 'C' : 'A'}${String(p.i + 1).padStart(6, '0')},${nasc(p)},${p.turma.escola},${p.turma.cod},${p.ano},ativa`)],
    frequencia: ['cpf,escola,turma,ano_letivo,aulas_dadas,faltas,percentual',
      pessoas.map((p) => { const f = p.i % 60; return `${base(p)},720,${f},${(((720 - f) / 720) * 100).toFixed(1)}`; })],
    notas: ['cpf,escola,turma,ano_letivo,disciplina,nota',
      pessoas.flatMap((p) => disc.map((d, k) => `${base(p)},${d},${nota(p.i, k)}`))],
    concluintes: ['cpf,escola,turma,ano_letivo,data_conclusao',
      pessoas.filter((p) => p.conclui).map((p) => `${base(p)},2025-12-12`)],
  };
}

async function esperarLote(api, id) {
  for (let t = 0; ; t++) {
    const l = await chamar(api, 'GET', `/lotes-emissao/${id}`);
    if (l.situacao === 'concluido') return l;
    if (t % 15 === 0) console.log(`  lote ${id.slice(0, 8)}: ${l.emitidas}/${l.total} emitidas, ${l.falhas} falhas`);
    await new Promise((r) => setTimeout(r, 2000));
  }
}

async function principal() {
  const api = arg('api', process.env.API_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');
  const alunos = Number(arg('alunos', 5000));
  const concluintes = Number(arg('concluintes', 5000));
  const t0 = Date.now();
  const passo = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${m}`);

  passo(`api ${api}: ${alunos} ativos, ${concluintes} concluintes`);
  await chamar(api, 'PUT', '/chaves-emissao/escolar', { ligada: false });
  await chamar(api, 'POST', '/dados/zerar', undefined, [200]); // 409 = há lote em andamento: chamar() lança

  const cat = await chamar(api, 'GET', '/catalogo');
  const p = planilhas(cat, alunos, concluintes);
  for (const tipo of ['matricula', 'frequencia', 'notas', 'concluintes']) {
    const [cab, linhas] = p[tipo];
    if (!linhas.length) continue;
    const partes = blocos(cab, linhas);
    let aceitas = 0;
    for (const [k, conteudo] of partes.entries()) {
      const r = await chamar(api, 'POST', '/planilhas', { tipo, arquivo: `carga-${tipo}-${k + 1}.csv`, conteudo }, [201]);
      if (r.rejeitadas) throw new Error(`${tipo} bloco ${k + 1}: ${r.rejeitadas} linhas rejeitadas, ex.: ${JSON.stringify(r.rejeicoes.slice(0, 3))}`);
      aceitas += r.aceitas;
    }
    passo(`planilha ${tipo}: ${aceitas} linhas em ${partes.length} bloco(s)`);
  }

  const elegiveis = (await chamar(api, 'GET', '/emissoes/elegiveis?tipo=certificado')).total;
  passo(`elegíveis ao certificado: ${elegiveis}`);

  const escolares = [];
  if (!process.argv.includes('--sem-escolar') && alunos > 0) {
    const lote = await chamar(api, 'POST', '/lotes-emissao', { tipo: 'escolar' }, [202]);
    passo(`lote escolar ${lote.id} com ${lote.total} matrículas`);
    const fim = await esperarLote(api, lote.id);
    passo(`lote escolar concluído: ${fim.emitidas} emitidas, ${fim.falhas} falhas, ${fim.ignoradas} ignoradas`);
    if (fim.falhas) throw new Error(`${fim.falhas} falhas no lote escolar`);

    const cpfs = Array.from({ length: alunos }, (_, i) => cpf(i + 1));
    const ofertas = await emParalelo(cpfs, 8, async (c) => {
      const { itens } = await chamar(api, 'GET', `/alunos/${c}/credenciais`);
      const e = itens.find((x) => x.tipo === 'escolar' && x.situacao === 'ofertada' && x.ofertaUri);
      return e ? { cpf: c, ofertaUri: e.ofertaUri, emissaoId: e.id } : null;
    });
    escolares.push(...ofertas.filter(Boolean));
    passo(`ofertas lidas: ${escolares.length} de ${alunos}`);
  }

  fs.mkdirSync(path.join(RAIZ, '.dados'), { recursive: true });
  const destino = path.join(RAIZ, '.dados', 'seed.json');
  fs.writeFileSync(destino, JSON.stringify({
    criadoEm: new Date().toISOString(), api, alunos, concluintes, elegiveisCertificado: elegiveis, escolares,
  }));
  passo(`gravado ${path.relative(RAIZ, destino)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch((e) => {
    console.error('seed falhou: ' + e.message);
    process.exit(1);
  });
}
