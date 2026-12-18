import { INDICADORES, type Dataset, type SimResult } from '../engine';

const esc = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV municipal del escenario simulado (entIdx = null → todo el país). */
export function csvResultados(ds: Dataset, res: SimResult, entIdx: number | null): string {
  const cab = [
    'cvegeo',
    'entidad',
    'municipio',
    'poblacion_2020',
    'meta_pvb',
    'origen_meta',
    'viviendas_simuladas',
    'beneficiarios',
    'costo_fiscal_mxn',
    ...INDICADORES.flatMap((k) => [`${k}_antes_pct`, `${k}_despues_pct`, `${k}_delta_pp`]),
  ];
  const filas = [cab.join(',')];
  for (let i = 0; i < ds.n; i++) {
    if (entIdx != null && ds.ent[i] !== entIdx) continue;
    const origen = ds.metaDemo[i] ? 'demo' : ds.metaImputada[i] ? 'oficial_agrupacion_repartida' : 'oficial';
    const ind = INDICADORES.flatMap((k) => {
      const a = ds.base[k][i] * 100;
      const d = res.despues[k][i] * 100;
      const dd = Math.abs(d - a) < 5e-5 ? 0 : d - a;
      return [a.toFixed(3), d.toFixed(3), dd.toFixed(4)];
    });
    filas.push(
      [
        ds.cvegeo[i],
        ds.entidades[ds.ent[i]].nombre,
        ds.municipio[i],
        Math.round(ds.pob[i]),
        ds.metaPvb[i],
        origen,
        res.viviendas[i],
        Math.round(res.beneficiarios[i]),
        Math.round(res.costo[i]),
        ...ind,
      ]
        .map(esc)
        .join(','),
    );
  }
  return filas.join('\n');
}

export function descargar(nombre: string, contenido: string): void {
  const blob = new Blob(['﻿', contenido], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
