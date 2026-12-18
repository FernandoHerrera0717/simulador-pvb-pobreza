import {
  ESCENARIOS,
  GRUPOS,
  INDICADORES,
  N_CELDAS,
  N_COMBOS,
  type Dataset,
  type EnighJSON,
  type Escenario,
  type Indicador,
  type MetadataJSON,
  type MunicipiosJSON,
  type ParamsCeldaJSON,
  type ParamsCombo,
  type ParamsEstado,
} from './types';

const f64 = (a: ArrayLike<number | null>): Float64Array =>
  Float64Array.from(a as ArrayLike<number>, (v) => (v == null || !Number.isFinite(v) ? 0 : v));

const plano = (m: number[][]): Float64Array => f64(m.flat());

function paramsEstado(p: ParamsCeldaJSON): ParamsEstado {
  const trans = {} as Record<Escenario, Float64Array>;
  for (const e of ESCENARIOS) trans[e] = plano(p.trans[e]);
  return {
    combo: plano(p.combo),
    pCv: f64(p.p_car[3]),
    pSbv: f64(p.p_car[4]),
    pSalud: f64(p.p_car[1]),
    renta: f64(p.renta),
    trans,
    brechaE: f64(p.brecha.E),
    brechaM: f64(p.brecha.M),
  };
}

/** Convierte los JSON estáticos en arreglos tipados listos para el motor. */
export function construirDataset(
  mun: MunicipiosJSON,
  enigh: EnighJSON,
  meta: Pick<MetadataJSON, 'entidades'>,
): Dataset {
  const c = mun.columnas;
  const n = mun.n;
  const entidades = Array.from({ length: 32 }, (_, i) => {
    const cve = String(i + 1).padStart(2, '0');
    return { cve, nombre: meta.entidades[cve] ?? cve };
  });

  const base = {} as Record<Indicador, Float64Array>;
  for (const ind of INDICADORES) base[ind] = f64(c[ind]);

  const matriz = new Float64Array(n * N_CELDAS);
  c.matriz.forEach((fila, i) => {
    let s = 0;
    for (let k = 0; k < N_CELDAS; k++) s += Math.max(0, fila[k] ?? 0);
    for (let k = 0; k < N_CELDAS; k++) matriz[i * N_CELDAS + k] = s > 0 ? Math.max(0, fila[k] ?? 0) / s : 0;
  });

  const estados = entidades.map(({ cve }) => paramsEstado(enigh.estados[cve] ?? enigh.nacional));

  const cn = enigh.combo_nacional;
  const natTrans = {} as Record<Escenario, Float64Array>;
  const comboTrans = {} as Record<Escenario, Float64Array>;
  for (const e of ESCENARIOS) {
    natTrans[e] = plano(enigh.nacional.trans[e]);
    comboTrans[e] = f64(cn.trans[e].flat(2));
  }
  const bits = new Uint8Array(N_COMBOS * 4);
  enigh.combos.forEach((b, j) => b.forEach((v, g) => (bits[j * 4 + g] = v)));
  const combo: ParamsCombo = {
    pCv: plano(cn.p_cv),
    pSbv: plano(cn.p_sbv),
    pSalud: plano(cn.p_salud),
    renta: plano(cn.renta),
    trans: comboTrans,
    natPCv: f64(enigh.nacional.p_car[3]),
    natPSbv: f64(enigh.nacional.p_car[4]),
    natPSalud: f64(enigh.nacional.p_car[1]),
    natRenta: f64(enigh.nacional.renta),
    natTrans,
    bits,
  };

  return {
    n,
    cvegeo: c.cvegeo,
    municipio: c.municipio,
    cveEnt: c.cve_ent,
    ent: Uint8Array.from(c.cve_ent, (e) => Number(e) - 1),
    pob: f64(c.pob),
    hogares: f64(c.hogares),
    tamHog: f64(c.tam_hog),
    metaPvb: f64(c.meta_pvb),
    metaImputada: Uint8Array.from(c.meta_imputada),
    metaDemo: c.meta_demo ? Uint8Array.from(c.meta_demo) : new Uint8Array(n),
    base,
    pctIndigena: f64(c.pct_indigena),
    pctDiscapacidad: f64(c.pct_discapacidad),
    pctJefa: f64(c.pct_jefa),
    matriz,
    fCv: f64(c.f_cv),
    fSbv: f64(c.f_sbv),
    fSalud: f64(c.f_salud),
    estados,
    combo,
    entidades,
    prevalenciaGrupos: Object.fromEntries(
      GRUPOS.map((g) => [g, enigh.prevalencia_grupos?.[g] ?? 0]),
    ) as Dataset['prevalenciaGrupos'],
  };
}
