import { useMemo, type ReactNode } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import { delta, type Agregado, type Dataset, type Indicador, type PuntoSensibilidad, type SimResult } from '../../engine';
import { C } from '../../lib/colors';
import { ETIQUETA_CORTA, ETIQUETA_GRUPO } from '../../lib/labels';
import { fmtDec, fmtInt, fmtPct, fmtPp, fmtSigned } from '../../lib/format';
import { EChart } from './EChart';

const TXT = { color: C.ink, fontSize: 11, fontFamily: 'Inter, Segoe UI, system-ui, sans-serif' };
const EJE = {
  axisLine: { lineStyle: { color: '#d6d6d3' } },
  axisTick: { show: false },
  axisLabel: { ...TXT, color: '#5f6163' },
  splitLine: { lineStyle: { color: '#ececea' } },
};
const TOOLTIP = {
  backgroundColor: '#fff',
  borderColor: '#e2e2df',
  textStyle: { ...TXT, fontSize: 12 },
  extraCssText: 'box-shadow:0 4px 14px rgba(0,0,0,.12);font-variant-numeric:tabular-nums;',
};
const compacto = (v: number) => {
  const a = Math.abs(v);
  const s = v < 0 ? '−' : '';
  return a >= 1e6 ? `${s}${fmtDec(a / 1e6)} M` : a >= 1e3 ? `${s}${fmtDec(a / 1e3, 0)} mil` : `${s}${fmtInt(a)}`;
};
const compactoSigno = (v: number) => (v > 0 ? '+' : '') + compacto(v);

export function Panel({ titulo, subtitulo, children }: { titulo: string; subtitulo: string; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-black/5 bg-white p-3.5">
      <h3 className="text-[13px] font-semibold text-ink">{titulo}</h3>
      <p className="mb-1 text-[11px] text-gray">{subtitulo}</p>
      {children}
    </section>
  );
}

/* --------------------------- 1. Cascada ---------------------------- */

export function Cascada({ ag }: { ag: Agregado }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const d = (k: Indicador) => ag.despues[k] - ag.antes[k];
    const pasos: { n: string; v: number; total?: boolean }[] = [
      { n: 'Pobreza extrema', v: d('extrema') },
      { n: 'Pobreza moderada', v: d('moderada') },
      { n: 'Δ Pobreza total', v: d('pobreza'), total: true },
      { n: 'Vul. ingresos', v: d('vul_ing') },
      { n: 'Vul. carencias', v: d('vul_car') },
      { n: 'No pobre ni vul.', v: d('no_pobre') },
    ];
    let acum = 0;
    const base: number[] = [];
    const barras: { value: number; itemStyle: { color: string }; real: number }[] = [];
    for (const p of pasos) {
      if (p.total) {
        base.push(Math.min(0, p.v));
        barras.push({ value: Math.abs(p.v), real: p.v, itemStyle: { color: C.guindaDark } });
        continue;
      }
      const ini = acum;
      acum += p.v;
      base.push(Math.min(ini, acum));
      barras.push({ value: Math.abs(p.v), real: p.v, itemStyle: { color: p.v < 0 ? C.verde : C.oro } });
    }
    return {
      grid: { left: 64, right: 12, top: 16, bottom: 46 },
      tooltip: {
        ...TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const p = pasos[ps[0].dataIndex];
          return `<b>${p.n}</b><br/>${fmtSigned(p.v)} personas`;
        },
      },
      xAxis: { type: 'category', data: pasos.map((p) => p.n), ...EJE, axisLabel: { ...EJE.axisLabel, interval: 0, rotate: 20 } },
      yAxis: { type: 'value', ...EJE, axisLabel: { ...EJE.axisLabel, formatter: compacto } },
      series: [
        {
          type: 'bar',
          stack: 'w',
          stackStrategy: 'all',
          data: base,
          itemStyle: { color: 'transparent' },
          emphasis: { disabled: true },
          silent: true,
        },
        {
          type: 'bar',
          stack: 'w',
          stackStrategy: 'all',
          data: barras,
          barMaxWidth: 46,
          label: {
            show: true,
            position: 'top',
            ...TXT,
            fontSize: 10,
            formatter: (p: { data: { real: number } }) => compactoSigno(p.data.real),
          },
        },
      ],
    };
  }, [ag]);
  return <EChart option={option} ariaLabel="Gráfica de cascada de la recomposición de la población por categoría CONEVAL" />;
}

