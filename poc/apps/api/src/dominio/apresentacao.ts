export interface CampoPedido {
  rotulo: string;
  caminho: string[];
}

export interface ModeloPedido {
  id: string;
  nome: string;
  descricao: string;
  tipoCredencial: 'CredencialEscolar' | 'CertificadoConclusao';
  campos: CampoPedido[];
}

// Entrada estrutural, igual a `ResultadoVerificacao` da porta do verificador.
export interface CredencialVerificada {
  credencial: Record<string, unknown>;
  assinaturaValida: boolean;
  titularValido: boolean | null;
  validadeOk: boolean;
  revogacao: { valida: boolean; erro: boolean } | null;
}

export interface ResultadoParaAvaliar {
  credenciais: CredencialVerificada[];
}

export interface CampoApresentado {
  rotulo: string;
  valor: string | number | null;
}

export interface Avaliacao {
  decisao: 'aceita' | 'recusada';
  motivos: string[];
  campos: CampoApresentado[];
}

const NOME: CampoPedido = { rotulo: 'Nome', caminho: ['nomeCompleto'] };
const ESCOLA: CampoPedido = { rotulo: 'Escola', caminho: ['escola'] };

export const MODELOS: ModeloPedido[] = [
  {
    id: 'biblioteca',
    nome: 'Biblioteca',
    descricao: 'Confere o aluno e a matrícula ativa para o empréstimo de livros.',
    tipoCredencial: 'CredencialEscolar',
    campos: [
      NOME,
      ESCOLA,
      { rotulo: 'Ano letivo', caminho: ['anoLetivo'] },
      { rotulo: 'Situação da matrícula', caminho: ['situacaoMatricula'] },
    ],
  },
  {
    id: 'transporte',
    nome: 'Transporte escolar',
    descricao: 'Confere os dados do aluno para o passe do transporte escolar.',
    tipoCredencial: 'CredencialEscolar',
    campos: [
      NOME,
      { rotulo: 'Data de nascimento', caminho: ['dataNascimento'] },
      ESCOLA,
      { rotulo: 'Município', caminho: ['municipio'] },
      { rotulo: 'Turma', caminho: ['turma'] },
      { rotulo: 'Turno', caminho: ['turno'] },
    ],
  },
];

// Fora de MODELOS: só a escola usa; o portal de serviços não deve listá-lo.
export const MODELO_TRANSFERENCIA: ModeloPedido = {
  id: 'transferencia',
  nome: 'Transferência',
  descricao: 'Confere a Credencial Escolar do aluno para a matrícula por transferência.',
  tipoCredencial: 'CredencialEscolar',
  campos: [
    NOME,
    { rotulo: 'CPF', caminho: ['cpf'] },
    { rotulo: 'Data de nascimento', caminho: ['dataNascimento'] },
    { rotulo: 'Número da matrícula', caminho: ['numeroMatricula'] },
    ESCOLA,
    { rotulo: 'Etapa', caminho: ['etapa'] },
    { rotulo: 'Série', caminho: ['serie'] },
    { rotulo: 'Turma', caminho: ['turma'] },
    { rotulo: 'Turno', caminho: ['turno'] },
    { rotulo: 'Ano letivo', caminho: ['anoLetivo'] },
    { rotulo: 'Situação da matrícula', caminho: ['situacaoMatricula'] },
  ],
};

// Fora de MODELOS: só a escola usa, para a matrícula na série seguinte.
export const MODELO_CERTIFICADO: ModeloPedido = {
  id: 'certificado',
  nome: 'Matrícula com certificado',
  descricao: 'Confere o Certificado de Conclusão do aluno para a matrícula na série seguinte.',
  tipoCredencial: 'CertificadoConclusao',
  campos: [
    NOME,
    { rotulo: 'CPF', caminho: ['cpf'] },
    { rotulo: 'Data de nascimento', caminho: ['dataNascimento'] },
    { rotulo: 'Número da matrícula', caminho: ['numeroMatricula'] },
    ESCOLA,
    { rotulo: 'Etapa', caminho: ['etapa'] },
    { rotulo: 'Série', caminho: ['serie'] },
    { rotulo: 'Turno', caminho: ['turno'] },
    { rotulo: 'Ano letivo', caminho: ['anoLetivo'] },
    { rotulo: 'Data de conclusão', caminho: ['dataConclusao'] },
  ],
};

