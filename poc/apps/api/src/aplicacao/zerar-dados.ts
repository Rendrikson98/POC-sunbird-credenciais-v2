import type { RepositorioMatriculas } from '../portas/repositorio-matriculas.js';

// A atividade 7 acrescenta aqui a revogação das credenciais emitidas.
// Devolve { recusado } quando há lote de emissão ativo.
export const zerarDados = (repo: RepositorioMatriculas) => repo.zerar();
