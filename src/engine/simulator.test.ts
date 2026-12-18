import { beforeAll, describe, expect, it } from 'vitest';
import {
  CARENCIAS,
  ESCENARIOS_1CLIC,
  INDICADORES,
  N_CELDAS,
  PARAMS_BASE,
  costoPromedio,
  delta,
  enterosMayorResiduo,
  kpis,
  rezagoHabitacional,
  sensibilidadDemografica,
  simular,
  waterfill,
  type Dataset,
  type SimParams,
} from './index';
import { datasetReal, datasetUnMunicipio } from './testData';

let ds: Dataset;
beforeAll(() => {
  ds = datasetReal();
});

const con = (over: Partial<SimParams>): SimParams => ({ ...PARAMS_BASE, ...over });
const todos: [string, SimParams][] = [
  ['base', PARAMS_BASE],
  ...ESCENARIOS_1CLIC.map((e) => [e.nombre, e.params] as [string, SimParams]),
  ['extremo', con({ coberturaServicios: 1, elasticidadIngreso: 0.25, multiplicadorSalud: 0.5, pctNueva: 0.3, tamHogar: 6 })],
];

describe('datos', () => {
  it('carga los 2,469 municipios con matrices que suman 1', () => {
    expect(ds.n).toBe(2469);
    for (let i = 0; i < ds.n; i++) {
      let s = 0;
      for (let c = 0; c < N_CELDAS; c++) s += ds.matriz[i * N_CELDAS + c];
      expect(s).toBeCloseTo(1, 9);
    }
  });
});

describe('conservación de la población', () => {
  it.each(todos)('%s: cada matriz municipal suma 1 y las categorías suman la población', (_, p) => {
    const r = simular(ds, p);
    for (let i = 0; i < ds.n; i++) {
      let s = 0;
      for (let c = 0; c < N_CELDAS; c++) s += r.matriz[i * N_CELDAS + c];
      expect(s).toBeCloseTo(1, 9);
    }
    const n = r.nacional;
    const sumaAntes = n.antes.extrema + n.antes.moderada + n.antes.vul_car + n.antes.vul_ing + n.antes.no_pobre;
    const sumaDespues =
      n.despues.extrema + n.despues.moderada + n.despues.vul_car + n.despues.vul_ing + n.despues.no_pobre;
    expect(Math.abs(sumaDespues - sumaAntes) / n.pob).toBeLessThan(1e-6);
    expect(n.pob).toBeCloseTo(ds.pob.reduce((a, b) => a + b, 0), 0);
  });
});

describe('rangos válidos', () => {
  it.each(todos)('%s: sin negativos ni porcentajes fuera de [0, 100]', (_, p) => {
    const r = simular(ds, p);
    for (const k of INDICADORES) {
      for (let i = 0; i < ds.n; i++) {
        expect(r.despues[k][i]).toBeGreaterThanOrEqual(0);
        expect(r.despues[k][i]).toBeLessThanOrEqual(1);
      }
    }
    for (const v of r.matriz) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of r.viviendas) expect(v).toBeGreaterThanOrEqual(0);
    for (const v of r.beneficiarios) expect(v).toBeGreaterThanOrEqual(0);
    // Las reducciones nunca empeoran indicadores: el programa solo resuelve carencias o sube ingreso.
    for (const k of ['pobreza', 'extrema', 'plpi', 'plpe', 'calidad_viv', 'servicios_viv', 'salud'] as const) {
      expect(delta(r.nacional, k).pp).toBeLessThanOrEqual(1e-9);
    }
  });
});

describe('viviendas = 0 ⇒ Δ = 0', () => {
  it('modo presupuesto con presupuesto 0', () => {
    const r = simular(ds, con({ modo: 'presupuesto', presupuesto: 0 }));
    expect(r.nacional.viviendas).toBe(0);
    expect(r.nacional.costo).toBe(0);
    for (const k of INDICADORES) {
      for (let i = 0; i < ds.n; i++) expect(r.despues[k][i]).toBeCloseTo(ds.base[k][i], 12);
    }
  });

  it('modo meta sin metas', () => {
    const sinMetas: Dataset = { ...ds, metaPvb: new Float64Array(ds.n) };
    const r = simular(sinMetas, PARAMS_BASE);
    expect(r.nacional.viviendas).toBe(0);
    for (const k of INDICADORES) expect(delta(r.nacional, k).personas).toBeCloseTo(0, 6);
  });
});