/* ------------------------ 2. Antes / después ----------------------- */

const IND_BARRAS: Indicador[] = ['pobreza', 'extrema', 'moderada', 'vul_car', 'vul_ing', 'calidad_viv', 'servicios_viv', 'salud', 'plpi', 'plpe'];

export function AntesDespues({ ag }: { ag: Agregado }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const ds = IND_BARRAS.map((k) => delta(ag, k));
    return {
      grid: { left: 112, right: 64, top: 26, bottom: 20 },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: TXT },
      tooltip: {
        ...TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const i = ps[0].dataIndex;
          const d = ds[i];
          return `<b>${ETIQUETA_CORTA[IND_BARRAS[i]]}</b><br/>Antes: ${fmtPct(d.antesPct / 100, 2)}<br/>Después: ${fmtPct(
            d.despuesPct / 100,
            2,
          )}<br/>Cambio: ${fmtPp(d.pp)} (${fmtSigned(d.personas)} personas)`;
        },
      },
      xAxis: { type: 'value', ...EJE, axisLabel: { ...EJE.axisLabel, formatter: (v: number) => `${v} %` } },
      yAxis: { type: 'category', inverse: true, data: IND_BARRAS.map((k) => ETIQUETA_CORTA[k]), ...EJE },
      series: [
        { name: 'Antes', type: 'bar', data: ds.map((d) => d.antesPct), itemStyle: { color: C.arena }, barGap: '10%', barMaxWidth: 10 },
        {
          name: 'Después',
          type: 'bar',
          data: ds.map((d) => d.despuesPct),
          itemStyle: { color: C.guinda },
          barMaxWidth: 10,
          label: {
            show: true,
            position: 'right',
            ...TXT,
            fontSize: 10,
            color: C.verde,
            formatter: (p: { dataIndex: number }) => fmtPp(ds[p.dataIndex].pp),
          },
        },
      ],
    };
  }, [ag]);
  return <EChart option={option} className="h-80" ariaLabel="Barras de indicadores antes y después del programa" />;
}

/* --------------------------- 3. Dispersión ------------------------- */

