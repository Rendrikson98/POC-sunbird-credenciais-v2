import { readFileSync } from 'node:fs';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { importarPlanilha } from '../../aplicacao/importar-planilha.js';
import type { TipoPlanilha } from '../../portas/repositorio-matriculas.js';
import { criarBanco } from './conexao.js';
import { ConsultaAlunosPostgres } from './consulta-alunos.js';
import { RepositorioMatriculasPostgres } from './repositorio-matriculas.js';

const url = process.env.DATABASE_URL ?? 'postgres://poc:poc@localhost:5437/gestao_escolar';

const SEIS: [string, TipoPlanilha][] = [
  ['01-matriculas.csv', 'matricula'],
  ['02-frequencia.csv', 'frequencia'],
  ['03-notas-parcial.csv', 'notas'],
  ['04-concluintes-2025.csv', 'concluintes'],
  ['05-notas-atualizacao.csv', 'notas'],
  ['06-concluintes-2026.csv', 'concluintes'],
];

describe.skipIf(process.env.POC_TESTE_INTEGRACAO !== '1')(
  'ConsultaAlunosPostgres (integração)',
  () => {
    const bd = criarBanco(url);
    const repo = new RepositorioMatriculasPostgres(bd);
    const consulta = new ConsultaAlunosPostgres(bd);

    beforeAll(async () => {
      await repo.zerar();
      for (const [arquivo, tipo] of SEIS) {
        const r = await importarPlanilha(repo, {
          tipo,
          arquivo,
          conteudo: readFileSync(
            new URL(`../../../../../exemplos/${arquivo}`, import.meta.url),
            'utf8',
          ),
        });
        if (!('lote' in r)) throw new Error(r.recusada);
      }
    });
    afterAll(async () => {
      await repo.zerar();
      await bd.destroy();
    });

    it('primeira página: 50 alunos em ordem de nome e total 550', async () => {
      const r = await consulta.listar({ pagina: 1, tamanho: 50 });
      expect(r.total).toBe(550);
      expect(r.itens).toHaveLength(50);
      const chaves = r.itens.map((a) => a.nome);
      expect(chaves).toEqual([...chaves].sort((x, y) => x.localeCompare(y, 'pt-BR')));
      expect(r.itens[0]!.dataNascimento).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('página 6 com tamanho 100 tem 50 alunos', async () => {
      const r = await consulta.listar({ pagina: 6, tamanho: 100 });
      expect(r).toMatchObject({ total: 550 });
      expect(r.itens).toHaveLength(50);
    });

    it('página além do fim vem vazia com o total verdadeiro', async () => {
      const r = await consulta.listar({ pagina: 20, tamanho: 100 });
      expect(r).toEqual({ itens: [], total: 550 });
    });

    it('situacao=concluida conta só a matrícula atual', async () => {
      const esperado = (
        await sql<{ n: number }>`
          select count(*)::int as n from (
            select distinct on (cpf) situacao from matricula order by cpf, ano_letivo desc, criada_em desc
          ) t where situacao = 'concluida'`.execute(bd)
      ).rows[0]!.n;
      expect(esperado).toBeGreaterThan(0);
      const r = await consulta.listar({ pagina: 1, tamanho: 100, situacao: 'concluida' });
      expect(r.total).toBe(esperado);
      expect(r.itens.every((a) => a.matriculaAtual?.situacao === 'concluida')).toBe(true);
    });

    it('filtro por escola combina com a situação', async () => {
      const r = await consulta.listar({ pagina: 1, tamanho: 100, escola: 'AL-MCZ-01' });
      expect(r.total).toBeGreaterThan(0);
      expect(r.itens.every((a) => a.matriculaAtual?.escola === 'AL-MCZ-01')).toBe(true);
      const c = await consulta.listar({
        pagina: 1,
        tamanho: 100,
        escola: 'AL-MCZ-01',
        situacao: 'concluida',
      });
      expect(c.total).toBeLessThanOrEqual(r.total);
    });

    it('busca por CPF e por nome sem acento', async () => {
      const cpf = await consulta.listar({ pagina: 1, tamanho: 10, cpfContem: '111222301' });
      expect(cpf.total).toBeGreaterThan(0);
      expect(cpf.itens.every((a) => a.cpf.includes('111222301'))).toBe(true);

      const nome = await consulta.listar({ pagina: 1, tamanho: 10, nomeContem: 'joao pedro' });
      expect(nome.itens.map((a) => a.nome)).toContain('João Pedro Barbosa');
      const natalia = await consulta.listar({ pagina: 1, tamanho: 10, nomeContem: 'natalia' });
      expect(natalia.itens.map((a) => a.nome)).toContain('Natália Cristina Vieira');
    });

    it('% e _ no termo são literais e não casam tudo', async () => {
      for (const t of ['%', '_', '\\']) {
        expect((await consulta.listar({ pagina: 1, tamanho: 10, nomeContem: t })).total).toBe(0);
      }
    });

    it('detalhe de um concluinte de 2025 traz frequência, notas e conclusão', async () => {
      const d = await consulta.detalhar('11122231008'); // João Pedro Barbosa, em 04-concluintes-2025.csv
      expect(d).toMatchObject({ nome: 'João Pedro Barbosa', dataNascimento: '2010-08-19' });
      const m = d!.matriculas.find((x) => x.anoLetivo === 2025)!;
      expect(m).toMatchObject({ escola: 'PE-OLI-02', turma: 'EF9B-T', situacao: 'concluida' });
      expect(m.conclusao).toEqual({ anoLetivo: 2025, dataConclusao: '2025-12-12' });
      expect(m.frequencias).toHaveLength(1);
      expect(typeof m.frequencias[0]!.percentual).toBe('number');
      expect(m.notas.length).toBeGreaterThan(0);
      expect(typeof m.notas[0]!.nota).toBe('number');
      const disciplinas = m.notas.map((n) => n.disciplina);
      expect(disciplinas).toEqual([...disciplinas].sort());
    });

    it('aluno inexistente dá null', async () => {
      expect(await consulta.detalhar('00000000000')).toBeNull();
    });

    it('credencialEscolar: a mais recente da matrícula atual, ofertada vencida vira expirada, sem emissão é null', async () => {
      const { rows } = await sql<{ id: string; cpf: string }>`
        select m.id, m.cpf from matricula m where m.situacao = 'ativa' order by m.numero limit 2`.execute(bd);
      const [a, b] = rows as [{ id: string; cpf: string }, { id: string; cpf: string }];
      const nova = (mat: string, situacao: string, emitida: string, expira: string) => sql`
        insert into credencial (id, matricula_id, tipo, situacao, oferta_uri, expira_em, emitida_em, dados)
        values (gen_random_uuid(), ${mat}, 'escolar', ${situacao}, 'x', ${expira}::timestamptz, ${emitida}::timestamptz, '{}'::jsonb)`.execute(bd);
      await nova(a.id, 'recebida', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z');
      await nova(a.id, 'revogada', '2026-02-01T00:00:00Z', '2026-02-02T00:00:00Z');
      await nova(b.id, 'ofertada', '2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z');
      const pegar = async (cpf: string) => (await consulta.listar({ pagina: 1, tamanho: 10, cpfContem: cpf })).itens.find((x) => x.cpf === cpf)!;
      expect((await pegar(a.cpf)).credencialEscolar).toBe('revogada');
      expect((await pegar(b.cpf)).credencialEscolar).toBe('expirada');
      const livre = (await consulta.listar({ pagina: 1, tamanho: 100 })).itens.find((x) => ![a.cpf, b.cpf].includes(x.cpf))!;
      expect(livre.credencialEscolar).toBeNull();
      const gravada = await sql<{ situacao: string }>`select situacao from credencial where matricula_id = ${b.id}`.execute(bd);
      expect(gravada.rows[0]!.situacao).toBe('ofertada'); // a lista não grava
    });

    it('credencialEscolarDesatualizada segue a emissão mais recente da matrícula atual', async () => {
      const { rows } = await sql<{ id: string; cpf: string }>`
        select m.id, m.cpf from matricula m where m.situacao = 'ativa' order by m.numero desc limit 2`.execute(bd);
      const [a, b] = rows as [{ id: string; cpf: string }, { id: string; cpf: string }];
      await sql`insert into credencial (id, matricula_id, tipo, situacao, oferta_uri, expira_em, dados, desatualizada)
        values (gen_random_uuid(), ${a.id}, 'escolar', 'recebida', 'x', now(), '{}'::jsonb, true)`.execute(bd);
      await sql`insert into credencial (id, matricula_id, tipo, situacao, oferta_uri, expira_em, dados)
        values (gen_random_uuid(), ${b.id}, 'escolar', 'recebida', 'x', now(), '{}'::jsonb)`.execute(bd);
      const pegar = async (cpf: string) => (await consulta.listar({ pagina: 1, tamanho: 10, cpfContem: cpf })).itens.find((x) => x.cpf === cpf)!;
      expect((await pegar(a.cpf)).credencialEscolarDesatualizada).toBe(true);
      expect((await pegar(b.cpf)).credencialEscolarDesatualizada).toBe(false);
      const livre = (await consulta.listar({ pagina: 1, tamanho: 100 })).itens.find((x) => x.credencialEscolar === null)!;
      expect(livre.credencialEscolarDesatualizada).toBe(false);
    });

    it('volume: 20.000 alunos sintéticos, busca por nome abaixo de 500 ms', async () => {
      await sql`
        insert into aluno (cpf, nome, data_nascimento)
        select lpad((90000000000 + g)::text, 11, '0'),
               'Sintético ' || (array['Álvaro','Beatriz','Conceição','Joaquim'])[1 + g % 4] || ' ' || g,
               date '2010-01-01' + (g % 3000)
        from generate_series(1, 20000) g`.execute(bd);
      await sql`
        insert into matricula (numero, cpf, escola, turma, ano_letivo, situacao)
        select 'S-' || g, lpad((90000000000 + g)::text, 11, '0'), 'AL-MCZ-01', 'EF6A-M', 2026, 'ativa'
        from generate_series(1, 20000) g`.execute(bd);

      const t0 = performance.now();
      const r = await consulta.listar({ pagina: 1, tamanho: 50, nomeContem: 'conceicao' });
      const ms = Math.round(performance.now() - t0);
      console.log(`listar com busca por nome em 20.550 alunos: ${ms} ms`);
      expect(r.total).toBe(5000);
      expect(r.itens).toHaveLength(50);
      expect(ms).toBeLessThan(500);
    });
  },
);
