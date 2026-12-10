import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { apresentar, CarteiraTesteArquivos, resgatarOferta } from '../carteira-teste/carteira-teste.js';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import type { DadosCredencialEscolar } from '../../dominio/credencial-escolar.js';
import { criarBanco } from '../postgres/conexao.js';
import { ConsultaAlunosPostgres } from '../postgres/consulta-alunos.js';
import { RepositorioCredenciaisPostgres } from '../postgres/repositorio-credenciais.js';
import { RepositorioMatriculasPostgres } from '../postgres/repositorio-matriculas.js';
import { EmissorSunbird } from '../sunbird/emissor-sunbird.js';
import { DID_EMISSOR } from '../sunbird/sonda-identity.js';
import { VerificadorSunbird } from '../sunbird/verificador-sunbird.js';
import { criarServidor } from './servidor.js';

const urlBd = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';
const urls = {
  schema: process.env.SCHEMA_URL ?? 'http://localhost:3533',
  credential: process.env.CREDENTIAL_URL ?? 'http://localhost:3100',
  oid4vc: process.env.OID4VC_URL ?? 'http://localhost:3500',
};
const PASTA_CARTEIRA = fileURLToPath(new URL('../../../../../.carteira-teste/', import.meta.url));

// Dois alunos da planilha de exemplo; a credencial de matrícula encerrada sai direto do emissor (a api só emite matrícula ativa).
const [cabecalho, ...linhas] = readFileSync(new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url), 'utf8')
  .trim()
  .split(/\r?\n/);
