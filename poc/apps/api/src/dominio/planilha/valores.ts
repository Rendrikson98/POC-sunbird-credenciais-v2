export const normalizarTexto = (v: string): string =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[\s-]+/g, '_');

// `AAAA-MM-DD` ou `DD/MM/AAAA` de uma data que existe; devolve `AAAA-MM-DD`.
export function data(v: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  const partes = iso ? [iso[1], iso[2], iso[3]] : br ? [br[3], br[2], br[1]] : null;
  if (!partes) return null;
  const [a, m, d] = partes.map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${String(a).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function anoLetivo(v: string): number | null {
  if (!/^\d{4}$/.test(v)) return null;
  const n = Number(v);
  return n >= 2000 && n <= 2100 ? n : null;
}

// Número com ponto ou vírgula decimal (`7,5`, `7.5`, `-1`); `null` se não for número.
export function numero(v: string): number | null {
  return /^-?\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.trim().replace(',', '.')) : null;
}

// Uma casa decimal; o epsilon evita 7,85 virar 7,8 por ponto flutuante.
export const arredondar1 = (n: number): number => Math.round(n * 10 + 1e-9) / 10;
