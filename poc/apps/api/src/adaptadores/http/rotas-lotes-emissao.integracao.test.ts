import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { resgatarOferta } from '../carteira-teste/carteira-teste.js';
import { emitirCredencial } from '../../aplicacao/emitir-credencial.js';
import { ProcessadorLotes } from '../../aplicacao/lotes-emissao.js';
import { reemitirDaMatricula } from '../../aplicacao/reemitir-credencial.js';
import { varrerRecebimentos } from '../../aplicacao/varrer-recebimentos.js';
import type { EmissorCredenciais } from '../../portas/emissor-credenciais.js';
import { criarBanco } from '../postgres/conexao.js';
import { ConsultaAlunosPostgres } from '../postgres/consulta-alunos.js';
import { RepositorioCredenciaisPostgres } from '../postgres/repositorio-credenciais.js';
import { RepositorioLotesEmissaoPostgres } from '../postgres/repositorio-lotes-emissao.js';
import { RepositorioMatriculasPostgres } from '../postgres/repositorio-matriculas.js';
import { EmissorSunbird } from '../sunbird/emissor-sunbird.js';
import { criarServidor } from './servidor.js';

const urlBd = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';
const urls = {
  schema: process.env.SCHEMA_URL ?? 'http://localhost:3533',
  credential: process.env.CREDENTIAL_URL ?? 'http://localhost:3100',
  oid4vc: process.env.OID4VC_URL ?? 'http://localhost:3500',
};
const fechadas = { schema: 'http://127.0.0.1:9', credential: 'http://127.0.0.1:9', oid4vc: 'http://127.0.0.1:9' };

// Três alunos da planilha de exemplo (cabeçalho + 3 linhas).
const CSV = readFileSync(new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url), 'utf8')
  .trim().split(/\r?\n/).slice(0, 4).join('\n');
const PLANILHA = { tipo: 'matricula', arquivo: 'tres.csv', conteudo: CSV };

/** `revoked` da verificação do credentials-service; a revogação aparece na hora (S27). */
const revogada = async (vc: unknown) => {
  const r = await fetch(`${urls.credential}/credentials/verify`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ verifiableCredential: vc }),
  });
  const { checks } = (await r.json()) as { checks?: { revoked?: string }[] };
  return checks?.[0]?.revoked;
};

