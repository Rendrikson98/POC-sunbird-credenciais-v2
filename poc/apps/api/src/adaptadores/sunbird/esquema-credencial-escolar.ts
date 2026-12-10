import { createHash } from 'node:crypto';

export const NOME_ESQUEMA = 'CredencialEscolar';

const texto = { type: 'string', pattern: '^.+$' } as const;
const entradaHistorico = {
  type: 'object',
  properties: {
    anoLetivo: { type: 'number' },
    etapa: texto,
    serie: texto,
    escola: texto,
    frequencia: { type: 'number' },
    disciplinas: {
      type: 'array',
      items: {
        type: 'object',
        properties: { disciplina: texto, nota: { type: 'number' } },
        required: ['disciplina', 'nota'],
        additionalProperties: false,
      },
    },
  },
  required: ['anoLetivo', 'etapa', 'serie', 'escola', 'disciplinas'],
  additionalProperties: false,
} as const;

// idEmissao fica de fora: vira a tag da oferta. `id` é o DID do portador, que o oid4vc põe no credentialSubject.
export const ESQUEMA_JSON = {
  $id: NOME_ESQUEMA,
  $schema: 'https://json-schema.org/draft/2019-09/schema',
  description: 'Matrícula ativa e histórico escolar do aluno até a emissão.',
  type: 'object',
  properties: {
    id: { type: 'string' },
    numeroMatricula: texto,
    nomeCompleto: texto,
    cpf: texto,
    dataNascimento: { type: 'string', format: 'date' },
    escola: texto,
    municipio: texto,
    estado: texto,
    etapa: texto,
    serie: texto,
    turma: texto,
    turno: texto,
    anoLetivo: { type: 'number' },
    situacaoMatricula: texto,
    validoAte: { type: 'string', format: 'date-time' },
    historicoConsolidadoEm: { type: 'string', format: 'date-time' },
    historico: { type: 'array', items: entradaHistorico },
  },
  required: [
    'numeroMatricula', 'nomeCompleto', 'cpf', 'dataNascimento', 'escola', 'municipio', 'estado', 'etapa',
    'serie', 'turma', 'turno', 'anoLetivo', 'situacaoMatricula', 'validoAte', 'historicoConsolidadoEm', 'historico',
  ],
  additionalProperties: false,
} as const;

/** Muda quando a definição muda: outro hash, outro schema no credential-schema (nunca PUT). */
export const HASH_ESQUEMA = createHash('sha256').update(JSON.stringify(ESQUEMA_JSON)).digest('hex').slice(0, 12);
