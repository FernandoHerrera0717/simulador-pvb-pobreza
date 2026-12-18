import type { Categoria, Grupo, Indicador } from '../engine';

export const ETIQUETA: Record<Indicador, string> = {
  pobreza: 'Pobreza',
  extrema: 'Pobreza extrema',
  moderada: 'Pobreza moderada',
  vul_car: 'Vulnerable por carencias',
  vul_ing: 'Vulnerable por ingresos',
  no_pobre: 'No pobre y no vulnerable',
  rezago_edu: 'Rezago educativo',
  salud: 'Acceso a servicios de salud',
  seg_social: 'Acceso a seguridad social',
  calidad_viv: 'Calidad y espacios de la vivienda',
  servicios_viv: 'Servicios básicos en la vivienda',
  alimentacion: 'Alimentación nutritiva y de calidad',
  plpi: 'Ingreso < línea de pobreza (LPI)',
  plpe: 'Ingreso < línea de pobreza extrema (LPEI)',
};

export const ETIQUETA_CORTA: Record<Indicador, string> = {
  ...ETIQUETA,
  vul_car: 'Vul. carencias',
  vul_ing: 'Vul. ingresos',
  no_pobre: 'No pobre',
  salud: 'Salud',
  seg_social: 'Seguridad social',
  calidad_viv: 'Calidad vivienda',
  servicios_viv: 'Servicios vivienda',
  alimentacion: 'Alimentación',
  plpi: '< LPI',
  plpe: '< LPEI',
};

export const ETIQUETA_CATEGORIA: Record<Categoria, string> = {
  extrema: 'Pobreza extrema',
  moderada: 'Pobreza moderada',
  vul_car: 'Vulnerable por carencias',
  vul_ing: 'Vulnerable por ingresos',
  no_pobre: 'No pobre y no vulnerable',
};

export const ETIQUETA_GRUPO: Record<Grupo, string> = {
  mujer: 'Jefatura femenina',
  indigena: 'Hogar indígena',
  joven: 'Jefatura joven (< 35)',
  discapacidad: 'Integrante con discapacidad',
};

export const CRITERIOS = [
  { id: 'meta', nombre: 'Meta oficial PVB' },
  { id: 'calidad', nombre: 'Rezago en calidad y espacios' },
  { id: 'servicios', nombre: 'Rezago en servicios básicos' },
  { id: 'extrema', nombre: 'Pobreza extrema' },
  { id: 'indigena', nombre: 'Población indígena' },
] as const;
