import { z } from 'zod';

export const ResumoCredencialCarteira = z.object({
  id: z.string(),
  tipos: z.array(z.string()),
  nome: z.string().nullable(),
  cpf: z.string().nullable(),
  numeroMatricula: z.string().nullable(),
  emissor: z.string().nullable(),
  recebidaEm: z.string(),
});
export type ResumoCredencialCarteira = z.infer<typeof ResumoCredencialCarteira>;

export const ListaCarteira = z.object({ itens: z.array(ResumoCredencialCarteira) });
export type ListaCarteira = z.infer<typeof ListaCarteira>;

/** A credencial assinada, sem esquema fixo (Credencial Escolar ou Certificado de Conclusão). */
export const CredencialCarteira = z.record(z.string(), z.unknown());
export type CredencialCarteira = z.infer<typeof CredencialCarteira>;

export const PedidoResgate = z.object({ oferta: z.string().min(1) });
export type PedidoResgate = z.infer<typeof PedidoResgate>;

export const ResgateCarteira = z.object({ id: z.string(), credencial: CredencialCarteira });
export type ResgateCarteira = z.infer<typeof ResgateCarteira>;

export const PedidoApresentacaoCarteira = z.object({ pedido: z.string().min(1), credencial: z.string().min(1).optional() });
export type PedidoApresentacaoCarteira = z.infer<typeof PedidoApresentacaoCarteira>;

export const ApresentacaoEnviada = z.object({ enviada: z.literal(true) });
export type ApresentacaoEnviada = z.infer<typeof ApresentacaoEnviada>;