describe('modos de operación', () => {
  it('modo meta: coloca la meta oficial y el costo es Σ viviendas × costo promedio', () => {
    const r = simular(ds, PARAMS_BASE);
    const meta = ds.metaPvb.reduce((a, b) => a + b, 0);
    expect(r.nacional.meta).toBe(meta);
    expect(r.nacional.viviendas).toBe(meta - r.viviendasNoColocadas);
    expect(r.nacional.costo).toBeCloseTo(r.nacional.viviendas * costoPromedio(PARAMS_BASE), 0);
  });

  it('modo presupuesto: ⌊presupuesto / costo⌋ viviendas y tope al rezago habitacional', () => {
    const p = con({ modo: 'presupuesto', presupuesto: 50_000_000_000, criterio: 'calidad', topeRezago: true });
    const r = simular(ds, p);
    const esperado = Math.floor(p.presupuesto / costoPromedio(p));
    expect(r.viviendasObjetivo).toBe(esperado);
    expect(r.nacional.viviendas + r.viviendasNoColocadas).toBe(esperado);
    for (let i = 0; i < ds.n; i++) {
      expect(Number.isInteger(r.viviendas[i])).toBe(true);
      expect(r.viviendas[i]).toBeLessThanOrEqual(Math.floor(rezagoHabitacional(ds, i)));
    }
  });

  it('modo presupuesto: tope activo deja viviendas sin colocar cuando el rezago se agota', () => {
    const r = simular(ds, con({ modo: 'presupuesto', presupuesto: 1e14, criterio: 'calidad', topeRezago: true }));
    expect(r.viviendasNoColocadas).toBeGreaterThan(0);
  });
});

describe('monotonía', () => {
  it('más presupuesto ⇒ mayor reducción de pobreza', () => {
    const reduccion = (presupuesto: number) =>
      -delta(simular(ds, con({ modo: 'presupuesto', presupuesto, criterio: 'extrema' })).nacional, 'pobreza').personas;
    const r1 = reduccion(20e9);
    const r2 = reduccion(80e9);
    const r3 = reduccion(200e9);
    expect(r1).toBeGreaterThan(0);
    expect(r2).toBeGreaterThan(r1);
    expect(r3).toBeGreaterThan(r2);
  });

  it('mejor focalización (de no pobres hacia pobreza extrema) ⇒ mayor reducción de pobreza extrema', () => {
    const red = (focalizacion: SimParams['focalizacion']) =>
      -delta(simular(ds, con({ focalizacion })).nacional, 'extrema').personas;
    const mala = red({ extrema: 0, moderada: 20, vul_car: 30, vul_ing: 10, no_pobre: 40 });
    const media = red({ extrema: 20, moderada: 30, vul_car: 20, vul_ing: 10, no_pobre: 20 });
    const buena = red({ extrema: 60, moderada: 30, vul_car: 10, vul_ing: 0, no_pobre: 0 });
    expect(media).toBeGreaterThan(mala);
    expect(buena).toBeGreaterThan(media);
  });

  it('la focalización se normaliza: multiplicar todos los pesos no cambia el resultado', () => {
    const a = simular(ds, con({ focalizacion: { extrema: 1, moderada: 2, vul_car: 3, vul_ing: 4, no_pobre: 5 } }));
    const b = simular(ds, con({ focalizacion: { extrema: 10, moderada: 20, vul_car: 30, vul_ing: 40, no_pobre: 50 } }));
    expect(a.nacional.despues.pobreza).toBeCloseTo(b.nacional.despues.pobreza, 6);
  });
});

