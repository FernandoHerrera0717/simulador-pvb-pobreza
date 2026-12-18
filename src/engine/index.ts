export * from './types';
export { construirDataset } from './dataset';
export { simular, categoriasDeMatriz, interpolarBrecha } from './simulator';
export { asignarViviendas, rezagoHabitacional, waterfill, enterosMayorResiduo } from './allocation';
export { PARAMS_BASE, ESCENARIOS_1CLIC, costoPromedio } from './scenarios';
export {
  agregadoDe,
  delta,
  deltas,
  kpis,
  flujosTransicion,
  sensibilidadDemografica,
  type Delta,
  type Kpis,
  type PuntoSensibilidad,
} from './aggregate';
