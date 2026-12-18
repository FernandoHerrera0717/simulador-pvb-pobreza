import type { SimParams } from './types';

/**
 * Parámetros base. Los costos son supuestos de referencia editables:
 * ~$600 mil MXN por vivienda nueva del PVB y ~$150 mil MXN por acción de mejoramiento/ampliación.
 * La focalización base supone un programa dirigido a hogares de 1–2 salarios mínimos con errores
 * de inclusión: buena parte de los beneficiarios no es pobre extremo.
 */
export const PARAMS_BASE: SimParams = {
  modo: 'meta',
  presupuesto: 100_000_000_000,
  costoUnitario: 600_000,
  costoMejoramiento: 150_000,
  pctNueva: 0.85,
  criterio: 'meta',
  topeRezago: true,
  focalizacion: { extrema: 5, moderada: 35, vul_car: 30, vul_ing: 10, no_pobre: 20 },
  demografia: { mujer: 1, indigena: 1, joven: 1, discapacidad: 1 },
  coberturaServicios: 0.5,
  elasticidadIngreso: 0.05,
  soloRenta: true,
  multiplicadorSalud: 0,
  efectividadMejoramiento: 0.85,
  tamHogar: null,
  capCelda: 0.9,
};

export interface Escenario1Clic {
  id: string;
  nombre: string;
  descripcion: string;
  params: SimParams;
}

export const ESCENARIOS_1CLIC: Escenario1Clic[] = [
  {
    id: 'inercial',
    nombre: 'Meta PVB Inercial',
    descripcion:
      'Metas oficiales de Infonavit, focalización observada en programas de vivienda para trabajadores formales y servicios parciales.',
    params: PARAMS_BASE,
  },
  {
    id: 'extrema-indigena',
    nombre: 'Focalización Extrema e Indígena',
    descripcion:
      'Mismo presupuesto reasignado por pobreza extrema, con prioridad ×3 a hogares indígenas y menos errores de inclusión.',
    params: {
      ...PARAMS_BASE,
      modo: 'presupuesto',
      presupuesto: 400_000_000_000,
      criterio: 'extrema',
      focalizacion: { extrema: 40, moderada: 45, vul_car: 10, vul_ing: 5, no_pobre: 0 },
      demografia: { mujer: 1, indigena: 3, joven: 1, discapacidad: 1 },
      coberturaServicios: 0.8,
    },
  },
  {
    id: 'vivienda-servicios-renta',
    nombre: 'Vivienda + Servicios + Renta',
    descripcion:
      'Metas PVB con vivienda nueva completa: agua, drenaje y electricidad garantizados, y ahorro en renta del 15 % de la LPI.',
    params: {
      ...PARAMS_BASE,
      pctNueva: 1,
      coberturaServicios: 1,
      elasticidadIngreso: 0.15,
    },
  },
];

/** Costo promedio ponderado por modalidad. */
export const costoPromedio = (p: SimParams): number =>
  p.pctNueva * p.costoUnitario + (1 - p.pctNueva) * p.costoMejoramiento;