describe('efecto de servicios básicos', () => {
  it('cobertura de servicios 100 % reduce más servicios básicos y pobreza que 0 %', () => {
    const s0 = simular(ds, con({ coberturaServicios: 0 })).nacional;
    const s1 = simular(ds, con({ coberturaServicios: 1 })).nacional;
    expect(delta(s0, 'servicios_viv').personas).toBeCloseTo(0, 6);
    expect(delta(s1, 'servicios_viv').personas).toBeLessThan(0);
    expect(delta(s1, 'pobreza').personas).toBeLessThan(delta(s0, 'pobreza').personas);
  });

  it('resolver calidad y espacios + servicios básicos reduce 2 carencias (M2 → M0 = vulnerable por ingresos)', () => {
    const d = datasetUnMunicipio({ 6: 1 }); // todo en M2 (LPEI–LPI, 2 carencias)
    const p = con({ pctNueva: 1, elasticidadIngreso: 0, focalizacion: { extrema: 1, moderada: 1, vul_car: 1, vul_ing: 1, no_pobre: 1 } });
    const sin = simular(d, { ...p, coberturaServicios: 0 }).nacional;
    const con1 = simular(d, { ...p, coberturaServicios: 1 }).nacional;
    expect(delta(sin, 'vul_ing').personas).toBeCloseTo(0, 6); // 2 → 1: sigue en pobreza moderada
    expect(delta(con1, 'vul_ing').personas).toBeGreaterThan(0); // 2 → 0: sale de la pobreza
    expect(delta(con1, 'pobreza').personas).toBeCloseTo(-delta(con1, 'vul_ing').personas, 6);
  });
});

describe('reglas de transición CONEVAL', () => {
  const pTodo = con({
    pctNueva: 1,
    coberturaServicios: 1,
    elasticidadIngreso: 0,
    focalizacion: { extrema: 1, moderada: 1, vul_car: 1, vul_ing: 1, no_pobre: 1 },
  });

  it('pasar de 3 a 2 carencias con ingreso < LPEI mueve de extrema a moderada sin eliminar la pobreza', () => {
    const d = datasetUnMunicipio({ 3: 1 }); // todo en E3
    const r = simular(d, pTodo).nacional;
    expect(delta(r, 'extrema').personas).toBeLessThan(0);
    expect(delta(r, 'moderada').personas).toBeCloseTo(-delta(r, 'extrema').personas, 6);
    expect(delta(r, 'pobreza').personas).toBeCloseTo(0, 6);
  });

  it('pasar de 1 a 0 carencias mueve de pobreza moderada a vulnerable por ingresos', () => {
    const d = datasetUnMunicipio({ 5: 1 }); // todo en M1
    const r = simular(d, pTodo).nacional;
    expect(delta(r, 'moderada').personas).toBeLessThan(0);
    expect(delta(r, 'vul_ing').personas).toBeCloseTo(-delta(r, 'moderada').personas, 6);
  });

  it('pasar de 1 a 0 carencias con ingreso ≥ LPI mueve de vulnerable por carencias a no pobre', () => {
    const d = datasetUnMunicipio({ 9: 1 }); // todo en A1
    const r = simular(d, pTodo).nacional;
    expect(delta(r, 'vul_car').personas).toBeLessThan(0);
    expect(delta(r, 'no_pobre').personas).toBeCloseTo(-delta(r, 'vul_car').personas, 6);
  });
});

describe('elasticidad de ingreso', () => {
  it('ε = 0 no cambia la población bajo LPI ni LPEI', () => {
    const r = simular(ds, con({ elasticidadIngreso: 0 })).nacional;
    expect(delta(r, 'plpi').personas).toBeCloseTo(0, 6);
    expect(delta(r, 'plpe').personas).toBeCloseTo(0, 6);
  });

  it('mayor ε ⇒ menos población bajo LPI/LPEI y mayor reducción de pobreza', () => {
    const r0 = simular(ds, con({ elasticidadIngreso: 0 })).nacional;
    const r1 = simular(ds, con({ elasticidadIngreso: 0.1 })).nacional;
    const r2 = simular(ds, con({ elasticidadIngreso: 0.25 })).nacional;
    expect(delta(r1, 'plpi').personas).toBeLessThan(0);
    expect(delta(r2, 'plpi').personas).toBeLessThan(delta(r1, 'plpi').personas);
    expect(delta(r2, 'plpe').personas).toBeLessThan(0);
    expect(delta(r1, 'pobreza').personas).toBeLessThanOrEqual(delta(r0, 'pobreza').personas);
    expect(delta(r2, 'pobreza').personas).toBeLessThan(delta(r1, 'pobreza').personas);
  });

  it('el ahorro aplicado a todos (no solo quienes rentan) tiene mayor efecto', () => {
    const solo = simular(ds, con({ elasticidadIngreso: 0.15, soloRenta: true })).nacional;
    const todosR = simular(ds, con({ elasticidadIngreso: 0.15, soloRenta: false })).nacional;
    expect(delta(todosR, 'plpi').personas).toBeLessThan(delta(solo, 'plpi').personas);
  });
});

