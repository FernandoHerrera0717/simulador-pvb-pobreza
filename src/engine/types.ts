/**
 * Tipos del motor de microsimulación PVB → pobreza multidimensional.
 *
 * Matriz de 12 celdas por municipio (proporción de la población):
 *   fila de ingreso r ∈ {0: < LPEI, 1: LPEI–LPI, 2: ≥ LPI} × columna de carencias k ∈ {0, 1, 2, 3+}
 *   índice de celda = r * 4 + k
 *
 * Categorías CONEVAL sobre la matriz:
 *   pobreza extrema        = {E3}
 *   pobreza moderada       = {E1, E2, M1, M2, M3}
 *   vulnerable carencias   = {A1, A2, A3}
 *   vulnerable ingresos    = {E0, M0}
 *   no pobre no vulnerable = {A0}
 */

export const N_CELDAS = 12;
export const N_COMBOS = 16;
export const N_GRID = 26; // brecha de ingreso: 0.00, 0.01, …, 0.25 de la LPI

export const ESCENARIOS = ['cv', 'cv_sbv', 'cv_salud', 'cv_sbv_salud'] as const;
export type Escenario = (typeof ESCENARIOS)[number];

export const GRUPOS = ['mujer', 'indigena', 'joven', 'discapacidad'] as const;
export type Grupo = (typeof GRUPOS)[number];

export const CATEGORIAS = ['extrema', 'moderada', 'vul_car', 'vul_ing', 'no_pobre'] as const;
export type Categoria = (typeof CATEGORIAS)[number];

/** Celdas que componen cada categoría CONEVAL. */
export const CELDAS_CATEGORIA: Record<Categoria, readonly number[]> = {
  extrema: [3],
  moderada: [1, 2, 5, 6, 7],
  vul_car: [9, 10, 11],
  vul_ing: [0, 4],
  no_pobre: [8],
};

/** Categoría de cada celda (índice en CATEGORIAS). */
export const CATEGORIA_DE_CELDA: readonly number[] = (() => {
  const out = new Array<number>(N_CELDAS).fill(-1);
  CATEGORIAS.forEach((cat, q) => CELDAS_CATEGORIA[cat].forEach((c) => (out[c] = q)));
  return out;
})();

export const CARENCIAS = [
  'rezago_edu',
  'salud',
  'seg_social',
  'calidad_viv',
  'servicios_viv',
  'alimentacion',
] as const;
export type Carencia = (typeof CARENCIAS)[number];

/** Indicadores (proporciones de población) que reporta el simulador antes y después. */
export const INDICADORES = [
  'pobreza',
  'extrema',
  'moderada',
  'vul_car',
  'vul_ing',
  'no_pobre',
  ...CARENCIAS,
  'plpi',
  'plpe',
] as const;
export type Indicador = (typeof INDICADORES)[number];

export type CriterioPriorizacion = 'meta' | 'calidad' | 'servicios' | 'extrema' | 'indigena';
export type Modo = 'meta' | 'presupuesto';

/* ------------------------------------------------------------------------ */
/* JSON de public/data                                                       */
/* ------------------------------------------------------------------------ */

export interface MunicipiosJSON {
  n: number;
  celdas: string[];
  carencias: string[];
  columnas: {
    cvegeo: string[];
    cve_ent: string[];
    municipio: string[];
    pob: number[];
    hogares: number[];
    tam_hog: number[];
    meta_pvb: number[];
    meta_imputada: number[];
    /** 1 = meta demostrativa (la entidad aún no tiene metas oficiales importadas). */
    meta_demo?: number[];
    imputado_coneval: number[];
    f_cv: number[];
    f_sbv: number[];
    f_salud: number[];
    matriz: number[][];
    pct_indigena: number[];
    pct_discapacidad: number[];
    pct_jefa: number[];
    tres_mas: number[];
    al_menos_1: number[];
    car_prom_pobreza: (number | null)[];
  } & Record<Indicador, number[]>;
}

export interface ParamsCeldaJSON {
  matriz: number[];
  tam_hog: number[];
  p_car: number[][]; // [carencia][celda]
  renta: number[];
  combo: number[][]; // [celda][combo]
  trans: Record<Escenario, number[][]>; // [celda][col destino]
  brecha: { E: number[]; M: number[] };
}

export interface EnighJSON {
  anio: number;
  combos: number[][]; // [combo][grupo] bits
  grid_eps: number[];
  lineas_2020: Record<string, number>;
  prevalencia_grupos: Record<Grupo, number>;
  logit: Record<'pobreza' | 'extrema', Record<Grupo, { coef: number; odds_ratio: number }>> | null;
  nacional: ParamsCeldaJSON;
  estados: Record<string, ParamsCeldaJSON>;
  combo_nacional: {
    p_cv: number[][]; // [celda][combo]
    p_sbv: number[][];
    p_salud: number[][];
    renta: number[][];
    trans: Record<Escenario, number[][][]>; // [celda][combo][col]
  };
}

export interface MetadataJSON {
  titulo: string;
  generado: string;
  is_synthetic_demo: boolean;
  fuentes_estado: Record<string, 'oficial' | 'parcial' | 'demo'>;
  anio_base_coneval: number;
  anio_enigh: number;
  pvb: {
    fecha_corte: string | null;
    fuente_url: string | null;
    definicion: string;
    meta_total: number;
    municipios_con_meta: number;
    municipios_meta_imputada: number;
    cvegeo_no_empatados: string[];
    metas_estatales_publicadas: Record<string, number> | null;
    entidades_oficiales?: string[];
    meta_oficial_total?: number;
  };
  cobertura: { municipios: number; municipios_coneval_imputados: string[] };
  entidades: Record<string, string>;
  fuentes: { nombre: string; url: string | null }[];
}

