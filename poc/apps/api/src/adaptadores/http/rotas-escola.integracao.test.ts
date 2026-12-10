import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'kysely';
import { afterAll, describe, expect, it } from 'vitest';
import { apresentar, resgatarOferta } from '../carteira-teste/carteira-teste.js';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import { criarBanco } from '../postgres/conexao.js';
import { ConsultaAlunosPostgres } from '../postgres/consulta-alunos.js';
import { RepositorioCredenciaisPostgres } from '../postgres/repositorio-credenciais.js';
import { RepositorioLotesEmissaoPostgres } from '../postgres/repositorio-lotes-emissao.js';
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

// Primeira linha da planilha de exemplo: AL-MCZ-01, EF6A-M, 2026. O destino é AL-ARA-02 (só Fundamental).
const [cabecalho, linha] = readFileSync(new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url), 'utf8')
  .trim()
  .split(/\r?\n/);
const CSV = [cabecalho, linha].join('\n');
const CPF = linha!.split(',')[0]!;
const DESTINO = 'AL-ARA-02';

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('transferência na escola (ponta a ponta)', () => {
  const bd = criarBanco(urlBd);
  const repoMatriculas = new RepositorioMatriculasPostgres(bd);
  const repoCredenciais = new RepositorioCredenciaisPostgres(bd);
  const emissor = new EmissorSunbird(urls);
  const agora = () => new Date();
  const app = criarServidor({
    sondas: [],
    repositorioMatriculas: repoMatriculas,
    consultaAlunos: new ConsultaAlunosPostgres(bd),
    credenciais: { repo: repoCredenciais, emissor, agora },
    lotes: {
      repo: new RepositorioLotesEmissaoPostgres(bd),
      credenciais: repoCredenciais,
      processador: { despertar: async () => {} },
      agora,
    },
    apresentacoes: { verificador: new VerificadorSunbird({ ...urls, emissor: DID_EMISSOR }), emissorConfiavel: DID_EMISSOR, agora },
  });
  const carteiras: string[] = [];
  afterAll(async () => {
    for (const f of carteiras) rmSync(f, { force: true });
    await app.close();
    await bd.destroy();
  });

  it('confere, confirma, revoga a credencial da origem e recusa a segunda confirmação', async () => {
    await new RepositorioLotesEmissaoPostgres(bd).definirChave('escolar', false); // lote automático ficaria na fila e travaria o zerar
    expect(await repoMatriculas.zerar()).not.toHaveProperty('recusado');
    expect(await importarPlanilha(repoMatriculas, { tipo: 'matricula', arquivo: 'um.csv', conteudo: CSV })).toHaveProperty('lote');

    const antes = new Set(existsSync(PASTA_CARTEIRA) ? readdirSync(PASTA_CARTEIRA) : []);
    const aluno = await app.inject({ method: 'GET', url: `/alunos/${CPF}` });
    const numero = aluno.json().matriculas[0].numero as string;
    const emitida = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'escolar', matricula: numero } });
    expect(emitida.statusCode).toBe(201);
    await resgatarOferta(emitida.json().ofertaUri);
    const novo = readdirSync(PASTA_CARTEIRA).filter((f) => !antes.has(f));
    expect(novo).toHaveLength(1);
    const arquivo = join(PASTA_CARTEIRA, novo[0]!);
    carteiras.push(arquivo);

    // Faz o papel da tela: pede o pedido pela rota, apresenta com a carteira de teste e pede a conferência.
    const pedir = async () => {
      const p = await app.inject({ method: 'POST', url: '/escola/transferencias/pedido', payload: { escola: DESTINO } });
      expect(p.statusCode).toBe(201);
      return p.json() as { transactionId: string; qr: string };
    };
    const conferir = (transactionId: string) =>
      app.inject({ method: 'POST', url: '/escola/transferencias/conferencia', payload: { escola: DESTINO, transactionId } });
    const { transactionId, qr } = await pedir();
    const pendente = await conferir(transactionId);
    expect([pendente.statusCode, pendente.json()]).toEqual([202, { estado: 'pendente' }]);
    await apresentar(qr, { arquivo });

    // Conferência e confirmação leem o mesmo transactionId: prova que o resultado pode ser relido.
    const conf = await conferir(transactionId);
    expect(conf.statusCode).toBe(200);
    expect(conf.json()).toMatchObject({
      decisao: 'aceita',
      motivos: [],
      origem: { numero, escola: 'AL-MCZ-01', turma: 'EF6A-M', anoLetivo: 2026 },
      sugerida: 'EF6A-M',
    });

    const corpo = { escola: DESTINO, transactionId, turma: 'EF6A-M' };
    const res = await app.inject({ method: 'POST', url: '/escola/transferencias', payload: corpo });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      matricula: { escola: DESTINO, turma: 'EF6A-M', anoLetivo: 2026, situacao: 'ativa' },
      origem: { numero, situacao: 'transferida' },
      revogacao: 'revogada',
    });

    const { rows } = await sql<{ numero: string; escola: string; situacao: string }>`
      select numero, escola, situacao from matricula order by numero`.execute(bd);
    expect(rows.map((m) => [m.escola, m.situacao])).toEqual([
      ['AL-MCZ-01', 'transferida'],
      [DESTINO, 'ativa'],
    ]);
    const emissoes = await repoCredenciais.listarPorCpf(CPF);
    expect(emissoes.map((e) => [e.numeroMatricula, e.situacao, e.motivoRevogacao])).toEqual([
      [numero, 'revogada', 'Transferência para Escola Municipal Rio Coruripe'],
    ]);

    // A revogação do Sunbird vale na hora (S27): um novo pedido com a mesma credencial é recusado.
    const outro = await pedir();
    await apresentar(outro.qr, { arquivo }).catch(() => undefined); // recusa do oid4vc (403) é um resultado, não erro do teste
    const recusada = await conferir(outro.transactionId);
    expect(recusada.statusCode).toBe(200);
    expect(recusada.json()).toMatchObject({ decisao: 'recusada', motivos: ['Credencial revogada pelo emissor.'] });

    const repetida = await app.inject({ method: 'POST', url: '/escola/transferencias', payload: corpo });
    expect([repetida.statusCode, repetida.json().erro]).toEqual([409, expect.stringContaining('A matrícula de origem não está ativa.')]);

    const desconhecida = await conferir('00000000-0000-0000-0000-000000000000');
    expect([desconhecida.statusCode, desconhecida.json().erro]).toEqual([404, 'Pedido expirado.']);

    await repoMatriculas.zerar();
  }, 180_000);
});

