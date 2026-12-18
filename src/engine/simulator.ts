/**
 * Motor de microsimulación calibrada: Programa de Vivienda para el Bienestar → pobreza multidimensional.
 *
 * Para cada municipio i:
 *  1. Viviendas V_i (meta oficial o presupuesto repartido por priorización) → beneficiarios
 *     P_i = V_i · h_i (personas por vivienda).
 *  2. Focalización: P_i se reparte entre las 12 celdas (ingreso × carencias) con pesos
 *     τ_q(c)·masa_c·W_c/masa_q(c) y tope capCelda·masa_c («water-filling»).
 *  3. Transición de carencias de cada beneficiario (columna k → k'), mezcla de escenarios:
 *       vivienda nueva (a):   elimina calidad y espacios; servicios básicos con prob. s;
 *       mejoramiento (1 − a): elimina calidad y espacios con prob. e_mej;
 *       efecto indirecto:     elimina carencia de salud con prob. m.
 *     D = I + Σ_e ω_e · f_e · (T_e − I), con T_e estimadas en ENIGH 2020 y f_e la calibración municipal.
 *  4. Transición de ingreso (fila r → r + 1): fracción q = a · renta_c · F_r(ε), donde F_r es la
 *     proporción de la fila que está a menos de ε·LPI de la siguiente línea.
 *  5. Nueva matriz → categorías CONEVAL; las carencias específicas se reducen por los beneficiarios
 *     que las tenían y las resolvieron.
 */
import { asignarViviendas, waterfill } from './allocation';
import { costoPromedio } from './scenarios';
import { efectivosPorEstado, focalizacionNormalizada, pesosCelda } from './targeting';
import {
  ESCENARIOS,
  GRUPOS,
  INDICADORES,
  N_CELDAS,
  N_GRID,
  type Agregado,
  type Dataset,
  type Escenario,
  type Grupo,
  type Indicador,
  type SimParams,
  type SimResult,
} from './types';

const ahora = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Interpolación lineal en la malla 0.00–0.25 de la brecha de ingreso. */
export function interpolarBrecha(grid: Float64Array, eps: number): number {
  if (eps <= 0) return 0;
  const x = Math.min(eps, 0.25) * 100;
  const i = Math.min(Math.floor(x), N_GRID - 2);
  const t = x - i;
  return grid[i] * (1 - t) + grid[i + 1] * t;
}

/** Indicadores CONEVAL a partir de una matriz de 12 celdas (proporciones). */
export function categoriasDeMatriz(m: ArrayLike<number>, off = 0) {
  const g = (c: number) => m[off + c];
  const extrema = g(3);
  const moderada = g(1) + g(2) + g(5) + g(6) + g(7);
  return {
    extrema,
    moderada,
    pobreza: extrema + moderada,
    vul_car: g(9) + g(10) + g(11),
    vul_ing: g(0) + g(4),
    no_pobre: g(8),
    plpe: g(0) + g(1) + g(2) + g(3),
    plpi: g(0) + g(1) + g(2) + g(3) + g(4) + g(5) + g(6) + g(7),
  };
}

function agregadoVacio(): Agregado {
  const z = () => Object.fromEntries(INDICADORES.map((k) => [k, 0])) as Record<Indicador, number>;
  return { pob: 0, meta: 0, viviendas: 0, costo: 0, beneficiarios: 0, antes: z(), despues: z() };
}

/** Pesos de mezcla de escenarios de transición (sin calibración municipal). */
function pesosEscenarios(p: SimParams): Record<Escenario, number> {
  const a = Math.min(1, Math.max(0, p.pctNueva));
  const s = Math.min(1, Math.max(0, p.coberturaServicios));
  const m = Math.min(1, Math.max(0, p.multiplicadorSalud));
  const e = Math.min(1, Math.max(0, p.efectividadMejoramiento));
  return {
    cv: a * (1 - s) * (1 - m) + (1 - a) * e * (1 - m),
    cv_sbv: a * s * (1 - m),
    cv_salud: a * (1 - s) * m + (1 - a) * e * m,
    cv_sbv_salud: a * s * m,
  };
}

