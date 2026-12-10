import { Ajv2019 } from 'ajv/dist/2019.js';
import _addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { montarCredencialEscolar, type AlunoParaCredencial } from '../../dominio/credencial-escolar.js';
import { ESQUEMA_JSON, HASH_ESQUEMA } from './esquema-credencial-escolar.js';

// ajv-formats é CJS com `export default`: sob NodeNext o plugin vem em `.default`.
const addFormats = _addFormats as unknown as typeof _addFormats.default;
const ajv = new Ajv2019({ strict: false });
addFormats(ajv);
const validar = ajv.compile(ESQUEMA_JSON);

const mat = (numero: string, turma: string, anoLetivo: number, notas: [string, number][], frequencia?: number) => ({
  numero,
  escola: 'AL-MCZ-01',
  turma,
  anoLetivo,
  frequencias: frequencia === undefined ? [] : [{ anoLetivo, percentual: frequencia }],
  notas: notas.map(([disciplina, nota]) => ({ anoLetivo, disciplina, nota })),
});
const aluno = (matriculas: AlunoParaCredencial['matriculas']): AlunoParaCredencial => ({
  cpf: '12345678909',
  nome: 'Maria da Silva',
  dataNascimento: '2012-03-04',
  matriculas,
});

// Como o oid4vc recebe: sem idEmissao (vira tag) e com o id do portador.
const claims = (a: AlunoParaCredencial, numero: string) => {
  const dados = montarCredencialEscolar({ aluno: a, numeroMatricula: numero, agora: new Date('2026-12-02T12:00:00Z'), idEmissao: 'e1' });
  return JSON.parse(JSON.stringify({ id: 'did:jwk:abc#0', ...dados, idEmissao: undefined })) as ReturnType<typeof montarCredencialEscolar>;
};

describe('esquema da Credencial Escolar (S24)', () => {
  it.each([
    ['histórico de dois anos', aluno([mat('M2026', 'EF6A-M', 2026, [['Português', 7]], 90), mat('M2025', 'EF5B-T', 2025, [['Matemática', 8.5], ['Arte', 9]], 91.5)]), 'M2026'],
    ['matrícula sem notas', aluno([mat('M2026', 'EF6A-M', 2026, [])]), 'M2026'],
    ['frequência ausente', aluno([mat('M2026', 'EF6A-M', 2026, [['Português', 7]])]), 'M2026'],
  ])('aceita as claims do domínio: %s', (_nome, a, numero) => {
    const c = claims(a, numero);
    expect(validar(c), JSON.stringify(validar.errors)).toBe(true);
  });

  it('recusa campo a mais e nota como texto', () => {
    const c = claims(aluno([mat('M2026', 'EF6A-M', 2026, [['Português', 7]])]), 'M2026');
    expect(validar({ ...c, extra: 1 })).toBe(false);
    expect(validar({ ...c, historico: [{ ...c.historico[0]!, disciplinas: [{ disciplina: 'Português', nota: '7' }] }] })).toBe(false);
  });

  it('o hash da definição tem 12 hex', () => {
    expect(HASH_ESQUEMA).toMatch(/^[0-9a-f]{12}$/);
  });
});