// Isabela (11122230966): 9º ano A da manhã em 2025, concluinte na planilha 04; as notas decimais vêm da planilha 03.
const CPF_CONCLUINTE = '11122230966';
const lerExemplo = (nome: string, cpf: string) => {
  const [cab, ...linhas] = readFileSync(new URL(`../../../../../exemplos/${nome}`, import.meta.url), 'utf8').trim().split(/\r?\n/);
  return [cab, ...linhas.filter((l) => l.startsWith(cpf))].join('\n');
};

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('matrícula com certificado (ponta a ponta)', () => {
  const bd = criarBanco(urlBd);
  const repoMatriculas = new RepositorioMatriculasPostgres(bd);
  const repoCredenciais = new RepositorioCredenciaisPostgres(bd);
  const agora = () => new Date();
  const app = criarServidor({
    sondas: [],
    repositorioMatriculas: repoMatriculas,
    consultaAlunos: new ConsultaAlunosPostgres(bd),
    credenciais: { repo: repoCredenciais, emissor: new EmissorSunbird(urls), agora },
    lotes: {
      repo: new RepositorioLotesEmissaoPostgres(bd),
      credenciais: repoCredenciais,
      processador: { despertar: async () => {} },
      agora,
    },
    apresentacoes: { verificador: new VerificadorSunbird({ ...urls, emissor: DID_EMISSOR }), emissorConfiavel: DID_EMISSOR, agora },
  });
  const carteiras: string[] = [];
  afterAll(async () => {
    for (const f of carteiras) rmSync(f, { force: true });
    await app.close();
    await bd.destroy();
  });

  const resgatar = async (ofertaUri: string) => {
    const antes = new Set(existsSync(PASTA_CARTEIRA) ? readdirSync(PASTA_CARTEIRA) : []);
    const credencial = await resgatarOferta(ofertaUri);
    const novo = readdirSync(PASTA_CARTEIRA).filter((f) => !antes.has(f));
    expect(novo).toHaveLength(1);
    const arquivo = join(PASTA_CARTEIRA, novo[0]!);
    carteiras.push(arquivo);
    return { credencial, arquivo };
  };
  const verificarNoSunbird = async (credencial: unknown) => {
    const r = await fetch(`${urls.credential}/credentials/verify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ verifiableCredential: credencial }),
    });
    return (await r.json()) as { checks?: Record<string, string>[] };
  };

  it('emite e resgata o certificado, revoga a Credencial Escolar e matricula na série seguinte', async () => {
    await repoMatriculas.zerar();
    await importarPlanilha(repoMatriculas, { tipo: 'matricula', arquivo: 'm.csv', conteudo: lerExemplo('01-matriculas.csv', CPF_CONCLUINTE) });
    await importarPlanilha(repoMatriculas, { tipo: 'notas', arquivo: 'n.csv', conteudo: lerExemplo('03-notas-parcial.csv', CPF_CONCLUINTE) });
    const aluno = await app.inject({ method: 'GET', url: `/alunos/${CPF_CONCLUINTE}` });
    const numero = aluno.json().matriculas[0].numero as string;

    const escolar = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'escolar', matricula: numero } });
    expect(escolar.statusCode).toBe(201);
    const { credencial: credEscolar, arquivo: arquivoEscolar } = await resgatar(escolar.json().ofertaUri);
    // Notas decimais (7.9, 8.1...) no histórico verificam OK: diz se a atividade 13.1 é necessária.
    expect((await verificarNoSunbird(credEscolar)).checks?.[0]).toMatchObject({ proof: 'OK', revoked: 'OK' });

    // Ainda ativa: o certificado é recusado; depois da planilha de concluintes, é emitido.
    const cedo = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'certificado', matricula: numero } });
    expect([cedo.statusCode, cedo.json().erro]).toEqual([409, 'Só matrícula concluída recebe o Certificado de Conclusão.']);
    expect(await importarPlanilha(repoMatriculas, { tipo: 'concluintes', arquivo: 'c.csv', conteudo: lerExemplo('04-concluintes-2025.csv', CPF_CONCLUINTE) })).toHaveProperty('lote');

    const emitido = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'certificado', matricula: numero } });
    expect([emitido.statusCode, emitido.json().erro]).toEqual([201, undefined]);
    expect(emitido.json()).toMatchObject({ tipo: 'certificado', situacao: 'ofertada', revogacao: 'revogada' });
    const repetido = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'certificado', matricula: numero } });
    expect([repetido.statusCode, repetido.json().erro]).toEqual([409, 'A matrícula já tem um Certificado de Conclusão vigente.']);

    const { credencial: certificado, arquivo } = await resgatar(emitido.json().ofertaUri);
    expect(certificado.type).toContain('CertificadoConclusao');
    expect(certificado.credentialSubject).toMatchObject({ numeroMatricula: numero, dataConclusao: '2025-12-12', serie: '9º ano' });
    expect(certificado.credentialSubject).not.toHaveProperty('validoAte');
    expect((await verificarNoSunbird(certificado)).checks?.[0]).toMatchObject({ proof: 'OK', revoked: 'OK' });

    const lista = await app.inject({ method: 'GET', url: `/alunos/${CPF_CONCLUINTE}/credenciais` });
    const itens = lista.json().itens as { tipo: string; situacao: string; motivoRevogacao: string | null }[];
    expect(itens.map((e) => [e.tipo, e.situacao, e.motivoRevogacao]).sort()).toEqual([
      ['certificado', 'recebida', null],
      ['escolar', 'revogada', 'Certificado de Conclusão emitido'],
    ]);
    // A revogação do Sunbird vale na hora (S27).
    expect((await verificarNoSunbird(credEscolar)).checks?.[0]).toMatchObject({ revoked: 'NOK' });

    const DESTINO_CERT = 'AL-MCZ-03';
    const pedir = async () => {
      const p = await app.inject({ method: 'POST', url: '/escola/certificados/pedido', payload: { escola: DESTINO_CERT } });
      expect(p.statusCode).toBe(201);
      return p.json() as { transactionId: string; qr: string };
    };
    const conferir = (transactionId: string) =>
      app.inject({ method: 'POST', url: '/escola/certificados/conferencia', payload: { escola: DESTINO_CERT, transactionId } });

    // A Credencial Escolar (revogada) não atende ao pedido do certificado: a carteira de teste nem a apresenta.
    const recusadoPeloTipo = await pedir();
    await expect(apresentar(recusadoPeloTipo.qr, { arquivo: arquivoEscolar })).rejects.toThrow('não atende ao pedido');

    const { transactionId, qr } = await pedir();
    expect((await conferir(transactionId)).statusCode).toBe(202);
    await apresentar(qr, { arquivo });
    const conf = await conferir(transactionId);
    expect(conf.statusCode).toBe(200);
    expect(conf.json()).toMatchObject({
      decisao: 'aceita',
      motivos: [],
      origem: { numero, escola: 'AL-MCZ-01', turma: 'EF9A-M', anoLetivo: 2025, serie: '9º ano' },
      anoLetivo: 2026,
      sugerida: 'EM1A-M',
    });

    const corpo = { escola: DESTINO_CERT, transactionId, turma: 'EM1A-M' };
    const res = await app.inject({ method: 'POST', url: '/escola/certificados', payload: corpo });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ escola: DESTINO_CERT, turma: 'EM1A-M', anoLetivo: 2026, situacao: 'ativa' });

    const { rows } = await sql<{ escola: string; ano_letivo: number; situacao: string }>`
      select escola, ano_letivo, situacao from matricula order by ano_letivo`.execute(bd);
    expect(rows.map((m) => [m.escola, m.ano_letivo, m.situacao])).toEqual([
      ['AL-MCZ-01', 2025, 'concluida'],
      [DESTINO_CERT, 2026, 'ativa'],
    ]);
    const depois = await app.inject({ method: 'GET', url: `/alunos/${CPF_CONCLUINTE}/credenciais` });
    expect((depois.json().itens as { tipo: string; situacao: string }[]).find((e) => e.tipo === 'certificado')?.situacao).toBe('recebida');

    const repetida = await app.inject({ method: 'POST', url: '/escola/certificados', payload: corpo });
    expect([repetida.statusCode, repetida.json().erro]).toEqual([409, expect.stringContaining('O aluno já tem matrícula ativa em 2026.')]);
    const { rows: total } = await sql<{ n: number }>`select count(*)::int as n from matricula`.execute(bd);
    expect(total[0]!.n).toBe(2);

    await repoMatriculas.zerar();
  }, 180_000);
});
