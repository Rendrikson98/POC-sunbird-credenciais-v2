// Catálogo fixo da rede (somente leitura). Escola `UF-MUN-NN`; turma `etapa+série+letra-turno`,
// única dentro da escola. As planilhas só informam escola e turma: o resto sai daqui.

export type EtapaCod = 'EF' | 'EM';
export type TurnoCod = 'M' | 'T' | 'N' | 'I';

export interface Estado { cod: string; nome: string }
export interface Municipio { cod: string; nome: string; uf: string }
export interface Escola { cod: string; nome: string; municipio: string; uf: string; etapas: EtapaCod[] }
export interface Turma {
  cod: string;
  escola: string;
  etapa: EtapaCod;
  serie: number;
  serieNome: string;
  letra: string;
  turno: TurnoCod;
  turnoNome: string;
  nome: string;
}
export interface ContextoTurma {
  escola: string; escolaCod: string;
  municipio: string; municipioCod: string;
  estado: string; uf: string;
  etapa: string; etapaCod: EtapaCod;
  serie: string; serieNum: number;
  turma: string; turmaCod: string;
  turno: string; turnoCod: TurnoCod;
}
export interface Catalogo {
  estados: Estado[];
  municipios: Municipio[];
  escolas: Escola[];
  turmas: Turma[];
  etapas: { cod: EtapaCod; nome: string; series: { numero: number; nome: string }[] }[];
  turnos: { cod: TurnoCod; nome: string }[];
  disciplinas: Record<EtapaCod, string[]>;
}

const ETAPAS: Record<EtapaCod, { cod: EtapaCod; nome: string; series: number[]; rotulo: (n: number) => string }> = {
  EF: { cod: 'EF', nome: 'Ensino Fundamental', series: [1, 2, 3, 4, 5, 6, 7, 8, 9], rotulo: (n) => `${n}º ano` },
  EM: { cod: 'EM', nome: 'Ensino Médio', series: [1, 2, 3], rotulo: (n) => `${n}ª série` },
};

const TURNOS: Record<TurnoCod, string> = { M: 'Manhã', T: 'Tarde', N: 'Noite', I: 'Integral' };

// Ordem de exibição do histórico.
const DISCIPLINAS: Record<EtapaCod, string[]> = {
  EF: ['Língua Portuguesa', 'Matemática', 'Ciências', 'História', 'Geografia', 'Arte', 'Educação Física', 'Língua Inglesa'],
  EM: ['Língua Portuguesa', 'Matemática', 'Biologia', 'Física', 'Química', 'História', 'Geografia', 'Arte', 'Educação Física', 'Língua Inglesa', 'Filosofia', 'Sociologia'],
};

const ESTADOS: Estado[] = [
  { cod: 'AL', nome: 'Alagoas' },
  { cod: 'PE', nome: 'Pernambuco' },
  { cod: 'SP', nome: 'São Paulo' },
];

const MUNICIPIOS: Municipio[] = [
  { cod: 'AL-MCZ', nome: 'Maceió', uf: 'AL' },
  { cod: 'AL-ARA', nome: 'Arapiraca', uf: 'AL' },
  { cod: 'PE-REC', nome: 'Recife', uf: 'PE' },
  { cod: 'PE-OLI', nome: 'Olinda', uf: 'PE' },
  { cod: 'SP-SAO', nome: 'São Paulo', uf: 'SP' },
  { cod: 'SP-CAM', nome: 'Campinas', uf: 'SP' },
];

// Só Fundamental, só Médio e as duas etapas, espalhados pelos municípios (três em Maceió).
const ESCOLAS_DEF: [string, string, string, EtapaCod[]][] = [
  ['AL-MCZ-01', 'Escola Municipal Jaraguá', 'AL-MCZ', ['EF']],
  ['AL-MCZ-02', 'Escola Estadual Pajuçara', 'AL-MCZ', ['EM']],
  ['AL-MCZ-03', 'Escola Municipal Monteiro Lobato', 'AL-MCZ', ['EF', 'EM']],
  ['AL-ARA-01', 'Escola Estadual Agreste Verde', 'AL-ARA', ['EF', 'EM']],
  ['AL-ARA-02', 'Escola Municipal Rio Coruripe', 'AL-ARA', ['EF']],
  ['PE-REC-01', 'Escola Estadual Capibaribe', 'PE-REC', ['EF', 'EM']],
  ['PE-REC-02', 'Escola Estadual Boa Viagem', 'PE-REC', ['EM']],
  ['PE-OLI-01', 'Escola Municipal Sítio Histórico', 'PE-OLI', ['EF']],
  ['PE-OLI-02', 'Escola Estadual Carmo', 'PE-OLI', ['EF', 'EM']],
  ['SP-SAO-01', 'Escola Estadual Paulista', 'SP-SAO', ['EF', 'EM']],
  ['SP-SAO-02', 'Escola Estadual Ipiranga', 'SP-SAO', ['EM']],
  ['SP-CAM-01', 'Escola Municipal Barão Geraldo', 'SP-CAM', ['EF']],
  ['SP-CAM-02', 'Escola Estadual Taquaral', 'SP-CAM', ['EF', 'EM']],
];