// O certificado não tem situação nem validade: pedir campo que a credencial não tem faz o oid4vc recusar (S34).
const camposDeConferencia = (modelo: ModeloPedido) =>
  modelo.tipoCredencial === 'CredencialEscolar'
    ? [['numeroMatricula'], ['situacaoMatricula'], ['validoAte']]
    : [['numeroMatricula']];

export function consultaDcql(modelo: ModeloPedido) {
  return {
    credentials: [
      {
        // O id volta como chave de `claims` em /vp/status; o verificador o usa como o tipo a filtrar (S34).
        id: modelo.tipoCredencial,
        format: 'ldp_vc',
        meta: { type_values: [[modelo.tipoCredencial]] },
        // Além dos campos do modelo, a api precisa de matrícula, situação e validade (S31).
        claims: [...modelo.campos.map((c) => c.caminho), ...camposDeConferencia(modelo).filter((p) => !modelo.campos.some((c) => c.caminho[0] === p[0]))].map(
          (path) => ({ path }),
        ),
      },
    ],
  };
}

function lerCaminho(origem: unknown, caminho: string[]): unknown {
  let atual = origem;
  for (const parte of caminho) {
    if (typeof atual !== 'object' || atual === null) return undefined;
    atual = (atual as Record<string, unknown>)[parte];
  }
  return atual;
}

function idDoEmissor(issuer: unknown): unknown {
  return typeof issuer === 'object' && issuer !== null ? (issuer as { id?: unknown }).id : issuer;
}

export function avaliarApresentacao(p: {
  modelo: ModeloPedido;
  resultado: ResultadoParaAvaliar;
  emissorConfiavel: string;
  agora: Date;
}): Avaliacao {
  const { modelo, resultado, emissorConfiavel, agora } = p;
  const c = resultado.credenciais[0];
  const sujeito = c?.credencial['credentialSubject'];
  const campos = modelo.campos.map((campo) => {
    const v = lerCaminho(sujeito, campo.caminho);
    return { rotulo: campo.rotulo, valor: typeof v === 'string' || typeof v === 'number' ? v : null };
  });
  if (!c) return { decisao: 'recusada', motivos: ['Nenhuma credencial apresentada.'], campos };

  const motivos: string[] = [];
  if (!c.assinaturaValida) motivos.push('Assinatura da credencial inválida.');
  if (c.titularValido !== true) motivos.push('A apresentação não foi feita pelo titular da credencial.');
  if (idDoEmissor(c.credencial['issuer']) !== emissorConfiavel) motivos.push('Emissor não reconhecido.');
  const tipos = c.credencial['type'];
  if (!(Array.isArray(tipos) ? tipos : [tipos]).includes(modelo.tipoCredencial)) {
    motivos.push('Tipo de credencial diferente do pedido.');
  }
  if (c.revogacao?.erro) motivos.push('Não foi possível confirmar que a credencial não foi revogada.');
  else if (!c.revogacao?.valida) motivos.push('Credencial revogada pelo emissor.');
  // O Sunbird não grava validUntil: a validade fica em credentialSubject.validoAte (S21, S31).
  const validoAte = c.credencial['validUntil'] ?? lerCaminho(sujeito, ['validoAte']);
  const vencida = typeof validoAte === 'string' && new Date(validoAte).getTime() < agora.getTime();
  if (!c.validadeOk || vencida) motivos.push('Credencial fora da validade.');
  if (modelo.tipoCredencial === 'CredencialEscolar' && lerCaminho(sujeito, ['situacaoMatricula']) !== 'ATIVA') motivos.push('Matrícula não está ativa.');
  for (const campo of campos) if (campo.valor === null) motivos.push(`Faltou o campo ${campo.rotulo}.`);

  return { decisao: motivos.length === 0 ? 'aceita' : 'recusada', motivos, campos };
}
