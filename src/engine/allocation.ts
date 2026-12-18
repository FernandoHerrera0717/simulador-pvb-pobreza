import { costoPromedio } from './scenarios';
import type { CriterioPriorizacion, Dataset, SimParams } from './types';

/**
 * Reparto proporcional con topes («water-filling»): asigna `total` entre elementos en proporción a
 * `pesos`, sin rebasar `topes`; el excedente de los que se saturan se redistribuye entre el resto.
 * Escribe en `out` y devuelve el total efectivamente asignado (≤ total).
 */
export function waterfill(
  pesos: ArrayLike<number>,
  topes: ArrayLike<number>,
  total: number,
  out: Float64Array,
  activos: Uint8Array = new Uint8Array(pesos.length),
): number {
  const n = pesos.length;
  let restante = total;
  let sumaPesos = 0;
  for (let i = 0; i < n; i++) {
    out[i] = 0;
    const ok = pesos[i] > 0 && topes[i] > 0;
    activos[i] = ok ? 1 : 0;
    if (ok) sumaPesos += pesos[i];
  }
  for (let iter = 0; iter < 64 && restante > 1e-9 && sumaPesos > 0; iter++) {
    const factor = restante / sumaPesos;
    let saturados = false;
    // Primero saturar a quienes excederían su tope con el reparto proporcional.
    for (let i = 0; i < n; i++) {
      if (!activos[i]) continue;
      const libre = topes[i] - out[i];
      if (pesos[i] * factor >= libre) {
        out[i] = topes[i];
        restante -= libre;
        sumaPesos -= pesos[i];
        activos[i] = 0;
        saturados = true;
      }
    }
    if (saturados) continue;
    for (let i = 0; i < n; i++) if (activos[i]) out[i] += pesos[i] * factor;
    restante = 0;
  }
  return total - Math.max(0, restante);
}

/** Redondea una asignación real a enteros conservando la suma (método del mayor residuo). */
export function enterosMayorResiduo(x: Float64Array, topes?: ArrayLike<number>): Float64Array {
  const out = new Float64Array(x.length);
  let suma = 0;
  let sumaPiso = 0;
  const residuos: number[] = [];
  for (let i = 0; i < x.length; i++) {
    const piso = Math.floor(x[i] + 1e-9);
    out[i] = piso;
    suma += x[i];
    sumaPiso += piso;
    if (x[i] - piso > 1e-9 && (!topes || piso + 1 <= topes[i] + 1e-9)) residuos.push(i);
  }
  let faltan = Math.round(suma) - sumaPiso;
  residuos.sort((a, b) => x[b] - Math.floor(x[b]) - (x[a] - Math.floor(x[a])));
  for (let k = 0; k < residuos.length && faltan > 0; k++, faltan--) out[residuos[k]] += 1;
  return out;
}

/** Puntaje de priorización municipal (modo presupuesto). */
export function puntajePriorizacion(ds: Dataset, criterio: CriterioPriorizacion): Float64Array {
  const s = new Float64Array(ds.n);
  for (let i = 0; i < ds.n; i++) {
    const pob = ds.pob[i];
    switch (criterio) {
      case 'meta':
        s[i] = ds.metaPvb[i];
        break;
      case 'calidad':
        s[i] = pob * ds.base.calidad_viv[i];
        break;
      case 'servicios':
        s[i] = pob * ds.base.servicios_viv[i];
        break;
      case 'extrema':
        s[i] = pob * ds.base.extrema[i];
        break;
      case 'indigena':
        s[i] = pob * ds.pctIndigena[i];
        break;
    }
  }
  return s;
}

/** Hogares con carencia por calidad y espacios de la vivienda (proxy del rezago habitacional). */
export function rezagoHabitacional(ds: Dataset, i: number): number {
  const tam = ds.tamHog[i] > 0 ? ds.tamHog[i] : 3.6;
  return (ds.pob[i] * ds.base.calidad_viv[i]) / tam;
}

export interface Asignacion {
  viviendas: Float64Array;
  objetivo: number;
  noColocadas: number;
}

/**
 * Viviendas por municipio.
 * - Modo meta: la meta PVB municipal, acotada por el número de hogares.
 * - Modo presupuesto: ⌊presupuesto / costo promedio⌋ repartidas por el criterio de priorización,
 *   con tope opcional al rezago habitacional (y siempre al número de hogares).
 */
export function asignarViviendas(ds: Dataset, p: SimParams): Asignacion {
  const v = new Float64Array(ds.n);
  if (p.modo === 'meta') {
    let objetivo = 0;
    let colocadas = 0;
    for (let i = 0; i < ds.n; i++) {
      objetivo += ds.metaPvb[i];
      v[i] = Math.min(ds.metaPvb[i], Math.floor(ds.hogares[i]));
      colocadas += v[i];
    }
    return { viviendas: v, objetivo, noColocadas: objetivo - colocadas };
  }

  const costo = costoPromedio(p);
  const objetivo = costo > 0 ? Math.max(0, Math.floor(p.presupuesto / costo)) : 0;
  const pesos = puntajePriorizacion(ds, p.criterio);
  const topes = new Float64Array(ds.n);
  for (let i = 0; i < ds.n; i++) {
    const hog = Math.floor(ds.hogares[i]);
    topes[i] = p.topeRezago ? Math.min(hog, Math.floor(rezagoHabitacional(ds, i))) : hog;
  }
  const real = new Float64Array(ds.n);
  waterfill(pesos, topes, objetivo, real);
  const enteros = enterosMayorResiduo(real, topes);
  let colocadas = 0;
  for (let i = 0; i < ds.n; i++) {
    v[i] = Math.min(enteros[i], topes[i]);
    colocadas += v[i];
  }
  return { viviendas: v, objetivo, noColocadas: objetivo - colocadas };
}
