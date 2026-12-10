import type { SaudeResposta } from '@poc/contratos';
import type { SondaSaude } from '../portas/sonda-saude.js';

export const TEMPO_LIMITE_MS = 3000;

type Servico = SaudeResposta['servicos'][number];

async function verificarComLimite(sonda: SondaSaude): Promise<Servico> {
  let temporizador: NodeJS.Timeout | undefined;
  const limite = new Promise<never>((_, rejeitar) => {
    temporizador = setTimeout(() => rejeitar(new Error('tempo esgotado')), TEMPO_LIMITE_MS);
  });
  try {
    await Promise.race([sonda.verificar(), limite]);
    return { nome: sonda.nome, disponivel: true };
  } catch (erro) {
    const detalhe = erro instanceof Error ? erro.message : 'erro desconhecido';
    return { nome: sonda.nome, disponivel: false, detalhe };
  } finally {
    clearTimeout(temporizador);
  }
}

export async function consultarSaude(sondas: SondaSaude[]): Promise<SaudeResposta> {
  const servicos = await Promise.all(sondas.map(verificarComLimite));
  return { estado: servicos.every((s) => s.disponivel) ? 'ok' : 'degradado', servicos };
}
