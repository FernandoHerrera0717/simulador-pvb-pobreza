/** Paleta institucional y rampas del coroplético. */
export const C = {
  ink: '#161a1d',
  gray: '#98989A',
  guinda: '#9b2247',
  guindaDark: '#611232',
  verde: '#1e5b4f',
  verdeDark: '#002f2a',
  oro: '#a57f2c',
  arena: '#e6d194',
  paper: '#f7f7f5',
  sinDato: '#e9e9e6',
} as const;

export const RAMPA_POBREZA = ['#f6eed4', '#e6d194', '#a57f2c', '#9b2247', '#611232'] as const;
export const RAMPA_META = ['#e7efec', '#9ec0b7', '#1e5b4f', '#002f2a'] as const;

/** Clase (0..breaks.length) de un valor según cortes ascendentes. */
export function clase(v: number, cortes: readonly number[]): number {
  let k = 0;
  while (k < cortes.length && v >= cortes[k]) k++;
  return k;
}

/** Redondeo «bonito» para cortes de leyenda. */
export function redondeaBonito(x: number): number {
  if (x <= 0) return 0;
  const e = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / e;
  const n = m < 1.5 ? 1 : m < 2.25 ? 2 : m < 3.5 ? 2.5 : m < 7.5 ? 5 : 10;
  return n * e;
}

/** Cortes por cuantiles de valores positivos (para capas de reducción). */
export function cortesCuantiles(valores: number[], n: number): number[] {
  const pos = valores.filter((v) => v > 0).sort((a, b) => a - b);
  if (pos.length < n) return Array.from({ length: n - 1 }, (_, i) => (i + 1) * (pos.at(-1) ?? 1) / n);
  const cortes: number[] = [];
  for (let k = 1; k < n; k++) {
    const c = redondeaBonito(pos[Math.floor((pos.length * k) / n)]);
    if (!cortes.length || c > cortes[cortes.length - 1]) cortes.push(c);
  }
  return cortes;
}