export function simular(ds: Dataset, p: SimParams): SimResult {
  const t0 = ahora();
  const n = ds.n;
  const asign = asignarViviendas(ds, p);
  const costoUnit = costoPromedio(p);
  const tau = focalizacionNormalizada(p);
  const efectivos = efectivosPorEstado(ds, p);
  const omega = pesosEscenarios(p);
  const a = Math.min(1, Math.max(0, p.pctNueva));
  const s = Math.min(1, Math.max(0, p.coberturaServicios));
  const m = Math.min(1, Math.max(0, p.multiplicadorSalud));
  const eMej = Math.min(1, Math.max(0, p.efectividadMejoramiento));
  const eps = Math.min(0.25, Math.max(0, p.elasticidadIngreso));
  const capCelda = Math.min(1, Math.max(0, p.capCelda));

  // Fracción de la fila E / M que cruza la siguiente línea con el ahorro ε, por entidad.
  const cruceE = ds.estados.map((e) => interpolarBrecha(e.brechaE, eps));
  const cruceM = ds.estados.map((e) => interpolarBrecha(e.brechaM, eps));

  const matriz = new Float64Array(n * N_CELDAS);
  const benef = new Float64Array(n);
  const costo = new Float64Array(n);
  const despues = {} as Record<Indicador, Float64Array>;
  for (const k of INDICADORES) despues[k] = new Float64Array(n);

  const nacional = agregadoVacio();
  const estados = ds.entidades.map(() => agregadoVacio());
  const grupoBenef = new Float64Array(4);

  const masa = new Float64Array(N_CELDAS);
  const pesos = new Float64Array(N_CELDAS);
  const topes = new Float64Array(N_CELDAS);
  const x = new Float64Array(N_CELDAS);
  const activos = new Uint8Array(N_CELDAS);
  const nueva = new Float64Array(N_CELDAS);
  const D = new Float64Array(4);

  for (let i = 0; i < n; i++) {
    const pob = ds.pob[i];
    const off = i * N_CELDAS;
    const st = ds.ent[i];
    const ef = efectivos[st];
    const V = asign.viviendas[i];
    costo[i] = V * costoUnit;

    for (let c = 0; c < N_CELDAS; c++) {
      masa[c] = ds.matriz[off + c] * pob;
      nueva[c] = masa[c];
      topes[c] = masa[c] * capCelda;
    }

    let colocados = 0;
    let dCv = 0;
    let dSbv = 0;
    let dSalud = 0;

    if (V > 0 && pob > 0) {
      const h = p.tamHogar ?? (ds.tamHog[i] > 0 ? ds.tamHog[i] : 3.6);
      const P = Math.min(V * h, pob * capCelda);
      pesosCelda(masa, ef.W, tau, pesos);
      colocados = waterfill(pesos, topes, P, x, activos);

      // Factores de calibración municipal por escenario.
      const fCv = ds.fCv[i];
      const fSbv = ds.fSbv[i];
      const fSal = ds.fSalud[i];
      const fEsc: Record<Escenario, number> = {
        cv: fCv,
        cv_sbv: (fCv + fSbv) / 2,
        cv_salud: (fCv + fSal) / 2,
        cv_sbv_salud: (fCv + fSbv + fSal) / 3,
      };

      for (let c = 0; c < N_CELDAS; c++) {
        const xc = x[c];
        if (xc <= 0) continue;
        const r = (c / 4) | 0;
        const k = c % 4;

        // Distribución de columnas destino: D = e_k + Σ ω_e f_e G_e.
        D[0] = D[1] = D[2] = D[3] = 0;
        D[k] = 1;
        for (const e of ESCENARIOS) {
          const wgt = omega[e] * fEsc[e];
          if (wgt === 0) continue;
          const G = ef.G[e];
          for (let d = 0; d < 4; d++) D[d] += wgt * G[c * 4 + d];
        }
        // Si la calibración municipal empuja más masa de la disponible, reescalar el movimiento.
        if (D[k] < 0) {
          const mov = 1 - D[k];
          for (let d = 0; d < 4; d++) D[d] = d === k ? 0 : D[d] / mov;
        }

        // Transición de ingreso (solo filas E y M).
        let q = 0;
        if (r < 2) {
          const cruce = r === 0 ? cruceE[st] : cruceM[st];
          q = a * (p.soloRenta ? ef.renta[c] : 1) * cruce;
        }

        nueva[c] -= xc;
        for (let d = 0; d < 4; d++) {
          if (D[d] <= 0) continue;
          nueva[r * 4 + d] += xc * (1 - q) * D[d];
          if (q > 0) nueva[(r + 1) * 4 + d] += xc * q * D[d];
        }

        // Carencias específicas resueltas.
        dCv += xc * Math.min(1, ef.pCv[c] * fCv) * (a + (1 - a) * eMej);
        dSbv += xc * Math.min(1, ef.pSbv[c] * fSbv) * a * s;
        dSalud += xc * Math.min(1, ef.pSalud[c] * fSal) * m;

        for (let g = 0; g < 4; g++) grupoBenef[g] += xc * ef.grupo[c * 4 + g];
      }
    }
    benef[i] = colocados;

    // Normalizar a proporciones (conservación exacta de población) y calcular indicadores.
    let suma = 0;
    for (let c = 0; c < N_CELDAS; c++) suma += Math.max(0, nueva[c]);
    for (let c = 0; c < N_CELDAS; c++) {
      matriz[off + c] = suma > 0 ? Math.max(0, nueva[c]) / suma : ds.matriz[off + c];
    }
    const cat = categoriasDeMatriz(matriz, off);
    // Los indicadores «después» = base + cambio de la matriz (evita el pequeño error del IPF en la base).
    const catBase = categoriasDeMatriz(ds.matriz, off);
    for (const k of ['pobreza', 'extrema', 'moderada', 'vul_car', 'vul_ing', 'no_pobre', 'plpi', 'plpe'] as const) {
      despues[k][i] = clamp01(ds.base[k][i] + cat[k] - catBase[k]);
    }
    const inv = pob > 0 ? 1 / pob : 0;
    despues.calidad_viv[i] = clamp01(ds.base.calidad_viv[i] - dCv * inv);
    despues.servicios_viv[i] = clamp01(ds.base.servicios_viv[i] - dSbv * inv);
    despues.salud[i] = clamp01(ds.base.salud[i] - dSalud * inv);
    despues.rezago_edu[i] = ds.base.rezago_edu[i];
    despues.seg_social[i] = ds.base.seg_social[i];
    despues.alimentacion[i] = ds.base.alimentacion[i];

    // Agregados.
    for (const ag of [nacional, estados[st]]) {
      ag.pob += pob;
      ag.meta += ds.metaPvb[i];
      ag.viviendas += V;
      ag.costo += costo[i];
      ag.beneficiarios += colocados;
      for (const k of INDICADORES) {
        ag.antes[k] += ds.base[k][i] * pob;
        ag.despues[k] += despues[k][i] * pob;
      }
    }
  }

  const totBenef = nacional.beneficiarios;
  const beneficiariosGrupo = Object.fromEntries(
    GRUPOS.map((g, k) => [g, totBenef > 0 ? grupoBenef[k] / totBenef : 0]),
  ) as Record<Grupo, number>;

  return {
    params: p,
    viviendas: asign.viviendas,
    beneficiarios: benef,
    costo,
    matriz,
    despues,
    nacional,
    estados,
    beneficiariosGrupo,
    viviendasNoColocadas: asign.noColocadas,
    viviendasObjetivo: asign.objetivo,
    costoPromedio: costoUnit,
    tiempoMs: ahora() - t0,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
