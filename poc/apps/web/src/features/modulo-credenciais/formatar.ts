export const cpfFormatado = (cpf: string) => cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');

// sem Date: new Date('yyyy-mm-dd') seria UTC e poderia mostrar o dia anterior
export const dataBr = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');

export const ROTULO_SITUACAO: Record<string, string> = {
  ativa: 'Ativa',
  transferida: 'Transferida',
  cancelada: 'Cancelada',
  concluida: 'Concluída',
};

export const numeroBr = (n: number) => n.toLocaleString('pt-BR');

export const dataHoraBr = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).replace(',', '');