describe('focalización demográfica interseccional', () => {
  it('priorizar hogares indígenas eleva su participación sin rebasar 100 %', () => {
    const r1 = simular(ds, PARAMS_BASE);
    const r3 = simular(ds, con({ demografia: { mujer: 1, indigena: 3, joven: 1, discapacidad: 1 } }));
    expect(r3.beneficiariosGrupo.indigena).toBeGreaterThan(r1.beneficiariosGrupo.indigena);
    const extremo = simular(ds, con({ demografia: { mujer: 50, indigena: 50, joven: 50, discapacidad: 50 } }));
    for (const v of Object.values(extremo.beneficiariosGrupo)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1 + 1e-9);
    }
    expect(r3.nacional.beneficiarios).toBeCloseTo(r1.nacional.beneficiarios, -2);
  });

  it('la sensibilidad demográfica devuelve los 5 perfiles con impactos finitos', () => {
    const s = sensibilidadDemografica(ds, PARAMS_BASE);
    expect(s.map((x) => x.perfil)).toEqual(['general', 'mujer', 'indigena', 'joven', 'discapacidad']);
    for (const x of s) {
      expect(Number.isFinite(x.pobrezaPor1000)).toBe(true);
      expect(x.pobrezaPor1000).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('KPIs', () => {
  it('eficiencia = personas fuera de pobreza por cada $100 M', () => {
    const k = kpis(simular(ds, PARAMS_BASE).nacional);
    expect(k.eficiencia).toBeCloseTo((-k.pobreza.personas / k.costo) * 1e8, 9);
    expect(k.eficiencia).toBeGreaterThan(0);
  });

  it('las carencias no tocadas por el programa no cambian', () => {
    const r = simular(ds, todos[4][1]);
    for (const k of CARENCIAS.filter((c) => !['calidad_viv', 'servicios_viv', 'salud'].includes(c))) {
      expect(delta(r.nacional, k).personas).toBeCloseTo(0, 6);
    }
  });
});

describe('rendimiento', () => {
  it('recalcula los 2,469 municipios en < 50 ms', () => {
    for (let k = 0; k < 3; k++) simular(ds, PARAMS_BASE); // calentamiento JIT
    const tiempos = Array.from({ length: 7 }, (_, k) =>
      simular(ds, con({ elasticidadIngreso: 0.01 * k, demografia: { mujer: 1 + k, indigena: 1, joven: 1, discapacidad: 1 } })).tiempoMs,
    ).sort((a, b) => a - b);
    expect(tiempos[3]).toBeLessThan(50);
  });
});

describe('utilidades de asignación', () => {
  it('waterfill respeta topes y redistribuye el excedente', () => {
    const out = new Float64Array(3);
    const asignado = waterfill([1, 1, 2], [10, 100, 5], 60, out);
    expect(asignado).toBeCloseTo(60, 9);
    expect(out[2]).toBeCloseTo(5, 9);
    expect(out[0]).toBeCloseTo(10, 9);
    expect(out[1]).toBeCloseTo(45, 9);
  });

  it('mayor residuo conserva la suma entera', () => {
    const r = enterosMayorResiduo(Float64Array.from([1.4, 2.4, 3.2]));
    expect(r.reduce((a, b) => a + b, 0)).toBe(7);
    expect(Array.from(r)).toEqual([2, 2, 3]);
  });
});