const LINHAS = CSV.split('\n').slice(1).map((l) => l.split(','));
const notas = (valor: number, linhas = LINHAS) =>
  ['cpf,escola,turma,ano_letivo,disciplina,nota', ...linhas.map((l) => `${l[0]},${l[3]},${l[4]},${l[5]},Matemática,${valor}`)].join('\n');

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('lotes de emissão (ponta a ponta)', () => {
  const bd = criarBanco(urlBd);
  const repoMatriculas = new RepositorioMatriculasPostgres(bd);
  const consultaAlunos = new ConsultaAlunosPostgres(bd);
  const repoCredenciais = new RepositorioCredenciaisPostgres(bd);
  const repoLotes = new RepositorioLotesEmissaoPostgres(bd);
  const agora = () => new Date();
  const real = new EmissorSunbird(urls);

  // Um servidor e um processador por emissor; todos no mesmo banco.
  const montar = (emissor: EmissorCredenciais) => {
    const processador = new ProcessadorLotes(
      repoLotes,
      (tipo, numero, origem) => {
        const deps = { repo: repoCredenciais, consulta: consultaAlunos, emissor, agora };
        return origem === 'reemissao' ? reemitirDaMatricula(deps)(numero) : emitirCredencial(deps)(tipo, numero);
      },
      agora,
    );
    const app = criarServidor({
      sondas: [], repositorioMatriculas: repoMatriculas, consultaAlunos,
      credenciais: { repo: repoCredenciais, emissor, agora },
      lotes: { repo: repoLotes, credenciais: repoCredenciais, processador, agora },
    });
    return { app, processador };
  };
  const { app, processador } = montar(real);
  const { app: appFalha, processador: processadorFalha } = montar(new EmissorSunbird(fechadas));
  afterAll(async () => {
    await app.close();
    await appFalha.close();
    await bd.destroy();
  });

  const importar = async () => {
    const r = await app.inject({ method: 'POST', url: '/planilhas', payload: PLANILHA });
    expect(r.statusCode).toBe(201);
  };
  const zerar = async () => expect((await app.inject({ method: 'POST', url: '/dados/zerar' })).statusCode).toBe(200);
  const ultimoLote = async () => (await app.inject({ method: 'GET', url: '/lotes-emissao' })).json().itens[0];

  it('lote manual, automático, falha com reprocessamento e varredura do recebimento', async () => {
    await repoMatriculas.zerar();
    await repoLotes.definirChave('escolar', false);

    // 1. importa e confere as elegíveis
    await importar();
    const elegiveis = await app.inject({ method: 'GET', url: '/emissoes/elegiveis?tipo=escolar' });
    expect(elegiveis.json()).toEqual({ tipo: 'escolar', total: 3 });

    // 2. lote manual até concluir
    const inicio = Date.now();
    const criado = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } });
    expect(criado.statusCode).toBe(202);
    await processador.despertar();
    const tempoMs = Date.now() - inicio;
    console.log(`Lote de 3 emissões concluído em ${tempoMs} ms`);
    expect(await ultimoLote()).toMatchObject({ situacao: 'concluido', origem: 'manual', total: 3, emitidas: 3, falhas: 0 });
    expect((await app.inject({ method: 'GET', url: '/emissoes/elegiveis?tipo=escolar' })).json().total).toBe(0);
    expect((await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } })).statusCode).toBe(409);

    // 3. chave ligada: zerar, reimportar e o lote automático conclui
    expect((await app.inject({ method: 'PUT', url: '/chaves-emissao/escolar', payload: { ligada: true } })).statusCode).toBe(200);
    await zerar();
    expect((await app.inject({ method: 'GET', url: '/chaves-emissao' })).json().itens).toEqual([{ tipo: 'escolar', ligada: true }]);
    await importar();
    await processador.despertar();
    expect(await ultimoLote()).toMatchObject({ situacao: 'concluido', origem: 'automatica', total: 3, emitidas: 3 });

    // 4. emissor fora do ar: 3 falhas; com o emissor real, o reprocessamento emite as 3
    await app.inject({ method: 'PUT', url: '/chaves-emissao/escolar', payload: { ligada: false } });
    await zerar();
    await importar();
    const falho = (await appFalha.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } })).json();
    await processadorFalha.despertar();
    const detalhe = (await app.inject({ method: 'GET', url: `/lotes-emissao/${falho.id}` })).json();
    expect(detalhe).toMatchObject({ situacao: 'concluido', falhas: 3, emitidas: 0 });
    expect(detalhe.itens).toHaveLength(3);
    expect(detalhe.itens[0]).toMatchObject({ situacao: 'falha', mensagem: 'Emissor indisponível.' });
    const re = await app.inject({ method: 'POST', url: `/lotes-emissao/${falho.id}/reprocessamento` });
    expect(re.statusCode).toBe(202);
    await processador.despertar();
    expect((await app.inject({ method: 'GET', url: `/lotes-emissao/${falho.id}` })).json()).toMatchObject({
      situacao: 'concluido', falhas: 0, emitidas: 3, itens: [],
    });

    // 5. a varredura marca como recebida a oferta resgatada
    const oferta = (await repoCredenciais.listarOfertadas())[0]!;
    const id = oferta.id;
    await resgatarOferta(oferta.ofertaUri);
    expect((await repoCredenciais.obter(id))!.situacao).toBe('ofertada');
    await varrerRecebimentos({ repo: repoCredenciais, emissor: real, agora });
    expect((await repoCredenciais.obter(id))!.situacao).toBe('recebida');
    expect(await repoCredenciais.listarOfertadas()).toHaveLength(2);

    await repoMatriculas.zerar();
  }, 120_000);

  it('reemissão: notas novas marcam desatualizadas; reemitir revoga a recebida; o lote atualiza a outra', async () => {
    await repoMatriculas.zerar();
    await repoLotes.definirChave('escolar', false);
    await importar();
    const enviar = async (conteudo: string) =>
      expect((await app.inject({ method: 'POST', url: '/planilhas', payload: { tipo: 'notas', arquivo: 'n.csv', conteudo } })).statusCode).toBe(201);
    const desatualizadas = async () => (await app.inject({ method: 'GET', url: '/emissoes/desatualizadas?tipo=escolar' })).json().total;
    await enviar(notas(7));

    await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar' } });
    await processador.despertar();
    expect(await ultimoLote()).toMatchObject({ situacao: 'concluido', emitidas: 3 });
    expect(await desatualizadas()).toBe(0);

    // resgata uma com a carteira de teste
    const oferta = (await repoCredenciais.listarOfertadas())[0]!;
    const credencial = await resgatarOferta(oferta.ofertaUri);
    await varrerRecebimentos({ repo: repoCredenciais, emissor: real, agora });
    expect((await repoCredenciais.obter(oferta.id))!.situacao).toBe('recebida');
    expect(await revogada(credencial)).toBe('OK');

    // notas novas para a recebida e para uma ofertada
    const outra = (await repoCredenciais.listarOfertadas())[0]!;
    const cpfs = [oferta.cpf, outra.cpf];
    await enviar(notas(9, LINHAS.filter((l) => cpfs.includes(l[0]!))));
    expect(await desatualizadas()).toBe(2);

    // reemissão individual da recebida
    const reemitida = await app.inject({ method: 'POST', url: `/credenciais/${oferta.id}/reemissao` });
    expect(reemitida.statusCode).toBe(201);
    expect(reemitida.json()).toMatchObject({ situacao: 'ofertada', desatualizada: false });
    expect(await repoCredenciais.obter(oferta.id)).toMatchObject({ situacao: 'revogada', motivoRevogacao: 'Reemitida com dados atualizados.' });
    expect(await revogada(credencial)).toBe('NOK');
    expect(await desatualizadas()).toBe(1);

    // lote de reemissão para a outra
    const lote = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar', reemissao: true } });
    expect(lote.statusCode).toBe(202);
    await processador.despertar();
    expect(await ultimoLote()).toMatchObject({ situacao: 'concluido', origem: 'reemissao', total: 1, emitidas: 1, falhas: 0 });
    expect(await repoCredenciais.obter(outra.id)).toMatchObject({ situacao: 'substituida' });
    expect(await desatualizadas()).toBe(0);
    const vazio = await app.inject({ method: 'POST', url: '/lotes-emissao', payload: { tipo: 'escolar', reemissao: true } });
    expect([vazio.statusCode, vazio.json().erro]).toEqual([409, 'Nenhuma credencial desatualizada.']);

    await repoMatriculas.zerar();
  }, 180_000);
});
