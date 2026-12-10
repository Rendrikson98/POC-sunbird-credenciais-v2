import { z } from 'zod';

const Esquema = z.object({
  DATABASE_URL: z.string().min(1),
  API_PORTA: z.coerce.number().int().positive().default(4100),
  IDENTITY_URL: z.string().url().default('http://localhost:3532'),
  SCHEMA_URL: z.string().url().default('http://localhost:3533'),
  CREDENTIAL_URL: z.string().url().default('http://localhost:3100'),
  OID4VC_URL: z.string().url().default('http://localhost:3500'),
  // Endereço da página pública de validação (o QR do PDF leva a <URL_VALIDACAO>/<id da credencial>), sem barra no fim.
  URL_VALIDACAO: z
    .string()
    .url()
    .transform((u) => u.replace(/\/+$/, ''))
    .default('http://localhost:5174/validar'),
  VARREDURA_RECEBIMENTO_MS: z.coerce.number().int().min(0).default(30000), // 0 desliga
  // '1' liga as rotas da carteira de teste (guardam chaves privadas: só no ambiente local)
  CARTEIRA_TESTE: z.string().optional().transform((v) => v === '1'),
});

export type Config = z.infer<typeof Esquema>;

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = Esquema.safeParse(env);
  if (!r.success) {
    const campos = r.error.issues.map((i) => i.path.join('.')).join(', ');
    throw new Error(`Configuração inválida ou ausente: ${campos}`);
  }
  return r.data;
}
