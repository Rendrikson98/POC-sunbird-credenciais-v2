// Consolida saídas do cloc/lizard/git em CSVs. Chamado por medir.sh.
// Adaptado de Poc-Inji/avaliacao/repositorio/consolidar.mjs (por sua vez de poc-sunbird-rc): conjunto SUNBIRD
// (serviços de sunbird-rc-core), TSX/CSS/prisma nos tipos e o modo "plataforma" (diff da branch poc-local
// contra o upstream, mais a configuração de poc/infra) no lugar do "infra" do Inji.
// Uso: node consolidar.mjs sloc <cloc-poc.csv> <cloc-sunbird.csv>
//      node consolidar.mjs complexidade <lizard-poc.csv> <lizard-sunbird.csv>
//      node consolidar.mjs plataforma <raiz-do-repo> <repo-sunbird> | historico
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const R = 'resultados/';
const norm = (p) => p.replaceAll('\\', '/').replace(/^\.\//, '');
const q = (s) => (/[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
const gravar = (nome, linhas) => writeFileSync(R + nome, linhas.join('\n') + '\n');
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
function csv(linha) {
  const o = []; let c = '', asp = false;
  for (let i = 0; i < linha.length; i++) {
    const ch = linha[i];
    if (asp) { if (ch === '"') { if (linha[i + 1] === '"') { c += '"'; i++; } else asp = false; } else c += ch; }
    else if (ch === '"') asp = true; else if (ch === ',') { o.push(c); c = ''; } else c += ch;
  }
  return [...o, c];
}
const ler = (f) => readFileSync(f, 'utf8').split(/\r?\n/).filter(Boolean).map(csv);
// Serviço do Sunbird = pasta em services/ (identity-service, credentials-service...), 2º segmento do caminho.
const servicoSunbird = (arq) => arq.split('/')[1];

// Arquivos de uma árvore (caminhos relativos à raiz do repositório, com /), para conferir que nada ficou sem origem.
const readdirTree = (dir, raiz = dir.replace(/poc\/infra$/, '')) => readdirSync(dir).flatMap((n) => {
  const p = `${dir}/${n}`;
  return statSync(p).isDirectory() ? readdirTree(p, raiz) : [p.slice(raiz.length)];
});

const [modo, a, b] = process.argv.slice(2);

if (modo === 'sloc') {
  const tipoDe = (arq, ling) => {
    if (/\.(js|mjs|ts|tsx)$/.test(arq)) return 'imperativo';
    if (/\.(json|ya?ml|html|css|prisma)$/.test(arq)) return 'declarativo';
    throw new Error(`tipo indefinido para ${arq} (${ling})`);
  };
  const mapa = new Map(ler('componentes.csv').slice(1).map(([f, k]) => [f, k]));
  const itens = [], clocTot = {};
  for (const [conjunto, f] of [['POC', a], ['SUNBIRD', b]]) {
    clocTot[conjunto] = { n: 0, code: 0, comment: 0, blank: 0 };
    for (const [ling, arq0, br, cm, cd] of ler(f).slice(1)) {
      if (ling === 'SUM') { Object.assign(clocTot[conjunto], { code: +cd, comment: +cm, blank: +br }); continue; }
      const arq = norm(arq0);
      const comp = conjunto === 'POC' ? mapa.get(arq) : servicoSunbird(arq);
      itens.push({ conjunto, comp, arq, ling, cd: +cd, cm: +cm, br: +br, tipo: tipoDe(arq, ling) });
      clocTot[conjunto].n++;
    }
  }
  // falha se algum arquivo contado do POC não estiver mapeado (nunca descartar em silêncio)
  const semMapa = itens.filter((i) => !i.comp).map((i) => i.arq);
  if (semMapa.length) { console.error('FALHA: arquivos sem componente em componentes.csv:\n  ' + semMapa.join('\n  ')); process.exit(1); }
  const vistos = new Set(itens.map((i) => i.arq));
  const sobra = [...mapa.keys()].filter((k) => !vistos.has(k));
  if (sobra.length) { console.error('FALHA: entradas de componentes.csv que não foram medidas:\n  ' + sobra.join('\n  ')); process.exit(1); }

  gravar('sloc-por-arquivo.csv', ['conjunto,componente,arquivo,linguagem,codigo,comentarios,brancos,tipo',
    ...itens.map((i) => [i.conjunto, i.comp, q(i.arq), i.ling, i.cd, i.cm, i.br, i.tipo].join(','))]);

  const porComp = ['conjunto,componente,sloc_declarativo,sloc_imperativo,sloc_total,pct_declarativo,pct_imperativo'];
  let ok = true;
  for (const conj of ['POC', 'SUNBIRD']) {
    const g = new Map();
    for (const i of itens.filter((x) => x.conjunto === conj)) {
      const r = g.get(i.comp) ?? g.set(i.comp, { d: 0, i: 0, code: 0, cm: 0, br: 0 }).get(i.comp);
      r[i.tipo === 'declarativo' ? 'd' : 'i'] += i.cd; r.code += i.cd; r.cm += i.cm; r.br += i.br;
    }
    const tot = { d: 0, i: 0, code: 0, cm: 0, br: 0 };
    const lin = (nome, r) => { const t = r.d + r.i; return [conj, nome, r.d, r.i, t, (100 * r.d / t).toFixed(1), (100 * r.i / t).toFixed(1)].join(','); };
    for (const k of [...g.keys()].sort()) { porComp.push(lin(k, g.get(k))); for (const x in tot) tot[x] += g.get(k)[x]; }
    porComp.push(lin('TOTAL', tot));
    const t = clocTot[conj];
    const igual = tot.code === t.code && tot.cm === t.comment && tot.br === t.blank;
    ok &&= igual;
    console.log(`autoverificacao ${conj}: componentes=${tot.code}/${tot.cm}/${tot.br} cloc=${t.code}/${t.comment}/${t.blank} (codigo/comentarios/brancos, ${t.n} arquivos) -> ${igual ? 'OK' : 'FALHA'}`);
  }
  gravar('sloc-por-componente.csv', porComp);
  if (!ok) process.exit(1);
} else if (modo === 'complexidade') {
  const por = new Map(ler(R + 'sloc-por-arquivo.csv').slice(1).map(([cj, cp, ar]) => [cj + '|' + ar, cp]));
  const out = ['conjunto,componente,arquivo,funcao,ccn,nloc'];
  for (const [conj, f] of [['POC', a], ['SUNBIRD', b]]) {
    for (const l of ler(f)) { // lizard: nloc,ccn,token,param,length,location,file,function,long_name,start,end
      const arq = norm(l[6]), comp = por.get(conj + '|' + arq);
      if (!comp) throw new Error('arquivo do lizard fora da medição: ' + arq);
      out.push([conj, comp, q(arq), q(l[7]), l[1], l[0]].join(','));
    }
  }
  gravar('complexidade-funcoes.csv', out);
} else if (modo === 'plataforma') {
  // (1) código do Sunbird alterado: diff de poc-local contra a base upstream (merge-base com origin/main).
  const sb = (...x) => git('-C', b, ...x);
  const base = sb('merge-base', 'poc-local', 'origin/main'), head = sb('rev-parse', 'poc-local');
  const st = new Map(sb('diff', '--name-status', '--no-renames', base, head).split('\n').map((l) => l.split('\t').reverse()));
  const prod = (f) => /^services\/(identity-service|credential-schema|credentials-service|oid4vc-service)\/src\//.test(f) && /\.ts$/.test(f) && !/\.spec\.ts$|\/test\//.test(f);
  const tipo = (f) => (prod(f) ? 'codigo-producao' : /\.spec\.ts$/.test(f) ? 'teste' : 'build-config');
  const out = ['arquivo,status,adicionadas,removidas,tipo'];
  for (const l of sb('diff', '--numstat', '--no-renames', base, head).split('\n')) {
    const [ad, rm, arq] = l.split('\t');
    out.push([q(arq), st.get(arq), ad === '-' ? 0 : ad, rm === '-' ? 0 : rm, tipo(arq)].join(','));
  }
  gravar('sunbird-modificados.csv', out);
  const sujo = sb('status', '--porcelain').split('\n').filter(Boolean).length;
  writeFileSync(R + 'sunbird-versoes.txt', [`base_upstream=${base}`, `head_poc_local=${head}`,
    `descricao=${sb('describe', '--tags')}`, `arvore_suja_arquivos=${sujo}`, ''].join('\n'));
  // (2) configuração de poc/infra: arquivo novo da POC ou cópia de um original do Sunbird (diff contra ele).
  const raiz = a, inf = ['arquivo,origem,situacao,adicionadas,removidas,linhas,motivo'];
  const listados = new Set();
  for (const [arq, origem, motivo] of ler('infra-origem.csv').slice(1)) {
    listados.add(arq);
    const linhas = readFileSync(`${raiz}/${arq}`, 'utf8').split(/\r?\n/).filter((l) => l.trim()).length;
    let sit = 'novo', ad = linhas, rm = 0;
    if (origem) {
      let ns = '';
      try { ns = git('diff', '--no-index', '--numstat', '--ignore-cr-at-eol', `${b}/${origem}`, `${raiz}/${arq}`); }
      catch (e) { ns = String(e.stdout ?? '').trim(); } // diff --no-index sai com 1 quando há diferença
      [ad, rm] = ns ? ns.split('\t').map(Number) : [0, 0];
      sit = ns ? 'modificado' : 'identico';
    }
    inf.push([q(arq), q(origem), sit, ad, rm, linhas, q(motivo)].join(','));
  }
  const faltam = readdirTree(`${raiz}/poc/infra`).filter((f) => !listados.has(f));
  if (faltam.length) { console.error('FALHA: arquivos de poc/infra sem origem em infra-origem.csv:\n  ' + faltam.join('\n  ')); process.exit(1); }
  gravar('sunbird-configuracao.csv', inf);
  const prodAlt = out.slice(1).filter((l) => l.endsWith(',codigo-producao'));
  console.log(`sunbird: base=${base.slice(0, 8)} head=${head.slice(0, 8)} arquivos=${out.length - 1} producao=${prodAlt.length}\n` + inf.join('\n'));
} else if (modo === 'historico') {
  let bruto = '';
  try { bruto = git('log', '--format=%aI|%an'); } catch { /* branch sem commits: git log falha */ }
  if (!bruto) { // sem commits (esta POC ainda não foi commitada): registra zero em vez de falhar
    gravar('historico.csv', ['metrica,valor', 'primeiro_commit,n/d', 'ultimo_commit,n/d', 'dias_corridos,n/d', 'dias_ativos,0', 'commits,0', 'autores_distintos,0']);
    console.log(readFileSync(R + 'historico.csv', 'utf8')); process.exit(0);
  }
  const l = bruto.split('\n').map((x) => x.split('|'));
  const datas = l.map((x) => x[0].slice(0, 10)).sort(); // data de autoria no fuso do próprio commit
  const dia = (d) => Date.parse(d + 'T00:00:00Z') / 864e5;
  const iso = l.map((x) => x[0]).sort((x, y) => Date.parse(x) - Date.parse(y));
  gravar('historico.csv', ['metrica,valor',
    `primeiro_commit,${iso[0]}`, `ultimo_commit,${iso.at(-1)}`,
    `dias_corridos,${dia(datas.at(-1)) - dia(datas[0])}`, `dias_ativos,${new Set(datas).size}`,
    `commits,${l.length}`, `autores_distintos,${new Set(l.map((x) => x[1])).size}`]);
  console.log(readFileSync(R + 'historico.csv', 'utf8'));
}
