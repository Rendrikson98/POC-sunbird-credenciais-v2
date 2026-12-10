import { createHash } from 'node:crypto';
import { ESQUEMA_JSON as ESCOLAR } from './esquema-credencial-escolar.js';

export const NOME_ESQUEMA = 'CertificadoConclusao';

// Mesmos campos da escolar, sem situação, validade e consolidação (o certificado não vence), com a data de conclusão.
const REMOVIDOS = ['situacaoMatricula', 'validoAte', 'historicoConsolidadoEm'];
const comuns = Object.fromEntries(Object.entries(ESCOLAR.properties).filter(([k]) => !REMOVIDOS.includes(k)));

export const ESQUEMA_JSON = {
  $id: NOME_ESQUEMA,
  $schema: ESCOLAR.$schema,
  description: 'Conclusão de série e histórico escolar do aluno.',
  type: 'object',
  properties: { ...comuns, dataConclusao: { type: 'string', format: 'date' } },
  required: [...ESCOLAR.required.filter((c) => !REMOVIDOS.includes(c)), 'dataConclusao'],
  additionalProperties: false,
} as const;

/** Muda quando a definição muda: outro hash, outro schema no credential-schema (nunca PUT). */
export const HASH_ESQUEMA = createHash('sha256').update(JSON.stringify(ESQUEMA_JSON)).digest('hex').slice(0, 12);
