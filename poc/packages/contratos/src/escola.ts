import { z } from 'zod';

export const NovaMatriculaManual = z.object({
  escola: z.string().min(1),
  turma: z.string().min(1),
  anoLetivo: z.number().int(),
  cpf: z.string().min(1),
  nome: z.string().min(1),
  dataNascimento: z.string().min(1),
});
export type NovaMatriculaManual = z.infer<typeof NovaMatriculaManual>;

export const MatriculaCriada = z.object({
  numero: z.string(),
  escola: z.string(),
  turma: z.string(),
  anoLetivo: z.number(),
  situacao: z.literal('ativa'),
});
export type MatriculaCriada = z.infer<typeof MatriculaCriada>;

export const PedidoTransferencia = z.object({ escola: z.string().min(1) });
export type PedidoTransferencia = z.infer<typeof PedidoTransferencia>;

export const PedidoConferenciaTransferencia = PedidoTransferencia.extend({ transactionId: z.string().min(1) });
export type PedidoConferenciaTransferencia = z.infer<typeof PedidoConferenciaTransferencia>;

export const ConferenciaTransferencia = z.object({
  decisao: z.enum(['aceita', 'recusada']),
  motivos: z.array(z.string()),
  campos: z.array(z.object({ rotulo: z.string(), valor: z.union([z.string(), z.number(), z.null()]) })),
  origem: z
    .object({ numero: z.string(), escola: z.string(), turma: z.string(), anoLetivo: z.number() })
    .nullable(),
  turmas: z.array(z.object({ cod: z.string(), nome: z.string(), turno: z.string() })),
  sugerida: z.string().nullable(),
});
export type ConferenciaTransferencia = z.infer<typeof ConferenciaTransferencia>;

export const ConfirmacaoTransferencia = PedidoConferenciaTransferencia.extend({ turma: z.string().min(1) });
export type ConfirmacaoTransferencia = z.infer<typeof ConfirmacaoTransferencia>;

export const TransferenciaConfirmada = z.object({
  matricula: MatriculaCriada,
  origem: z.object({ numero: z.string(), situacao: z.literal('transferida') }),
  revogacao: z.enum(['revogada', 'pendente', 'nenhuma']),
});
export type TransferenciaConfirmada = z.infer<typeof TransferenciaConfirmada>;

export const PedidoConferenciaCertificado = PedidoConferenciaTransferencia;
export type PedidoConferenciaCertificado = PedidoConferenciaTransferencia;

export const ConferenciaCertificado = z.object({
  decisao: z.enum(['aceita', 'recusada']),
  motivos: z.array(z.string()),
  campos: z.array(z.object({ rotulo: z.string(), valor: z.union([z.string(), z.number(), z.null()]) })),
  /** A matrícula do certificado, com a etapa e a série concluídas. */
  origem: z
    .object({ numero: z.string(), escola: z.string(), turma: z.string(), anoLetivo: z.number(), etapa: z.string(), serie: z.string() })
    .nullable(),
  /** Ano letivo da nova matrícula (o do certificado + 1). */
  anoLetivo: z.number().nullable(),
  turmas: z.array(z.object({ cod: z.string(), nome: z.string(), turno: z.string() })),
  sugerida: z.string().nullable(),
});
export type ConferenciaCertificado = z.infer<typeof ConferenciaCertificado>;

export const ConfirmacaoCertificado = PedidoConferenciaCertificado.extend({ turma: z.string().min(1) });
export type ConfirmacaoCertificado = z.infer<typeof ConfirmacaoCertificado>;
