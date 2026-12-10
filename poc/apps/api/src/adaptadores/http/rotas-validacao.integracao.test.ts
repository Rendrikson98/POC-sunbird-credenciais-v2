import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { resgatarOferta } from '../carteira-teste/carteira-teste.js';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import { criarBanco } from '../postgres/conexao.js';
import { ConsultaAlunosPostgres } from '../postgres/consulta-alunos.js';
import { RepositorioCredenciaisPostgres } from '../postgres/repositorio-credenciais.js';
import { RepositorioLotesEmissaoPostgres } from '../postgres/repositorio-lotes-emissao.js';
import { RepositorioMatriculasPostgres } from '../postgres/repositorio-matriculas.js';
import { EmissorSunbird } from '../sunbird/emissor-sunbird.js';
import { GeradorPdfSunbird } from '../sunbird/gerador-pdf-sunbird.js';
import { DID_EMISSOR } from '../sunbird/sonda-identity.js';
import { VerificadorCredenciaisSunbird } from '../sunbird/verificador-credenciais-sunbird.js';
import { criarServidor } from './servidor.js';

const urlBd = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';
const urls = {
  schema: process.env.SCHEMA_URL ?? 'http://localhost:3533',
  credential: process.env.CREDENTIAL_URL ?? 'http://localhost:3100',
  oid4vc: process.env.OID4VC_URL ?? 'http://localhost:3500',
};
const PASTA_CARTEIRA = fileURLToPath(new URL('../../../../../.carteira-teste/', import.meta.url));
const CPF = '11122230966';
const URL_VALIDACAO = 'http://localhost:5174/validar';

const lerExemplo = (nome: string) => {
  const [cab, ...linhas] = readFileSync(new URL(`../../../../../exemplos/${nome}`, import.meta.url), 'utf8').trim().split(/\r?\n/);
  return [cab, linhas.find((l) => l.startsWith(CPF))].join('\n');
};

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')('PDF e validação pública (ponta a ponta)', () => {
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
    certificados: {
      gerador: new GeradorPdfSunbird({ ...urls, urlValidacao: URL_VALIDACAO }, () => emissor.garantirEsquema('certificado')),
      verificador: new VerificadorCredenciaisSunbird(urls),
      emissorConfiavel: DID_EMISSOR,
    },
  });
  const carteiras: string[] = [];
  afterAll(async () => {
    for (const f of carteiras) rmSync(f, { force: true });
    await app.close();
    await bd.destroy();
  });

  const validarArquivo = (credencial: unknown) => app.inject({ method: 'POST', url: '/validacao/arquivo', payload: { credencial } as object });
  it('gera o PDF, valida por id e pelo arquivo e vê a revogação nos dois caminhos', async () => {
    await repoMatriculas.zerar();
    await importarPlanilha(repoMatriculas, { tipo: 'matricula', arquivo: 'm.csv', conteudo: lerExemplo('01-matriculas.csv') });
    expect(await importarPlanilha(repoMatriculas, { tipo: 'concluintes', arquivo: 'c.csv', conteudo: lerExemplo('04-concluintes-2025.csv') })).toHaveProperty('lote');
    const numero = (await app.inject({ method: 'GET', url: `/alunos/${CPF}` })).json().matriculas[0].numero as string;

    const emitido = await app.inject({ method: 'POST', url: '/credenciais', payload: { tipo: 'certificado', matricula: numero } });
    expect(emitido.statusCode).toBe(201);
    const id = emitido.json().id as string;

    // Antes do resgate não há credencial no Sunbird: sem PDF e nada a validar.
    const antesPdf = await app.inject({ method: 'GET', url: `/credenciais/${id}/pdf` });
    expect([antesPdf.statusCode, antesPdf.json().erro]).toEqual([409, 'Certificado ainda não resgatado pela carteira.']);
    expect((await app.inject({ method: 'GET', url: `/validacao/${id}` })).json()).toEqual({ situacao: 'nao_encontrado' });

    const antes = new Set(existsSync(PASTA_CARTEIRA) ? readdirSync(PASTA_CARTEIRA) : []);
    const credencial = await resgatarOferta(emitido.json().ofertaUri);
    carteiras.push(...readdirSync(PASTA_CARTEIRA).filter((f) => !antes.has(f)).map((f) => join(PASTA_CARTEIRA, f)));

    const pdf = await app.inject({ method: 'GET', url: `/credenciais/${id}/pdf?download=1` });
    expect(pdf.statusCode).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.headers['content-disposition']).toBe(`attachment; filename="certificado-${numero}.pdf"`);
    expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.rawPayload.length).toBeGreaterThan(5_000);

    const credentialId = credencial['id'] as string;
    const porId = await app.inject({ method: 'GET', url: `/validacao/${id}` });
    expect(porId.json()).toMatchObject({ situacao: 'valido', tipo: 'CertificadoConclusao', emissor: DID_EMISSOR, dados: { serie: '9º ano', dataConclusao: '2025-12-12' } });
    expect(porId.json().dados.cpf).toBe('***.222.309-**');
    const peloQr = await app.inject({ method: 'GET', url: `/validacao/${encodeURIComponent(credentialId)}` });
    expect(peloQr.json()).toEqual(porId.json());

    const arquivo = await validarArquivo(credencial);
    expect(arquivo.json()).toMatchObject({ situacao: 'valido', dados: { cpf: '***.222.309-**', dataConclusao: '2025-12-12' } });

    const adulterada = structuredClone(credencial) as { credentialSubject: Record<string, unknown> };
    adulterada.credentialSubject['dataConclusao'] = '2020-01-01';
    const r = await validarArquivo(adulterada);
    expect(r.json()).toEqual({ situacao: 'nao_reconhecido' });

    const revogacao = await app.inject({ method: 'POST', url: `/credenciais/${id}/revogacao`, payload: { motivo: 'teste de validação' } });
    expect(revogacao.statusCode).toBe(200);
    const revogadoPorId = await app.inject({ method: 'GET', url: `/validacao/${id}` });
    expect(revogadoPorId.json()).toMatchObject({ situacao: 'revogado' });
    expect(revogadoPorId.body).not.toContain('teste de validação');
    expect((await app.inject({ method: 'GET', url: `/credenciais/${id}/pdf` })).statusCode).toBe(409);
    expect((await app.inject({ method: 'GET', url: `/validacao/${encodeURIComponent(credentialId)}` })).json().situacao).toBe('revogado');

    // A revogação do Sunbird aparece na hora (S27).
    const revogadoArquivo = await validarArquivo(credencial);
    expect(revogadoArquivo.json().situacao).toBe('revogado');
  }, 60_000);
});
