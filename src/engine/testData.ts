/** Utilidades de prueba: cargan los JSON reales de public/data y construyen municipios sintéticos. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { construirDataset } from './dataset';
import type { Dataset, EnighJSON, MetadataJSON, MunicipiosJSON } from './types';

const leer = <T>(f: string): T =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../public/data/${f}`, import.meta.url)), 'utf-8')) as T;

let cache: { mun: MunicipiosJSON; enigh: EnighJSON; meta: MetadataJSON } | null = null;

export function jsonReales() {
  cache ??= {
    mun: leer<MunicipiosJSON>('municipios.json'),
    enigh: leer<EnighJSON>('enigh_params.json'),
    meta: leer<MetadataJSON>('metadata.json'),
  };
  return cache;
}

export function datasetReal(): Dataset {
  const { mun, enigh, meta } = jsonReales();
  return construirDataset(mun, enigh, meta);
}

/**
 * Un municipio sintético (entidad 01) con toda su población en las celdas indicadas.
 * Los indicadores base se derivan de la matriz para que «después − antes» sea solo el efecto.
 */
export function datasetUnMunicipio(
  celdas: Record<number, number>,
  opts: { pob?: number; meta?: number; calidad?: number; servicios?: number } = {},
): Dataset {
  const { enigh, meta } = jsonReales();
  const m = new Array(12).fill(0);
  let s = 0;
  for (const v of Object.values(celdas)) s += v;
  for (const [c, v] of Object.entries(celdas)) m[Number(c)] = v / s;
  const g = (c: number) => m[c];
  const pob = opts.pob ?? 100_000;
  const extrema = g(3);
  const moderada = g(1) + g(2) + g(5) + g(6) + g(7);
  const col = {
    cvegeo: ['01999'],
    cve_ent: ['01'],
    municipio: ['Sintético'],
    pob: [pob],
    hogares: [Math.round(pob / 4)],
    tam_hog: [4],
    meta_pvb: [opts.meta ?? 1_000],
    meta_imputada: [0],
    imputado_coneval: [0],
    f_cv: [1],
    f_sbv: [1],
    f_salud: [1],
    matriz: [m],
    pobreza: [extrema + moderada],
    extrema: [extrema],
    moderada: [moderada],
    vul_car: [g(9) + g(10) + g(11)],
    vul_ing: [g(0) + g(4)],
    no_pobre: [g(8)],
    rezago_edu: [0.2],
    salud: [0.3],
    seg_social: [0.5],
    calidad_viv: [opts.calidad ?? 0.3],
    servicios_viv: [opts.servicios ?? 0.3],
    alimentacion: [0.2],
    plpi: [m.slice(0, 8).reduce((a, b) => a + b, 0)],
    plpe: [m.slice(0, 4).reduce((a, b) => a + b, 0)],
    tres_mas: [g(3) + g(7) + g(11)],
    al_menos_1: [1 - g(0) - g(4) - g(8)],
    car_prom_pobreza: [2],
    pct_indigena: [0.1],
    pct_discapacidad: [0.05],
    pct_jefa: [0.3],
  };
  const mun = { n: 1, celdas: [], carencias: [], columnas: col } as unknown as MunicipiosJSON;
  return construirDataset(mun, enigh, meta);
}
