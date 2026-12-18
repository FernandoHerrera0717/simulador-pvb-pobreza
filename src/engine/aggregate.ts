import { simular } from './simulator';
import {
  GRUPOS,
  INDICADORES,
  type Agregado,
  type Dataset,
  type Grupo,
  type Indicador,
  type SimParams,
  type SimResult,
} from './types';

/** Agregado nacional (entIdx = null) o de una entidad (0..31). */
export function agregadoDe(res: SimResult, entIdx: number | null): Agregado {
  return entIdx == null ? res.nacional : res.estados[entIdx];
}

export interface Delta {
  antesPct: number;
  despuesPct: number;
  /** Cambio en puntos porcentuales (negativo = reducción). */
  pp: number;
  /** Cambio en personas (negativo = reducción). */
  personas: number;
}

export function delta(ag: Agregado, ind: Indicador): Delta {
  const pob = ag.pob || 1;
  const antes = ag.antes[ind];
  const despues = ag.despues[ind];
  return {
    antesPct: (antes / pob) * 100,
    despuesPct: (despues / pob) * 100,
    pp: ((despues - antes) / pob) * 100,
    personas: despues - antes,
  };
}

export function deltas(ag: Agregado): Record<Indicador, Delta> {
  return Object.fromEntries(INDICADORES.map((k) => [k, delta(ag, k)])) as Record<Indicador, Delta>;
}

export interface Kpis {
  viviendas: number;
  meta: number;
  costo: number;
  beneficiarios: number;
  pobreza: Delta;
  extrema: Delta;
  calidadViv: Delta;
  /** Personas que salen de la pobreza por cada $100 millones de MXN. */
  eficiencia: number;
}

export function kpis(ag: Agregado): Kpis {
  const pobreza = delta(ag, 'pobreza');
  return {
    viviendas: ag.viviendas,
    meta: ag.meta,
    costo: ag.costo,
    beneficiarios: ag.beneficiarios,
    pobreza,
    extrema: delta(ag, 'extrema'),
    calidadViv: delta(ag, 'calidad_viv'),
    eficiencia: ag.costo > 0 ? (-pobreza.personas / ag.costo) * 1e8 : 0,
  };
}

/** Flujos para la gráfica de cascada: cambio en personas por categoría CONEVAL. */
export function flujosTransicion(ag: Agregado) {
  return (['extrema', 'moderada', 'vul_car', 'vul_ing', 'no_pobre'] as const).map((k) => ({
    categoria: k,
    antes: ag.antes[k],
    despues: ag.despues[k],
    cambio: ag.despues[k] - ag.antes[k],
  }));
}

export interface PuntoSensibilidad {
  perfil: 'general' | Grupo;
  /** Personas que salen de la pobreza por cada 1,000 viviendas. */
  pobrezaPor1000: number;
  extremaPor1000: number;
  /** Δ pp de pobreza (nacional o de la entidad) por cada 1,000 viviendas. */
  ppPor1000: number;
  /** Proporción de beneficiarios del grupo priorizado. */
  participacionGrupo: number;
}

/**
 * Impacto marginal por perfil de focalización demográfica: compara la configuración actual sin
 * prioridad demográfica («general») contra priorizar cada grupo con razón de momios `or`.
 */
export function sensibilidadDemografica(
  ds: Dataset,
  p: SimParams,
  entIdx: number | null = null,
  or = 3,
): PuntoSensibilidad[] {
  const sinPrioridad = { mujer: 1, indigena: 1, joven: 1, discapacidad: 1 };
  const perfiles: ('general' | Grupo)[] = ['general', ...GRUPOS];
  return perfiles.map((perfil) => {
    const demografia = perfil === 'general' ? sinPrioridad : { ...sinPrioridad, [perfil]: or };
    const r = simular(ds, { ...p, demografia });
    const ag = agregadoDe(r, entIdx);
    const k = ag.viviendas > 0 ? 1000 / ag.viviendas : 0;
    const dp = delta(ag, 'pobreza');
    const de = delta(ag, 'extrema');
    return {
      perfil,
      pobrezaPor1000: -dp.personas * k,
      extremaPor1000: -de.personas * k,
      ppPor1000: -dp.pp * k,
      participacionGrupo: perfil === 'general' ? 1 : r.beneficiariosGrupo[perfil],
    };
  });
}
