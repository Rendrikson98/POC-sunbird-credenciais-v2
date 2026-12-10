export interface Area {
  id: string;
  nome: string;
  descricao: string;
  rota: string;
  disponivel: boolean;
}

export const areas: Area[] = [
  { id: 'hub-dados', nome: 'Hub de dados', descricao: 'Envio das planilhas de matrícula, frequência, notas e concluintes.', rota: '/hub-dados', disponivel: true },
  { id: 'modulo-credenciais', nome: 'Módulo de credenciais', descricao: 'Alunos, emissão em lote e revogação de credenciais.', rota: '/modulo-credenciais', disponivel: true },
  { id: 'escola', nome: 'Escola', descricao: 'Matrícula manual ou por transferência, conferindo a credencial.', rota: '/escola', disponivel: true },
  { id: 'portal-servicos', nome: 'Portal de serviços', descricao: 'Serviço que pede e confere a apresentação da credencial.', rota: '/servicos', disponivel: true },
  { id: 'validacao', nome: 'Validação pública', descricao: 'Qualquer pessoa confere uma credencial.', rota: '/validar', disponivel: true },
  { id: 'carteira-teste', nome: 'Carteira de teste', descricao: 'Resgata, apresenta e mostra credenciais sem celular (só ambiente local).', rota: '/carteira-teste', disponivel: true },
];
