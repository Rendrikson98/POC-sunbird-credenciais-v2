import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import type { MatriculaParaEmissao } from '../../portas/repositorio-credenciais.js';
import { criarBanco } from './conexao.js';
import { RepositorioCredenciaisPostgres } from './repositorio-credenciais.js';
import { RepositorioMatriculasPostgres } from './repositorio-matriculas.js';

const url = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')(
  'RepositorioCredenciaisPostgres (integração)',
  () => {
    const bd = criarBanco(url);
    const matriculas = new RepositorioMatriculasPostgres(bd);
    const repo = new RepositorioCredenciaisPostgres(bd);
    let mat: MatriculaParaEmissao;
    let outra: MatriculaParaEmissao;

    const nova = (m: MatriculaParaEmissao, expiraEm: Date) => ({
      id: randomUUID(),
      tipo: 'escolar' as const,
      matriculaId: m.id,
      ofertaUri: 'openid-credential-offer://?credential_offer_uri=https%3A%2F%2Fx',
      expiraEm,
      dados: { idEmissao: 'x', historico: [{ anoLetivo: 2025 }] },
    });
    const em = (ms: number) => new Date(Date.now() + ms);

    beforeAll(async () => {
      await matriculas.zerar();
      const r = await importarPlanilha(matriculas, {
        tipo: 'matricula',
        arquivo: '01-matriculas.csv',
        conteudo: readFileSync(
          new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url),
          'utf8',
        ),
      });
      if (!('lote' in r)) throw new Error(r.recusada);
      const { rows } = await sql<{ numero: string }>`
        select numero from matricula order by numero limit 2`.execute(bd);
      mat = (await repo.matriculaPorNumero(rows[0]!.numero))!;
      outra = (await repo.matriculaPorNumero(rows[1]!.numero))!;
    });
    afterAll(async () => {
      await matriculas.zerar();
      await bd.destroy();
    });

    it('matriculaPorNumero devolve a matrícula ou null', async () => {
      expect(mat).toMatchObject({
        cpf: expect.stringMatching(/^\d{11}$/),
        anoLetivo: expect.any(Number),
      });
      expect(await repo.matriculaPorNumero('9999-999999')).toBeNull();
    });

    it('registra e obtém com número, CPF e dados jsonb', async () => {
      const n = nova(mat, em(3_600_000));
      const e = await repo.registrar(n);
      expect(e).toMatchObject({
        id: n.id,
        tipo: 'escolar',
        matriculaId: mat.id,
        numeroMatricula: mat.numero,
        cpf: mat.cpf,
        situacao: 'ofertada',
        ofertaUri: n.ofertaUri,
        recebidaEm: null,
        revogadaEm: null,
        motivoRevogacao: null,
        credentialId: null,
        statusListUrl: null,
        statusListIndex: null,
        statusPurpose: null,
        dados: n.dados,
      });
      expect(e.expiraEm.getTime()).toBe(n.expiraEm.getTime());
      expect(await repo.obter(n.id)).toEqual(e);
      expect(await repo.obter(randomUUID())).toBeNull();
    });

    it('listarPorCpf: mais recente primeiro e só o CPF pedido', async () => {
      const a = await repo.registrar(nova(mat, em(3_600_000)));
      const b = await repo.registrar(nova(mat, em(3_600_000)));
      await repo.registrar(nova(outra, em(3_600_000)));
      const ids = (await repo.listarPorCpf(mat.cpf)).map((e) => e.id);
      expect(ids.indexOf(b.id)).toBeLessThan(ids.indexOf(a.id));
      expect(ids).not.toHaveLength(0);
      expect((await repo.listarPorCpf(mat.cpf)).every((e) => e.cpf === mat.cpf)).toBe(true);
      expect(await repo.listarPorCpf('00000000000')).toEqual([]);
    });

    it('vigente: ignora expirada e oferta vencida; aceita oferta no prazo e recebida', async () => {
      const [m] = [
        (
          await sql<{ numero: string }>`
        select numero from matricula order by numero offset 5 limit 1`.execute(bd)
        ).rows[0]!,
      ];
      const sozinha = (await repo.matriculaPorNumero(m.numero))!;
      const agora = new Date();
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', agora)).toBe(false);

      const vencida = await repo.registrar(nova(sozinha, em(-1000)));
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', agora)).toBe(false);

      const marcada = await repo.registrar(nova(sozinha, em(-1000)));
      await repo.marcarExpirada(marcada.id);
      expect((await repo.obter(marcada.id))!.situacao).toBe('expirada');
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', agora)).toBe(false);

      const no_prazo = await repo.registrar(nova(sozinha, em(3_600_000)));
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', agora)).toBe(true);
      // no limite exato (expira_em >= agora) ainda vale
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', no_prazo.expiraEm)).toBe(true);
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', em(7_200_000))).toBe(false);

      await repo.marcarExpirada(no_prazo.id);
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', agora)).toBe(false);

      const recebida = await repo.registrar(nova(sozinha, em(-1000)));
      await repo.marcarRecebida(recebida.id, {
        credentialId: 'urn:uuid:abc',
        recebidaEm: new Date('2026-03-01T12:00:00Z'),
        statusListUrl: 'https://emissor.sunbird.test/credentials/status-list/1',
        statusListIndex: 7,
        statusPurpose: 'revocation',
      });
      expect(await repo.vigenteDaMatricula(sozinha.id, 'escolar', em(86_400_000))).toBe(true);
      expect(vencida.situacao).toBe('ofertada');
    });

    it('marcarRecebida guarda o que o emissor devolveu, inclusive nulos', async () => {
      const e = await repo.registrar(nova(mat, em(3_600_000)));
      await repo.marcarRecebida(e.id, {
        credentialId: 'urn:uuid:def',
        recebidaEm: new Date('2026-03-01T12:00:00Z'),
        statusListUrl: null,
        statusListIndex: null,
        statusPurpose: null,
      });
      expect(await repo.obter(e.id)).toMatchObject({
        situacao: 'recebida',
        credentialId: 'urn:uuid:def',
        recebidaEm: new Date('2026-03-01T12:00:00Z'),
        statusListUrl: null,
        statusListIndex: null,
      });
      expect((await repo.obterPorCredentialId('urn:uuid:def'))?.id).toBe(e.id);
      expect(await repo.obterPorCredentialId('urn:uuid:nao-existe')).toBeNull();
    });

    it('marcarRevogada só altera recebida e a lista traz data e motivo', async () => {
      const e = await repo.registrar(nova(mat, em(3_600_000)));
      const r = { revogadaEm: new Date('2026-03-02T09:00:00Z'), motivo: 'Transferência' };
      expect(await repo.marcarRevogada(e.id, r)).toBe(false); // ofertada
      await repo.marcarRecebida(e.id, {
        credentialId: 'urn:uuid:rev', recebidaEm: new Date('2026-03-01T12:00:00Z'),
        statusListUrl: null, statusListIndex: null, statusPurpose: null,
      });
      expect(await repo.marcarRevogada(e.id, r)).toBe(true);
      expect(await repo.marcarRevogada(e.id, { ...r, motivo: 'outro' })).toBe(false); // já revogada
      expect(await repo.obter(e.id)).toMatchObject({
        situacao: 'revogada', revogadaEm: r.revogadaEm, motivoRevogacao: 'Transferência',
      });
      const exp = await repo.registrar(nova(mat, em(-1000)));
      await repo.marcarExpirada(exp.id);
      expect(await repo.marcarRevogada(exp.id, r)).toBe(false);
      expect((await repo.listarPorCpf(mat.cpf)).find((x) => x.id === e.id)).toMatchObject({
        revogadaEm: r.revogadaEm, motivoRevogacao: 'Transferência',
      });
    });

    it('desatualizada: listarVigentes, marcarDesatualizadas, vigenteDesatualizadaDaMatricula e matriculasDesatualizadas', async () => {
      const m = (await repo.matriculaPorNumero(
        (await sql<{ numero: string }>`select numero from matricula where situacao = 'ativa' order by numero offset 8 limit 1`.execute(bd)).rows[0]!.numero,
      ))!;
      const agora = new Date();
      expect(await repo.vigenteDesatualizadaDaMatricula(m.id, 'escolar', agora)).toBeNull();
      const venc = await repo.registrar(nova(m, em(-1000)));
      const oferta = await repo.registrar(nova(m, em(3_600_000)));
      const vigentes = async () => (await repo.listarVigentes('escolar', agora)).map((e) => e.id);
      expect(await vigentes()).toContain(oferta.id);
      expect(await vigentes()).not.toContain(venc.id);
      expect(oferta.desatualizada).toBe(false);

      await repo.marcarDesatualizadas([]); // sem ids não faz nada
      await repo.marcarDesatualizadas([oferta.id, venc.id]);
      expect(await vigentes()).not.toContain(oferta.id); // já marcada
      expect((await repo.obter(oferta.id))!.desatualizada).toBe(true);
      expect((await repo.vigenteDesatualizadaDaMatricula(m.id, 'escolar', agora))!.id).toBe(oferta.id);
      expect((await repo.matriculasDesatualizadas('escolar', agora)).map((x) => x.numero)).toContain(m.numero);

      // com matrícula não ativa ou sem vigente, sai da lista
      await sql`update matricula set situacao = 'cancelada' where id = ${m.id}`.execute(bd);
      expect((await repo.matriculasDesatualizadas('escolar', agora)).map((x) => x.numero)).not.toContain(m.numero);
      await sql`update matricula set situacao = 'ativa' where id = ${m.id}`.execute(bd);
      await repo.marcarExpirada(oferta.id);
      expect(await repo.vigenteDesatualizadaDaMatricula(m.id, 'escolar', agora)).toBeNull();
      expect((await repo.matriculasDesatualizadas('escolar', agora)).map((x) => x.numero)).not.toContain(m.numero);
    });

    it('substituida: só de ofertada; entra em listarOfertadas no prazo; resgate e revogação a aceitam', async () => {
      const rec = {
        credentialId: 'urn:uuid:sub', recebidaEm: new Date('2026-03-01T12:00:00Z'),
        statusListUrl: null, statusListIndex: null, statusPurpose: null,
      };
      const no_prazo = await repo.registrar(nova(mat, em(3_600_000)));
      const vencida = await repo.registrar(nova(mat, em(-1000)));
      expect(await repo.marcarSubstituida(no_prazo.id)).toBe(true);
      expect(await repo.marcarSubstituida(no_prazo.id)).toBe(false); // já substituída
      await repo.marcarSubstituida(vencida.id);
      const ids = (await repo.listarOfertadas()).map((e) => e.id);
      expect(ids).toContain(no_prazo.id);
      expect(ids).not.toContain(vencida.id);
      await repo.marcarRecebida(no_prazo.id, rec);
      expect((await repo.obter(no_prazo.id))!.situacao).toBe('recebida');

      const outra_sub = await repo.registrar(nova(mat, em(3_600_000)));
      await repo.marcarSubstituida(outra_sub.id);
      await repo.marcarRecebida(outra_sub.id, rec);
      await repo.marcarSubstituida(outra_sub.id); // recebida não volta a substituida
      expect((await repo.obter(outra_sub.id))!.situacao).toBe('recebida');

      const s = await repo.registrar(nova(mat, em(3_600_000)));
      await repo.marcarSubstituida(s.id);
      expect(await repo.marcarRevogada(s.id, { revogadaEm: new Date(), motivo: 'Substituída' })).toBe(true);
      expect((await repo.obter(s.id))!.situacao).toBe('revogada');
    });

    it('os checks da migração aceitam substituida e reemissao e recusam o resto', async () => {
      const e = await repo.registrar(nova(mat, em(3_600_000)));
      await sql`update credencial set situacao = 'substituida' where id = ${e.id}`.execute(bd);
      await expect(sql`update credencial set situacao = 'x' where id = ${e.id}`.execute(bd)).rejects.toThrow();
      const id = randomUUID();
      await sql`insert into lote_emissao (id, tipo, origem, situacao) values (${id}, 'escolar', 'reemissao', 'na_fila')`.execute(bd);
      await expect(
        sql`insert into lote_emissao (id, tipo, origem, situacao) values (${randomUUID()}, 'escolar', 'x', 'na_fila')`.execute(bd),
      ).rejects.toThrow();
      await sql`delete from lote_emissao where id = ${id}`.execute(bd);
    });

    it('zerar remove as credenciais e conta', async () => {
      const antes =
        (await repo.listarPorCpf(mat.cpf)).length + (await repo.listarPorCpf(outra.cpf)).length;
      expect(antes).toBeGreaterThan(0);
      const { rows } = await sql<{ n: number }>`select count(*)::int as n from credencial`.execute(
        bd,
      );
      const resumo = await matriculas.zerar();
      expect(resumo).toMatchObject({ credenciais: rows[0]!.n });
      const depois = await sql<{ n: number }>`select count(*)::int as n from credencial`.execute(
        bd,
      );
      expect(depois.rows[0]!.n).toBe(0);
    });
  },
);

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')(
  'RepositorioCredenciaisPostgres: certificado (integração)',
  () => {
    const bd = criarBanco(url);
    const matriculas = new RepositorioMatriculasPostgres(bd);
    const repo = new RepositorioCredenciaisPostgres(bd);
    const exemplo = (nome: string) => readFileSync(new URL(`../../../../../exemplos/${nome}`, import.meta.url), 'utf8');
    const em = (ms: number) => new Date(Date.now() + ms);

    beforeAll(async () => {
      await matriculas.zerar();
      for (const [tipo, arquivo] of [['matricula', '01-matriculas.csv'], ['concluintes', '04-concluintes-2025.csv']] as const) {
        const r = await importarPlanilha(matriculas, { tipo, arquivo, conteudo: exemplo(arquivo) });
        if (!('lote' in r)) throw new Error(r.recusada);
      }
    });
    afterAll(async () => {
      await matriculas.zerar();
      await bd.destroy();
    });

    const concluida = async () => {
      const { rows } = await sql<{ numero: string }>`
        select m.numero from matricula m join conclusao c on c.matricula_id = m.id and c.ano_letivo = m.ano_letivo
        where m.situacao = 'concluida' order by m.numero limit 1`.execute(bd);
      return (await repo.matriculaPorNumero(rows[0]!.numero))!;
    };

    it('matriculaPorNumero traz a data de conclusão (ou null sem conclusão)', async () => {
      const m = await concluida();
      expect(m).toMatchObject({ situacao: 'concluida', dataConclusao: '2025-12-12' });
      const { rows } = await sql<{ numero: string }>`select numero from matricula where situacao = 'ativa' limit 1`.execute(bd);
      expect((await repo.matriculaPorNumero(rows[0]!.numero))!.dataConclusao).toBeNull();
    });

    it('elegíveis por tipo: certificado só das concluídas com conclusão e sem certificado vigente', async () => {
      const { rows: qtd } = await sql<{ n: number }>`
        select count(*)::int as n from matricula m join conclusao c on c.matricula_id = m.id and c.ano_letivo = m.ano_letivo
        where m.situacao = 'concluida'`.execute(bd);
      const { rows: ativas } = await sql<{ n: number }>`select count(*)::int as n from matricula where situacao = 'ativa'`.execute(bd);
      const agora = new Date();
      expect(qtd[0]!.n).toBeGreaterThan(0);
      const certificado = await repo.matriculasElegiveis('certificado', agora);
      expect(certificado).toHaveLength(qtd[0]!.n);
      expect((await repo.matriculasElegiveis('escolar', agora)).length).toBe(ativas[0]!.n);

      const m = await concluida();
      const base = { matriculaId: m.id, ofertaUri: 'openid-credential-offer://?x', dados: {} };
      // Uma Credencial Escolar não tira a matrícula da lista do certificado; um certificado vigente tira.
      await repo.registrar({ ...base, id: randomUUID(), tipo: 'escolar', expiraEm: em(3_600_000) });
      expect(await repo.matriculasElegiveis('certificado', agora)).toHaveLength(qtd[0]!.n);
      expect(await repo.vigenteDaMatricula(m.id, 'certificado', agora)).toBe(false);
      await repo.registrar({ ...base, id: randomUUID(), tipo: 'certificado', expiraEm: em(3_600_000) });
      expect(await repo.vigenteDaMatricula(m.id, 'certificado', agora)).toBe(true);
      const depois = await repo.matriculasElegiveis('certificado', agora);
      expect(depois).toHaveLength(qtd[0]!.n - 1);
      expect(depois.map((e) => e.numero)).not.toContain(m.numero);
    });

    it('grava a emissão do certificado e a lista traz o tipo; lote de certificado é aceito, chave de certificado não', async () => {
      const m = await concluida();
      const e = (await repo.listarPorCpf(m.cpf)).find((x) => x.tipo === 'certificado');
      expect(e).toMatchObject({ tipo: 'certificado', matriculaId: m.id, situacao: 'ofertada' });
      const id = randomUUID();
      await sql`insert into lote_emissao (id, tipo, origem, situacao) values (${id}, 'certificado', 'manual', 'na_fila')`.execute(bd);
      await sql`delete from lote_emissao where id = ${id}`.execute(bd);
      await expect(sql`insert into chave_emissao (tipo, ligada) values ('certificado', true)`.execute(bd)).rejects.toThrow();
      await expect(
        sql`insert into lote_emissao (id, tipo, origem, situacao) values (${randomUUID()}, 'outro', 'manual', 'na_fila')`.execute(bd),
      ).rejects.toThrow();
    });
  },
);