const CSV = [cabecalho, linhas[0], linhas[1]].join('\n');
const CPFS = linhas.slice(0, 2).map((l) => l.split(',')[0]!);

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('apresentação a um serviço (ponta a ponta)', () => {
  const bd = criarBanco(urlBd);
  const repoMatriculas = new RepositorioMatriculasPostgres(bd);
  const emissor = new EmissorSunbird(urls);
  const app = criarServidor({
    sondas: [],
    repositorioMatriculas: repoMatriculas,
    consultaAlunos: new ConsultaAlunosPostgres(bd),
    credenciais: {
      repo: new RepositorioCredenciaisPostgres(bd),
      emissor,
      agora: () => new Date(),
    },
    apresentacoes: {
      verificador: new VerificadorSunbird({ ...urls, emissor: DID_EMISSOR }),
      emissorConfiavel: DID_EMISSOR,
      agora: () => new Date(),
    },
    carteiraTeste: new CarteiraTesteArquivos(),
  });
  const carteiras: string[] = [];
  afterAll(async () => {
    for (const f of carteiras) rmSync(f, { force: true });
    await app.close();
    await bd.destroy();
  });

  /** Resgata a oferta e devolve o arquivo da carteira que o resgate gravou. */
  async function resgatar(ofertaUri: string) {
    const antes = new Set(existsSync(PASTA_CARTEIRA) ? readdirSync(PASTA_CARTEIRA) : []);
    const credencial = await resgatarOferta(ofertaUri);
    const novo = readdirSync(PASTA_CARTEIRA).filter((f) => !antes.has(f));
    expect(novo).toHaveLength(1);
    const arquivo = join(PASTA_CARTEIRA, novo[0]!);
    carteiras.push(arquivo);
    return { credencial, arquivo };
  }

  /** Emite pela api e resgata de imediato. */
  async function emitirEResgatar(cpf: string) {
    const aluno = await app.inject({ method: 'GET', url: `/alunos/${cpf}` });
    const numero = aluno.json().matriculas[0].numero as string;
    const emitida = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'escolar', matricula: numero } });
    expect(emitida.statusCode).toBe(201);
    return { id: emitida.json().id as string, ...(await resgatar(emitida.json().ofertaUri)) };
  }

  /** Faz o papel da tela: pede o pedido pela rota, apresenta com a carteira de teste e pede o resultado. */
  async function apresentarAoModelo(idModelo: string, arquivo: string) {
    const pedido = await app.inject({ method: 'POST', url: '/servicos/pedidos', payload: { modelo: idModelo } });
    expect(pedido.statusCode).toBe(201);
    const { transactionId, qr } = pedido.json() as { transactionId: string; qr: string };
    const consulta = () => app.inject({ method: 'POST', url: '/servicos/apresentacoes', payload: { modelo: idModelo, transactionId } });
    const antes = await consulta();
    expect([antes.statusCode, antes.json()]).toEqual([202, { estado: 'pendente' }]);
    await apresentar(qr, { arquivo }).catch(() => undefined); // recusa do oid4vc (403) é um resultado, não erro do teste
    const res = await consulta();
    expect(res.statusCode).toBe(200);
    return res.json() as { decisao: string; motivos: string[]; campos: { rotulo: string; valor: unknown }[] };
  }

  it('aceita, recusa revogada, recusa matrícula encerrada e vencida, e responde 202 e 404', async () => {
    await repoMatriculas.zerar();
    const r = await importarPlanilha(repoMatriculas, { tipo: 'matricula', arquivo: 'duas.csv', conteudo: CSV });
    expect(r).toHaveProperty('lote');

    const a = await emitirEResgatar(CPFS[0]!);
    const b = await emitirEResgatar(CPFS[1]!);

    const ok = await apresentarAoModelo('biblioteca', a.arquivo);
    expect(ok).toMatchObject({ decisao: 'aceita', motivos: [] });
    expect(ok.campos.map((x) => x.rotulo)).toEqual(['Nome', 'Escola', 'Ano letivo', 'Situação da matrícula']);
    expect(ok.campos.at(-1)!.valor).toBe('ATIVA');

    const transporte = await apresentarAoModelo('transporte', a.arquivo);
    expect(transporte.decisao).toBe('aceita');
    expect(transporte.campos).toHaveLength(6);
    expect(transporte.campos.every((x) => x.valor !== null)).toBe(true);

    // A revogação aparece na verificação logo em seguida (S27): a status list é atualizada na hora.
    const rev = await app.inject({ method: 'POST', url: `/credenciais/${b.id}/revogacao`, payload: { motivo: 'Teste' } });
    expect(rev.statusCode).toBe(200);
    const revogada = await apresentarAoModelo('biblioteca', b.arquivo);
    expect(revogada.decisao).toBe('recusada');
    expect(revogada.motivos).toContain('Credencial revogada pelo emissor.');

    // A api só emite matrícula ativa: as outras duas saem direto do emissor, com o sujeito da credencial de A.
    const sujeitoA = { ...(a.credencial.credentialSubject as Record<string, unknown>) };
    delete sujeitoA['id'];
    const ofertar = async (idEmissao: string, troca: Record<string, unknown>) => {
      const { ofertaUri } = await emissor.criarOferta('escolar', { ...sujeitoA, idEmissao, ...troca } as unknown as DadosCredencialEscolar);
      return resgatar(ofertaUri);
    };
    const concluida = await ofertar('teste-portal-concluida', { situacaoMatricula: 'CONCLUIDA' });
    const encerrada = await apresentarAoModelo('biblioteca', concluida.arquivo);
    expect(encerrada.decisao).toBe('recusada');
    expect(encerrada.motivos).toContain('Matrícula não está ativa.');

    const vencida = await ofertar('teste-portal-vencida', { validoAte: '2025-12-31T23:59:59Z' });
    const fora = await apresentarAoModelo('biblioteca', vencida.arquivo);
    expect(fora.decisao).toBe('recusada');
    expect(fora.motivos).toContain('Credencial fora da validade.');

    const desconhecido = await app.inject({
      method: 'POST',
      url: '/servicos/apresentacoes',
      payload: { modelo: 'biblioteca', transactionId: '00000000-0000-0000-0000-000000000000' },
    });
    expect([desconhecido.statusCode, desconhecido.json().erro]).toEqual([404, 'Pedido expirado.']);

    await repoMatriculas.zerar();
  }, 180_000);

  // Listas JSON-LD (@list) no histórico faziam o Verify recusar a prova do titular a partir de 3 disciplinas.
  it('aceita a credencial com histórico longo', async () => {
    const cpf = '11122230109'; // Ana Clara Ribeiro: 8 disciplinas em 2026 depois da planilha 05
    const soDoAluno = (arquivo: string) => {
      const [cab, ...resto] = readFileSync(new URL(`../../../../../exemplos/${arquivo}`, import.meta.url), 'utf8').trim().split(/\r?\n/);
      return [cab, ...resto.filter((l) => l.startsWith(cpf + ','))].join('\n');
    };
    await repoMatriculas.zerar();
    for (const [tipo, arquivo] of [
      ['matricula', '01-matriculas.csv'],
      ['frequencia', '02-frequencia.csv'],
      ['notas', '03-notas-parcial.csv'],
      ['notas', '05-notas-atualizacao.csv'],
    ] as const)
      await importarPlanilha(repoMatriculas, { tipo, arquivo, conteudo: soDoAluno(arquivo) });

    const ana = await emitirEResgatar(cpf);
    const historico = (ana.credencial.credentialSubject as { historico: { disciplinas: unknown[] }[] }).historico;
    expect(historico.at(-1)!.disciplinas.length).toBeGreaterThanOrEqual(8);

    const r = await apresentarAoModelo('biblioteca', ana.arquivo);
    expect(r).toMatchObject({ decisao: 'aceita', motivos: [] });
    await repoMatriculas.zerar();
  }, 120_000);

  it('resgata e apresenta pelas rotas da carteira de teste', async () => {
    await repoMatriculas.zerar();
    await importarPlanilha(repoMatriculas, { tipo: 'matricula', arquivo: 'tres.csv', conteudo: CSV });
    const aluno = await app.inject({ method: 'GET', url: `/alunos/${CPFS[0]}` });
    const emitida = await app.inject({
      method: 'POST',
      url: '/credenciais',
      payload: { tipo: 'escolar', matricula: aluno.json().matriculas[0].numero },
    });
    const resgate = await app.inject({ method: 'POST', url: '/carteira-teste/resgates', payload: { oferta: emitida.json().ofertaUri } });
    expect(resgate.statusCode).toBe(201);
    const id = resgate.json().id as string;
    carteiras.push(join(PASTA_CARTEIRA, id + '.json'));
    const lista = await app.inject({ method: 'GET', url: '/carteira-teste/credenciais' });
    expect(lista.json().itens[0]).toMatchObject({ id, cpf: CPFS[0] });

    const pedidoApi = await app.inject({ method: 'POST', url: '/servicos/pedidos', payload: { modelo: 'biblioteca' } });
    const { transactionId, qr: pedido } = pedidoApi.json() as { transactionId: string; qr: string };
    const ap = await app.inject({ method: 'POST', url: '/carteira-teste/apresentacoes', payload: { pedido } });
    expect(ap.json()).toEqual({ enviada: true });
    const r = await app.inject({ method: 'POST', url: '/servicos/apresentacoes', payload: { modelo: 'biblioteca', transactionId } });
    expect(r.json()).toMatchObject({ decisao: 'aceita', motivos: [] });
    await repoMatriculas.zerar();
  }, 120_000);
});