/* ------------------------------------------------------------------------ */
/* Estructuras internas (arreglos tipados)                                   */
/* ------------------------------------------------------------------------ */

/** Parámetros de una entidad por celda (planos, [celda * ancho + x]). */
export interface ParamsEstado {
  combo: Float64Array; // 12 × 16
  pCv: Float64Array; // 12
  pSbv: Float64Array;
  pSalud: Float64Array;
  renta: Float64Array; // 12
  trans: Record<Escenario, Float64Array>; // 12 × 4
  brechaE: Float64Array; // 26
  brechaM: Float64Array; // 26
}

/** Parámetros nacionales por combinación de grupos (para desviaciones interseccionales). */
export interface ParamsCombo {
  pCv: Float64Array; // 12 × 16
  pSbv: Float64Array;
  pSalud: Float64Array;
  renta: Float64Array;
  trans: Record<Escenario, Float64Array>; // 12 × 16 × 4
  /** Valores nacionales promedio por celda (línea base de las desviaciones). */
  natPCv: Float64Array; // 12
  natPSbv: Float64Array;
  natPSalud: Float64Array;
  natRenta: Float64Array;
  natTrans: Record<Escenario, Float64Array>; // 12 × 4
  /** Bits de grupo por combinación: combos[j * 4 + g]. */
  bits: Uint8Array;
}

export interface Dataset {
  n: number;
  cvegeo: string[];
  municipio: string[];
  cveEnt: string[];
  /** Índice de entidad 0..31. */
  ent: Uint8Array;
  pob: Float64Array;
  hogares: Float64Array;
  tamHog: Float64Array;
  metaPvb: Float64Array;
  metaImputada: Uint8Array;
  metaDemo: Uint8Array;
  /** Indicadores base (proporciones). */
  base: Record<Indicador, Float64Array>;
  pctIndigena: Float64Array;
  pctDiscapacidad: Float64Array;
  pctJefa: Float64Array;
  /** Matriz base n × 12 (proporciones). */
  matriz: Float64Array;
  fCv: Float64Array;
  fSbv: Float64Array;
  fSalud: Float64Array;
  estados: ParamsEstado[]; // 32
  combo: ParamsCombo;
  entidades: { cve: string; nombre: string }[];
  prevalenciaGrupos: Record<Grupo, number>;
}

/* ------------------------------------------------------------------------ */
/* Parámetros de simulación                                                  */
/* ------------------------------------------------------------------------ */

export interface SimParams {
  modo: Modo;
  /** Presupuesto total en MXN (modo presupuesto). */
  presupuesto: number;
  /** Costo unitario de una vivienda nueva (MXN). */
  costoUnitario: number;
  /** Costo unitario de un mejoramiento/ampliación (MXN). */
  costoMejoramiento: number;
  /** Proporción de vivienda nueva (0–1); el resto es mejoramiento/ampliación. */
  pctNueva: number;
  criterio: CriterioPriorizacion;
  /** Tope de asignación municipal al rezago habitacional (modo presupuesto). */
  topeRezago: boolean;
  /** Pesos relativos de focalización por categoría (se normalizan a 100 %). */
  focalizacion: Record<Categoria, number>;
  /** Razón de momios de asignación por grupo (1 = sin prioridad). */
  demografia: Record<Grupo, number>;
  /** Cobertura simultánea de servicios básicos en vivienda nueva (0–1). */
  coberturaServicios: number;
  /** Ahorro en renta / ingreso disponible como fracción de la LPI (0–0.25). */
  elasticidadIngreso: number;
  /** Aplicar el ahorro solo a hogares que rentaban (true) o a todos los de vivienda nueva. */
  soloRenta: boolean;
  /** Probabilidad adicional de resolver la carencia de salud (efecto indirecto; 0 = apagado). */
  multiplicadorSalud: number;
  /** Probabilidad de que un mejoramiento resuelva la carencia de calidad y espacios. */
  efectividadMejoramiento: number;
  /** Personas por vivienda; null = promedio municipal del Censo 2020. */
  tamHogar: number | null;
  /** Fracción máxima de una celda que puede recibir el programa. */
  capCelda: number;
}

/* ------------------------------------------------------------------------ */
/* Resultados                                                                */
/* ------------------------------------------------------------------------ */

export interface Agregado {
  pob: number;
  meta: number;
  viviendas: number;
  costo: number;
  beneficiarios: number;
  /** Personas antes y después por indicador. */
  antes: Record<Indicador, number>;
  despues: Record<Indicador, number>;
}

export interface SimResult {
  params: SimParams;
  /** Viviendas asignadas por municipio. */
  viviendas: Float64Array;
  /** Personas beneficiarias por municipio. */
  beneficiarios: Float64Array;
  /** Costo fiscal por municipio (MXN). */
  costo: Float64Array;
  /** Matriz después n × 12 (proporciones). */
  matriz: Float64Array;
  /** Indicadores después (proporciones). */
  despues: Record<Indicador, Float64Array>;
  nacional: Agregado;
  estados: Agregado[]; // 32
  /** Composición de beneficiarios por grupo (proporción nacional). */
  beneficiariosGrupo: Record<Grupo, number>;
  /** Viviendas financiables que no pudieron asignarse por topes. */
  viviendasNoColocadas: number;
  /** Viviendas financiables (presupuesto / costo promedio) o meta total. */
  viviendasObjetivo: number;
  costoPromedio: number;
  tiempoMs: number;
}
