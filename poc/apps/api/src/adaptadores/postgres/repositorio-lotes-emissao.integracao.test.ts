import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import { criarBanco } from './conexao.js';
import { RepositorioCredenciaisPostgres } from './repositorio-credenciais.js';
import { RepositorioLotesEmissaoPostgres } from './repositorio-lotes-emissao.js';
import { RepositorioMatriculasPostgres } from './repositorio-matriculas.js';

const url = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')(
  'RepositorioLotesEmissaoPostgres (integração)',
  () => {
    const bd = criarBanco(url);
    const matriculas = new RepositorioMatriculasPostgres(bd);
    const credenciais = new RepositorioCredenciaisPostgres(bd);
    const repo = new RepositorioLotesEmissaoPostgres(bd);
    const ok = { situacao: 'emitida' as const, mensagem: null, emissaoId: null };
    const semStatus = { statusListUrl: null, statusListIndex: null, statusPurpose: null };

    const ativas = async (n: number) =>
      (
        await sql<{ id: string; numero: string }>`
          select id, numero from matricula where situacao = 'ativa' order by numero limit ${n}`.execute(bd)
      ).rows;
    const nova = (matriculaId: string, expiraEm: Date) => ({
      id: randomUUID(), tipo: 'escolar' as const, matriculaId,
      ofertaUri: 'openid-credential-offer://x', expiraEm, dados: { x: 1 },
    });

    beforeEach(async () => {
      await repo.recuperarInterrompidos(); // zerar recusa com lote ativo
      await matriculas.zerar();
      const r = await importarPlanilha(matriculas, {
        tipo: 'matricula',
        arquivo: '01-matriculas.csv',
        conteudo: readFileSync(new URL('../../../../../exemplos/01-matriculas.csv', import.meta.url), 'utf8'),
      });
      if (!('lote' in r)) throw new Error(r.recusada);
    });
    afterAll(async () => {
      await repo.recuperarInterrompidos();
      await matriculas.zerar();
      await bd.destroy();
    });

    it('cria o lote na fila com contagens, lista e obtém', async () => {
      const [a, b, c] = await ativas(3);
      const lote = await repo.criar('escolar', 'manual', [a!.id, b!.id, c!.id]);
      expect(lote).toMatchObject({
        tipo: 'escolar', origem: 'manual', situacao: 'na_fila', concluidoEm: null,
        total: 3, pendentes: 3, emitidas: 0, ignoradas: 0, falhas: 0,
      });
      expect(await repo.obter(lote.id)).toEqual(lote);
      expect(await repo.obter(randomUUID())).toBeNull();
      const outro = await repo.criar('escolar', 'automatica', [a!.id]);
      expect((await repo.listar(10)).map((l) => l.id)).toEqual([outro.id, lote.id]);
      expect(await repo.listar(1)).toHaveLength(1);
    });

    it('proximoNaFila pega o mais antigo, marca em_andamento e devolve só pendentes', async () => {
      const [a, b] = await ativas(2);
      const primeiro = await repo.criar('escolar', 'manual', [a!.id, b!.id]);
      const segundo = await repo.criar('escolar', 'manual', [a!.id]);
      const p = (await repo.proximoNaFila())!;
      expect(p.lote).toMatchObject({ id: primeiro.id, situacao: 'em_andamento' });
      expect(p.itens).toEqual([
        { matriculaId: a!.id, numero: a!.numero },
        { matriculaId: b!.id, numero: b!.numero },
      ]);
      // dois chamadores ao mesmo tempo nunca pegam o mesmo lote
      const [x, y] = await Promise.all([repo.proximoNaFila(), repo.proximoNaFila()]);
      expect([x, y].filter(Boolean)).toHaveLength(1);
      expect((x ?? y)!.lote.id).toBe(segundo.id);
      expect(await repo.proximoNaFila()).toBeNull();
    });

    it('registrarItem e concluir atualizam as contagens; itensNaoEmitidos traz nome e matrícula', async () => {
      const [a, b, c] = await ativas(3);
      const lote = await repo.criar('escolar', 'manual', [a!.id, b!.id, c!.id]);
      await repo.proximoNaFila();
      await repo.registrarItem(lote.id, a!.id, ok);
      await repo.registrarItem(lote.id, b!.id, { situacao: 'ignorada', mensagem: 'Já emitida.', emissaoId: null });
      await repo.registrarItem(lote.id, c!.id, { situacao: 'falha', mensagem: 'Emissor indisponível.', emissaoId: null });
      const agora = new Date();
      await repo.concluir(lote.id, agora);
      const depois = (await repo.obter(lote.id))!;
      expect(depois).toMatchObject({ situacao: 'concluido', total: 3, pendentes: 0, emitidas: 1, ignoradas: 1, falhas: 1 });
      expect(depois.concluidoEm!.getTime()).toBe(agora.getTime());
      const itens = await repo.itensNaoEmitidos(lote.id);
      expect(itens.map((i) => [i.numeroMatricula, i.situacao, i.mensagem])).toEqual([
        [b!.numero, 'ignorada', 'Já emitida.'],
        [c!.numero, 'falha', 'Emissor indisponível.'],
      ]);
      expect(itens[0]).toMatchObject({ cpf: expect.stringMatching(/^\d{11}$/), nome: expect.any(String) });
    });

    it('reabrirFalhas devolve só as falhas à fila e recusa lote não concluído', async () => {
      const [a, b] = await ativas(2);
      const lote = await repo.criar('escolar', 'manual', [a!.id, b!.id]);
      await repo.proximoNaFila();
      await repo.registrarItem(lote.id, a!.id, ok);
      await repo.registrarItem(lote.id, b!.id, { situacao: 'falha', mensagem: 'x', emissaoId: null });
      expect(await repo.reabrirFalhas(lote.id)).toBe(0); // ainda em andamento
      await repo.concluir(lote.id, new Date());
      expect(await repo.reabrirFalhas(lote.id)).toBe(1);
      expect(await repo.obter(lote.id)).toMatchObject({
        situacao: 'na_fila', concluidoEm: null, pendentes: 1, emitidas: 1, falhas: 0,
      });
      const p = (await repo.proximoNaFila())!;
      expect(p.itens).toEqual([{ matriculaId: b!.id, numero: b!.numero }]);
    });

    it('recuperarInterrompidos converte pendentes em falha e conclui os lotes ativos', async () => {
      const [a, b, c] = await ativas(3);
      const andamento = await repo.criar('escolar', 'manual', [a!.id, b!.id]);
      await repo.proximoNaFila();
      await repo.registrarItem(andamento.id, a!.id, ok);
      const fila = await repo.criar('escolar', 'manual', [c!.id]);
      expect(await repo.haLoteAtivo()).toBe(true);
      expect(await repo.recuperarInterrompidos()).toBe(2);
      expect(await repo.haLoteAtivo()).toBe(false);
      expect(await repo.obter(andamento.id)).toMatchObject({ situacao: 'concluido', emitidas: 1, falhas: 1, pendentes: 0 });
      expect(await repo.obter(fila.id)).toMatchObject({ situacao: 'concluido', falhas: 1 });
      const [i] = await repo.itensNaoEmitidos(fila.id);
      expect(i!.mensagem).toBe('Processamento interrompido.');
      expect(await repo.recuperarInterrompidos()).toBe(0);
    });

    it('chaves: começa desligada e definirChave liga e desliga', async () => {
      expect(await repo.chaves()).toEqual([{ tipo: 'escolar', ligada: false }]);
      await repo.definirChave('escolar', true);
      expect(await repo.chaves()).toEqual([{ tipo: 'escolar', ligada: true }]);
      await repo.definirChave('escolar', false);
      expect(await repo.chaves()).toEqual([{ tipo: 'escolar', ligada: false }]);
    });

    it('matriculasElegiveis: só ativas; recebida e oferta no prazo saem; vencida, revogada e expirada não', async () => {
      const agora = new Date();
      const total = (await credenciais.matriculasElegiveis('escolar', agora)).length;
      const { rows } = await sql<{ n: number }>`select count(*)::int as n from matricula where situacao = 'ativa'`.execute(bd);
      expect(total).toBe(rows[0]!.n);

      const [prazo, vencida, recebida, revogada, expirada] = await ativas(5);
      const em = (ms: number) => new Date(agora.getTime() + ms);
      await credenciais.registrar(nova(prazo!.id, em(3_600_000)));
      await credenciais.registrar(nova(vencida!.id, em(-1000)));
      const r = await credenciais.registrar(nova(recebida!.id, em(3_600_000)));
      await credenciais.marcarRecebida(r.id, { credentialId: 'c1', recebidaEm: agora, ...semStatus });
      const v = await credenciais.registrar(nova(revogada!.id, em(3_600_000)));
      await credenciais.marcarRecebida(v.id, { credentialId: 'c2', recebidaEm: agora, ...semStatus });
      await credenciais.marcarRevogada(v.id, { revogadaEm: agora, motivo: 'teste' });
      const x = await credenciais.registrar(nova(expirada!.id, em(3_600_000)));
      await credenciais.marcarExpirada(x.id);

      const ids = (await credenciais.matriculasElegiveis('escolar', agora)).map((m) => m.id);
      expect(ids).toHaveLength(total - 2);
      expect(ids).not.toContain(prazo!.id);
      expect(ids).not.toContain(recebida!.id);
      expect(ids).toEqual(expect.arrayContaining([vencida!.id, revogada!.id, expirada!.id]));
    });

    it('listarOfertadas devolve só as ofertadas', async () => {
      const [a, b] = await ativas(2);
      const o = await credenciais.registrar(nova(a!.id, new Date(Date.now() + 3_600_000)));
      const r = await credenciais.registrar(nova(b!.id, new Date(Date.now() + 3_600_000)));
      await credenciais.marcarExpirada(r.id);
      expect((await credenciais.listarOfertadas()).map((e) => e.id)).toEqual([o.id]);
    });

    it('zerar recusa com lote ativo, sem apagar; depois apaga os lotes e mantém a chave', async () => {
      const [a] = await ativas(1);
      const lote = await repo.criar('escolar', 'manual', [a!.id]);
      await repo.definirChave('escolar', true);
      expect(await matriculas.zerar()).toEqual({ recusado: 'Há um lote de emissão em andamento.' });
      expect(await repo.obter(lote.id)).not.toBeNull();
      await repo.proximoNaFila();
      await repo.registrarItem(lote.id, a!.id, ok);
      await repo.concluir(lote.id, new Date());
      expect(await matriculas.zerar()).toMatchObject({ lotesEmissao: 1 });
      expect(await repo.listar(10)).toEqual([]);
      const { rows } = await sql`select 1 from item_lote_emissao`.execute(bd);
      expect(rows).toHaveLength(0);
      expect(await repo.chaves()).toEqual([{ tipo: 'escolar', ligada: true }]);
      await repo.definirChave('escolar', false);
    });
  },
);
