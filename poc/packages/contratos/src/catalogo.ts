import { z } from 'zod';

const EtapaCod = z.enum(['EF', 'EM']);
const TurnoCod = z.enum(['M', 'T', 'N', 'I']);

export const Catalogo = z.object({
  estados: z.array(z.object({ cod: z.string(), nome: z.string() })),
  municipios: z.array(z.object({ cod: z.string(), nome: z.string(), uf: z.string() })),
  escolas: z.array(
    z.object({ cod: z.string(), nome: z.string(), municipio: z.string(), uf: z.string(), etapas: z.array(EtapaCod) }),
  ),
  turmas: z.array(
    z.object({
      cod: z.string(),
      escola: z.string(),
      etapa: EtapaCod,
      serie: z.number(),
      serieNome: z.string(),
      letra: z.string(),
      turno: TurnoCod,
      turnoNome: z.string(),
      nome: z.string(),
    }),
  ),
  etapas: z.array(
    z.object({
      cod: EtapaCod,
      nome: z.string(),
      series: z.array(z.object({ numero: z.number(), nome: z.string() })),
    }),
  ),
  turnos: z.array(z.object({ cod: TurnoCod, nome: z.string() })),
  disciplinas: z.object({ EF: z.array(z.string()), EM: z.array(z.string()) }),
});
export type Catalogo = z.infer<typeof Catalogo>;
