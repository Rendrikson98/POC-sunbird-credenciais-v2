import { criarLote, type DepsLotes } from './lotes-emissao.js';

/** Com a chave 'escolar' ligada, uma planilha de matrícula aceita cria um lote automático das elegíveis. */
export const aoImportarMatriculas = (deps: DepsLotes) => async (): Promise<void> => {
  const chaves = await deps.repo.chaves();
  if (!chaves.some((c) => c.tipo === 'escolar' && c.ligada)) return;
  await criarLote(deps)('escolar', 'automatica'); // 'nenhuma-elegivel' não é erro
};
