import {
  CATEGORIAS,
  CATEGORIA_DE_CELDA,
  ESCENARIOS,
  GRUPOS,
  N_CELDAS,
  N_COMBOS,
  type Dataset,
  type Escenario,
  type SimParams,
} from './types';

/**
 * Parámetros efectivos por entidad × celda para una configuración de focalización demográfica.
 *
 * Reponderación logística interseccional: cada combinación j de (mujer, indígena, joven, discapacidad)
 * recibe un peso de asignación w_j = Π_g OR_g^{d_gj} (producto de razones de momios). Dentro de una celda
 * la composición de beneficiarios es π_j·w_j / Σ π·w, que siempre suma 1: los efectos no se suman
 * linealmente ni pueden rebasar 100 %. El atractivo relativo de la celda es W_c = Σ_j π_j·w_j.
 *
 * Las probabilidades de carencia, renta y transición de la celda se ajustan con la desviación nacional
 * de cada combinación respecto al promedio de la celda (ENIGH 2020), ponderada por esa composición.
 */
export interface EfectivosEstado {
  W: Float64Array; // 12
  pCv: Float64Array; // 12
  pSbv: Float64Array;
  pSalud: Float64Array;
  renta: Float64Array;
  /** G_e = T_e − I por escenario: 12 × 4 (cambio en la distribución de columnas). */
  G: Record<Escenario, Float64Array>;
  /** Proporción de beneficiarios de cada grupo en la celda: 12 × 4. */
  grupo: Float64Array;
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function pesosCombos(ds: Dataset, p: SimParams): Float64Array {
  const w = new Float64Array(N_COMBOS);
  const or = GRUPOS.map((g) => Math.max(1e-6, p.demografia[g] ?? 1));
  for (let j = 0; j < N_COMBOS; j++) {
    let v = 1;
    for (let g = 0; g < 4; g++) if (ds.combo.bits[j * 4 + g]) v *= or[g];
    w[j] = v;
  }
  return w;
}

export function efectivosPorEstado(ds: Dataset, p: SimParams): EfectivosEstado[] {
  const w = pesosCombos(ds, p);
  const cb = ds.combo;
  const comp = new Float64Array(N_COMBOS);
  return ds.estados.map((est) => {
    const W = new Float64Array(N_CELDAS);
    const pCv = new Float64Array(N_CELDAS);
    const pSbv = new Float64Array(N_CELDAS);
    const pSalud = new Float64Array(N_CELDAS);
    const renta = new Float64Array(N_CELDAS);
    const grupo = new Float64Array(N_CELDAS * 4);
    const G = {} as Record<Escenario, Float64Array>;
    for (const e of ESCENARIOS) G[e] = new Float64Array(N_CELDAS * 4);

    for (let c = 0; c < N_CELDAS; c++) {
      let sumPi = 0;
      let sumPiW = 0;
      for (let j = 0; j < N_COMBOS; j++) {
        const pi = est.combo[c * N_COMBOS + j];
        sumPi += pi;
        sumPiW += pi * w[j];
      }
      W[c] = sumPi > 0 ? sumPiW / sumPi : 1;
      for (let j = 0; j < N_COMBOS; j++) {
        comp[j] = sumPiW > 0 ? (est.combo[c * N_COMBOS + j] * w[j]) / sumPiW : 1 / N_COMBOS;
      }

      // Desviaciones nacionales por combinación, ponderadas por la composición de beneficiarios.
      let dCv = 0;
      let dSbv = 0;
      let dSalud = 0;
      let dRenta = 0;
      for (let j = 0; j < N_COMBOS; j++) {
        const k = c * N_COMBOS + j;
        dCv += comp[j] * (cb.pCv[k] - cb.natPCv[c]);
        dSbv += comp[j] * (cb.pSbv[k] - cb.natPSbv[c]);
        dSalud += comp[j] * (cb.pSalud[k] - cb.natPSalud[c]);
        dRenta += comp[j] * (cb.renta[k] - cb.natRenta[c]);
        for (let g = 0; g < 4; g++) grupo[c * 4 + g] += comp[j] * cb.bits[j * 4 + g];
      }
      pCv[c] = clamp01(est.pCv[c] + dCv);
      pSbv[c] = clamp01(est.pSbv[c] + dSbv);
      pSalud[c] = clamp01(est.pSalud[c] + dSalud);
      renta[c] = clamp01(est.renta[c] + dRenta);

      const kOrigen = c % 4;
      for (const e of ESCENARIOS) {
        const t = new Float64Array(4);
        let s = 0;
        for (let d = 0; d < 4; d++) {
          let dev = 0;
          for (let j = 0; j < N_COMBOS; j++) {
            dev += comp[j] * (cb.trans[e][(c * N_COMBOS + j) * 4 + d] - cb.natTrans[e][c * 4 + d]);
          }
          // Eliminar carencias nunca aumenta el número de carencias: destino ≤ origen.
          t[d] = d > kOrigen ? 0 : Math.max(0, est.trans[e][c * 4 + d] + dev);
          s += t[d];
        }
        for (let d = 0; d < 4; d++) {
          const td = s > 0 ? t[d] / s : d === kOrigen ? 1 : 0;
          G[e][c * 4 + d] = td - (d === kOrigen ? 1 : 0);
        }
      }
    }
    return { W, pCv, pSbv, pSalud, renta, G, grupo };
  });
}

/** Pesos de focalización por categoría normalizados a 1 (las 5 categorías CONEVAL). */
export function focalizacionNormalizada(p: SimParams): Float64Array {
  const t = Float64Array.from(CATEGORIAS, (c) => Math.max(0, p.focalizacion[c] ?? 0));
  const s = t.reduce((a, b) => a + b, 0);
  return s > 0 ? t.map((x) => x / s) : Float64Array.from(CATEGORIAS, () => 1 / CATEGORIAS.length);
}

/**
 * Pesos de asignación por celda para un municipio: la categoría q recibe una proporción ∝ τ_q·W̄_q y,
 * dentro de ella, cada celda ∝ masa_c·W_c. Equivale a peso_c = τ_q(c) · masa_c · W_c / masa_q(c).
 */
export function pesosCelda(
  masa: Float64Array,
  W: Float64Array,
  tau: Float64Array,
  out: Float64Array,
): void {
  const masaCat = new Float64Array(CATEGORIAS.length);
  for (let c = 0; c < N_CELDAS; c++) masaCat[CATEGORIA_DE_CELDA[c]] += masa[c];
  for (let c = 0; c < N_CELDAS; c++) {
    const q = CATEGORIA_DE_CELDA[c];
    out[c] = masaCat[q] > 0 ? (tau[q] * masa[c] * W[c]) / masaCat[q] : 0;
  }
}
