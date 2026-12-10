import { normalizarTexto } from './valores.js';

export interface LinhaCsv {
  numero: number;
  valores: Record<string, string>;
}

interface Registro {
  numero: number; // linha do arquivo onde o registro começa
  campos: string[];
}

// Separa o texto em registros, respeitando aspas (`"a;b"`, `""`) e quebras dentro delas.
function lerCampos(texto: string, sep: string): Registro[] {
  const registros: Registro[] = [];
  let linha: string[] = [];
  let campo = '';
  let aspas = false;
  let atual = 1;
  let inicio = 1;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '\r' && texto[i + 1] === '\n') continue; // \r\n conta como uma quebra, no \n
    const quebra = c === '\n' || c === '\r';
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') aspas = false;
      else campo += quebra ? '\n' : c;
    } else if (c === '"') {
      aspas = true;
    } else if (c === sep) {
      linha.push(campo);
      campo = '';
    } else if (quebra) {
      linha.push(campo);
      registros.push({ numero: inicio, campos: linha });
      campo = '';
      linha = [];
      inicio = atual + 1;
    } else {
      campo += c;
    }
    if (quebra) atual++;
  }
  if (campo !== '' || linha.length) {
    linha.push(campo);
    registros.push({ numero: inicio, campos: linha });
  }
  return registros;
}

export function lerCsv(texto: string): { colunas: string[]; linhas: LinhaCsv[] } | { erro: string } {
  const t = texto.replace(/^\uFEFF/, '');
  const primeira = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (primeira.match(/;/g) ?? []).length > (primeira.match(/,/g) ?? []).length ? ';' : ',';
  const [cabecalho, ...resto] = lerCampos(t, sep).filter((r) => r.campos.some((x) => x.trim() !== ''));
  if (!cabecalho) return { erro: 'O arquivo está vazio.' };
  const colunas = cabecalho.campos.map(normalizarTexto);
  const linhas = resto.map(({ numero, campos }) => ({
    numero,
    valores: Object.fromEntries(colunas.map((c, k) => [c, (campos[k] ?? '').trim()])),
  }));
  return { colunas, linhas };
}

export const colunasFaltando = (esperadas: readonly string[], colunas: readonly string[]): string[] =>
  esperadas.filter((c) => !colunas.includes(c));
