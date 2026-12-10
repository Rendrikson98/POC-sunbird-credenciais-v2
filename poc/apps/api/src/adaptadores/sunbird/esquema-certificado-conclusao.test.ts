import { Ajv2019 } from 'ajv/dist/2019.js';
import _addFormats from 'ajv-formats';
import { describe, expect, it } from 'vitest';
import { montarCertificadoConclusao } from '../../dominio/certificado-conclusao.js';
import type { AlunoParaCredencial } from '../../dominio/credencial-escolar.js';
import { ESQUEMA_JSON, HASH_ESQUEMA } from './esquema-certificado-conclusao.js';
import { HASH_ESQUEMA as HASH_ESCOLAR } from './esquema-credencial-escolar.js';

// ajv-formats é CJS com `export default`: sob NodeNext o plugin vem em `.default`.
const addFormats = _addFormats as unknown as typeof _addFormats.default;
const ajv = new Ajv2019({ strict: false });
addFormats(ajv);
const validar = ajv.compile(ESQUEMA_JSON);

const mat = (numero: string, turma: string, anoLetivo: number, notas: [string, number][]) => ({
  numero, escola: 'AL-MCZ-01', turma, anoLetivo,
  frequencias: [{ anoLetivo, percentual: 91.5 }],
  notas: notas.map(([disciplina, nota]) => ({ anoLetivo, disciplina, nota })),
});
const aluno = (matriculas: AlunoParaCredencial['matriculas']): AlunoParaCredencial => ({
  cpf: '12345678909', nome: 'Maria da Silva', dataNascimento: '2012-03-04', matriculas,
});

// Como o oid4vc recebe: sem idEmissao (vira tag) e com o id do portador.
const claims = (a: AlunoParaCredencial, numero: string) => {
  const dados = montarCertificadoConclusao({ aluno: a, numeroMatricula: numero, dataConclusao: '2025-12-12', idEmissao: 'e1' });
  return JSON.parse(JSON.stringify({ id: 'did:jwk:abc#0', ...dados, idEmissao: undefined })) as ReturnType<typeof montarCertificadoConclusao>;
};

describe('esquema do Certificado de Conclusão (S24)', () => {
  it.each([
    ['histórico de dois anos com nota decimal', aluno([mat('M2025', 'EF9A-M', 2025, [['Matemática', 8.5], ['Arte', 9]]), mat('M2024', 'EF8A-M', 2024, [['Português', 7]])]), 'M2025'],
    ['matrícula sem notas', aluno([mat('M2025', 'EF9A-M', 2025, [])]), 'M2025'],
  ])('aceita as claims do domínio: %s', (_nome, a, numero) => {
    const c = claims(a, numero);
    expect(validar(c), JSON.stringify(validar.errors)).toBe(true);
  });

  it('recusa campo a mais, situação de matrícula e data de conclusão faltando', () => {
    const c = claims(aluno([mat('M2025', 'EF9A-M', 2025, [['Português', 7]])]), 'M2025');
    expect(validar({ ...c, extra: 1 })).toBe(false);
    expect(validar({ ...c, situacaoMatricula: 'CONCLUIDA' })).toBe(false);
    expect(validar({ ...c, dataConclusao: undefined })).toBe(false);
  });

  it('o hash é de 12 hex e difere do da escolar', () => {
    expect(HASH_ESQUEMA).toMatch(/^[0-9a-f]{12}$/);
    expect(HASH_ESQUEMA).not.toBe(HASH_ESCOLAR);
  });
});
