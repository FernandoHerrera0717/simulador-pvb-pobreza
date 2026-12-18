const nf = (d: number) =>
  new Intl.NumberFormat('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d });
const nf0 = nf(0);
const nf1 = nf(1);
const nf2 = nf(2);

export const fmtInt = (n: number): string => nf0.format(Math.round(n));

/** Entero con signo explícito (+1,234 / −1,234). */
export const fmtSigned = (n: number): string => {
  const r = Math.round(n);
  if (r === 0) return '0';
  return (r > 0 ? '+' : '−') + nf0.format(Math.abs(r));
};

/** Proporción (0–1) como porcentaje. */
export const fmtPct = (x: number, d = 1): string => `${nf(d).format(x * 100)} %`;

/** Puntos porcentuales con signo; cambia de precisión para cambios muy pequeños. */
export const fmtPp = (pp: number, d?: number): string => {
  const a = Math.abs(pp);
  const dec = d ?? (a === 0 ? 1 : a < 0.01 ? 3 : a < 0.1 ? 2 : 1);
  const s = nf(dec).format(a);
  if (Number(s.replace(/[^\d]/g, '')) === 0) return `0 pp`;
  return `${pp > 0 ? '+' : '−'}${s} pp`;
};

/** Pesos mexicanos en notación compacta (mdp = millones de pesos). */
export const fmtMxn = (n: number): string => {
  const a = Math.abs(n);
  if (a >= 1e9) return `$${nf1.format(n / 1e9)} mil mdp`;
  if (a >= 1e6) return `$${nf1.format(n / 1e6)} mdp`;
  return `$${nf0.format(n)}`;
};

export const fmtDec = (x: number, d = 1): string => (d === 2 ? nf2 : d === 1 ? nf1 : nf(d)).format(x);

export const fmtFecha = (iso: string | null | undefined): string => {
  if (!iso) return 's/f';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
};

/** Quita acentos y pasa a minúsculas para búsquedas. */
export const normaliza = (s: string): string =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