export function Dispersion({
  ds,
  res,
  ent,
  sel,
  onSelect,
}: {
  ds: Dataset;
  res: SimResult;
  ent: number | null;
  sel: number | null;
  onSelect: (i: number) => void;
}) {
  const { option, idx } = useMemo(() => {
    const idx: number[] = [];
    const puntos: { value: [number, number, number]; itemStyle?: object }[] = [];
    let maxV = 1;
    for (let i = 0; i < ds.n; i++) if (res.viviendas[i] > maxV) maxV = res.viviendas[i];
    for (let i = 0; i < ds.n; i++) {
      if (res.viviendas[i] <= 0 || (ent != null && ds.ent[i] !== ent)) continue;
      idx.push(i);
      const red = (ds.base.pobreza[i] - res.despues.pobreza[i]) * 100;
      puntos.push({
        value: [ds.base.pobreza[i] * 100, red, res.viviendas[i]],
        itemStyle:
          i === sel
            ? { color: C.guinda, borderColor: C.ink, borderWidth: 1.5, opacity: 1 }
            : ds.metaDemo[i]
              ? { color: C.gray, opacity: 0.45 }
              : undefined,
      });
    }
    const option: EChartsCoreOption = {
      grid: { left: 52, right: 16, top: 14, bottom: 40 },
      tooltip: {
        ...TOOLTIP,
        trigger: 'item',
        formatter: (p: { dataIndex: number }) => {
          const i = idx[p.dataIndex];
          return `<b>${ds.municipio[i]}</b>, ${ds.entidades[ds.ent[i]].nombre}<br/>Pobreza base: ${fmtPct(ds.base.pobreza[i])}<br/>Reducción: ${fmtPp(
            (res.despues.pobreza[i] - ds.base.pobreza[i]) * 100,
          )}<br/>Viviendas: ${fmtInt(res.viviendas[i])}${ds.metaDemo[i] ? ' (meta demo)' : ''}`;
        },
      },
      xAxis: {
        type: 'value',
        name: 'Pobreza 2020 (%)',
        nameLocation: 'middle',
        nameGap: 26,
        nameTextStyle: TXT,
        min: 0,
        max: 100,
        ...EJE,
      },
      yAxis: {
        type: 'value',
        name: 'Reducción (pp)',
        nameTextStyle: { ...TXT, align: 'left' },
        ...EJE,
        axisLabel: { ...EJE.axisLabel, formatter: (v: number) => fmtDec(v, 2) },
      },
      series: [
        {
          type: 'scatter',
          data: puntos,
          symbolSize: (v: number[]) => 4 + 22 * Math.sqrt(v[2] / maxV),
          itemStyle: { color: C.verde, opacity: 0.7, borderColor: '#fff', borderWidth: 0.5 },
          emphasis: { itemStyle: { color: C.guinda, opacity: 1 } },
        },
      ],
    };
    return { option, idx };
  }, [ds, res, ent, sel]);

  return (
    <EChart
      option={option}
      onClick={(p) => idx[p.dataIndex] != null && onSelect(idx[p.dataIndex])}
      ariaLabel="Dispersión de municipios: pobreza base contra reducción de pobreza"
    />
  );
}

/* --------------------------- 4. Sensibilidad ----------------------- */

export function Sensibilidad({ datos }: { datos: PuntoSensibilidad[] | null }) {
  const option = useMemo<EChartsCoreOption>(() => {
    const d = datos ?? [];
    const nombre = (p: PuntoSensibilidad['perfil']) => (p === 'general' ? 'General' : ETIQUETA_GRUPO[p]);
    return {
      grid: { left: 150, right: 54, top: 26, bottom: 20 },
      legend: { top: 0, right: 0, itemWidth: 10, itemHeight: 10, textStyle: TXT },
      tooltip: {
        ...TOOLTIP,
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        formatter: (ps: { dataIndex: number }[]) => {
          const x = d[ps[0].dataIndex];
          return `<b>${nombre(x.perfil)}</b><br/>Por cada 1,000 viviendas:<br/>· ${fmtDec(x.pobrezaPor1000)} personas salen de pobreza (${fmtPp(
            -x.ppPor1000,
            4,
          )})<br/>· ${fmtDec(x.extremaPor1000)} salen de pobreza extrema${
            x.perfil === 'general' ? '' : `<br/>Participación del grupo: ${fmtPct(x.participacionGrupo)}`
          }`;
        },
      },
      xAxis: { type: 'value', ...EJE },
      yAxis: { type: 'category', inverse: true, data: d.map((x) => nombre(x.perfil)), ...EJE },
      series: [
        {
          name: 'Pobreza',
          type: 'bar',
          itemStyle: { color: C.guinda },
          data: d.map((x, k) => ({ value: x.pobrezaPor1000, itemStyle: { color: k === 0 ? C.gray : C.guinda } })),
          barMaxWidth: 12,
          label: { show: true, position: 'right', ...TXT, fontSize: 10, formatter: (p: { value: number }) => fmtDec(p.value) },
        },
        {
          name: 'Pobreza extrema',
          type: 'bar',
          data: d.map((x) => x.extremaPor1000),
          itemStyle: { color: C.oro },
          barMaxWidth: 12,
          label: { show: true, position: 'right', ...TXT, fontSize: 10, formatter: (p: { value: number }) => fmtDec(p.value) },
        },
      ],
    };
  }, [datos]);
  return <EChart option={option} ariaLabel="Sensibilidad demográfica: personas que salen de pobreza por cada mil viviendas según el grupo priorizado" />;
}
