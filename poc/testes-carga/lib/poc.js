// poc.js — rotas da api da POC usadas nos cenários (papel do ge.js da suíte original).
import { sleep } from 'k6';
import { get, post, API_URL } from './http.js';

/** Registra só os 3 primeiros erros de cada VU, para o estresse não inundar o log. */
let _erros = 0;
export function registrarErro(nome, r) {
  if (!r.ok && _erros++ < 3) console.error(`${nome}: ${r.erro && r.erro.message}`);
  return r;
}

/** Conclui a apresentação na api (o que a tela faz quando o SDK avisa). Devolve a avaliação. */
export const concluirApresentacao = (modelo, transactionId) =>
  post(API_URL + '/servicos/apresentacoes', { modelo, transactionId }, { name: 'api_apresentacao' });

export const elegiveis = (tipo) => get(`${API_URL}/emissoes/elegiveis?tipo=${tipo}`, { name: 'api_elegiveis' }).total;
export const criarLote = (tipo) => post(API_URL + '/lotes-emissao', { tipo }, { name: 'api_lote_criar', ok: [202] });
export const lerLote = (id) => get(`${API_URL}/lotes-emissao/${id}`, { name: 'api_lote' });

/** Acompanha o lote a cada `intervalo` s até concluir ou passar `limiteS`. Devolve { terminou, segundos, lote }. */
export function esperarLote(id, { intervalo = 1, limiteS = Infinity } = {}) {
  const t0 = Date.now();
  for (;;) {
    const lote = lerLote(id);
    const segundos = (Date.now() - t0) / 1000;
    if (lote.situacao === 'concluido') return { terminou: true, segundos, lote };
    if (segundos >= limiteS) return { terminou: false, segundos, lote };
    sleep(intervalo);
  }
}

/** Emissões de um aluno (GET /alunos/:cpf/credenciais). */
export const credenciaisDo = (cpf, opts = {}) => get(`${API_URL}/alunos/${cpf}/credenciais`, { name: (opts.tag || '') + 'api_credenciais_aluno' }).itens;