function turmasDaEscola(escola: Escola): Turma[] {
  const out: Turma[] = [];
  for (const etapa of escola.etapas) {
    const grade: [string, TurnoCod][] =
      etapa === 'EF' ? [['A', 'M'], ['B', 'T']] : [['A', 'M'], ['B', 'N'], ['C', 'I']];
    for (const serie of ETAPAS[etapa].series) {
      for (const [letra, turno] of grade) {
        const serieNome = ETAPAS[etapa].rotulo(serie);
        out.push({
          cod: `${etapa}${serie}${letra}-${turno}`,
          escola: escola.cod,
          etapa,
          serie,
          serieNome,
          letra,
          turno,
          turnoNome: TURNOS[turno],
          nome: `${serieNome} ${letra} (${TURNOS[turno].toLowerCase()})`,
        });
      }
    }
  }
  return out;
}

const escolas: Escola[] = ESCOLAS_DEF.map(([cod, nome, municipio, etapas]) => ({
  cod,
  nome,
  municipio,
  uf: MUNICIPIOS.find((m) => m.cod === municipio)!.uf,
  etapas,
}));
const turmas = escolas.flatMap(turmasDaEscola);

const porEscola = new Map(escolas.map((e) => [e.cod, e]));
const porTurma = new Map(turmas.map((t) => [`${t.escola}|${t.cod}`, t]));
const chave = (v: string) => v.trim().toUpperCase();

export const escolaPorCodigo = (cod: string): Escola | null => porEscola.get(chave(cod)) ?? null;

export const turmaDe = (escola: string, turma: string): Turma | null =>
  porTurma.get(`${chave(escola)}|${chave(turma)}`) ?? null;

export function contextoDaTurma(escolaCod: string, turmaCod: string): ContextoTurma | null {
  const turma = turmaDe(escolaCod, turmaCod);
  if (!turma) return null;
  const escola = porEscola.get(turma.escola)!;
  const municipio = MUNICIPIOS.find((m) => m.cod === escola.municipio)!;
  const estado = ESTADOS.find((e) => e.cod === escola.uf)!;
  return {
    escola: escola.nome, escolaCod: escola.cod,
    municipio: municipio.nome, municipioCod: municipio.cod,
    estado: estado.nome, uf: estado.cod,
    etapa: ETAPAS[turma.etapa].nome, etapaCod: turma.etapa,
    serie: turma.serieNome, serieNum: turma.serie,
    turma: turma.nome, turmaCod: turma.cod,
    turno: turma.turnoNome, turnoCod: turma.turno,
  };
}

/** EF 1→…→9, EF 9 → EM 1; EM 3 (ou série inexistente) → null. */
export function serieSeguinte(etapa: EtapaCod, serie: number): { etapa: EtapaCod; serie: number } | null {
  const series = ETAPAS[etapa].series;
  if (!series.includes(serie)) return null;
  if (serie < series[series.length - 1]!) return { etapa, serie: serie + 1 };
  return etapa === 'EF' ? { etapa: 'EM', serie: 1 } : null;
}

export const disciplinasDa = (etapa: EtapaCod): string[] => DISCIPLINAS[etapa];

export function catalogo(): Catalogo {
  return {
    estados: ESTADOS,
    municipios: MUNICIPIOS,
    escolas,
    turmas,
    etapas: Object.values(ETAPAS).map((e) => ({
      cod: e.cod,
      nome: e.nome,
      series: e.series.map((numero) => ({ numero, nome: e.rotulo(numero) })),
    })),
    turnos: (Object.entries(TURNOS) as [TurnoCod, string][]).map(([cod, nome]) => ({ cod, nome })),
    disciplinas: DISCIPLINAS,
  };
}
