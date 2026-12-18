import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Layers } from 'lucide-react';
import type { Dataset, SimResult } from '../engine';
import type { Geo } from '../hooks/useAppData';
import { C, RAMPA_META, RAMPA_POBREZA, clase, cortesCuantiles } from '../lib/colors';
import { fmtDec, fmtInt, fmtPct, fmtPp } from '../lib/format';

export type CapaId = 'pobreza' | 'red_pobreza' | 'red_extrema' | 'calidad' | 'viviendas';

export const CAPAS: { id: CapaId; nombre: string; unidad: string; rampa: 'pobreza' | 'meta' }[] = [
  { id: 'pobreza', nombre: 'Pobreza (después)', unidad: '%', rampa: 'pobreza' },
  { id: 'red_pobreza', nombre: 'Reducción de pobreza', unidad: 'pp', rampa: 'meta' },
  { id: 'red_extrema', nombre: 'Reducción de pobreza extrema', unidad: 'pp', rampa: 'meta' },
  { id: 'calidad', nombre: 'Carencia calidad y espacios (después)', unidad: '%', rampa: 'pobreza' },
  { id: 'viviendas', nombre: 'Viviendas PVB por 1,000 hab.', unidad: '‰', rampa: 'meta' },
];

interface Props {
  geo: Geo;
  ds: Dataset;
  res: SimResult;
  capa: CapaId;
  onCapa: (c: CapaId) => void;
  ent: number | null;
  sel: number | null;
  /** Municipio al que hacer zoom (cambia `seq` para repetir). */
  foco: { idx: number; seq: number } | null;
  onSelect: (i: number) => void;
}

/** Ruido de punto flotante (< 1e-6 pp) cuenta como «sin cambio». */
const limpia = (v: number) => (Math.abs(v) < 1e-6 ? 0 : v);

function valorCapa(capa: CapaId, ds: Dataset, res: SimResult, i: number): number {
  switch (capa) {
    case 'pobreza':
      return res.despues.pobreza[i] * 100;
    case 'red_pobreza':
      return limpia((ds.base.pobreza[i] - res.despues.pobreza[i]) * 100);
    case 'red_extrema':
      return limpia((ds.base.extrema[i] - res.despues.extrema[i]) * 100);
    case 'calidad':
      return res.despues.calidad_viv[i] * 100;
    case 'viviendas':
      return ds.pob[i] > 0 ? (res.viviendas[i] / ds.pob[i]) * 1000 : 0;
  }
}

export function MapView({ geo, ds, res, capa, onCapa, ent, sel, foco, onSelect }: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const capasRef = useRef<(L.Path | null)[]>([]);
  const estadosRef = useRef<Map<string, L.Layer & { getBounds(): L.LatLngBounds }>>(new Map());
  const baseRef = useRef<L.TileLayer | null>(null);
  const [mapaBase, setMapaBase] = useState(false);

  const idxPorCve = useMemo(() => new Map(ds.cvegeo.map((c, i) => [c, i])), [ds]);

  const { valores, cortes, colores } = useMemo(() => {
    const def = CAPAS.find((c) => c.id === capa)!;
    const valores = Array.from({ length: ds.n }, (_, i) => valorCapa(capa, ds, res, i));
    const cortes =
      capa === 'pobreza' ? [20, 40, 60, 80] : capa === 'calidad' ? [5, 10, 20, 30] : cortesCuantiles(valores, 4);
    const colores = def.rampa === 'pobreza' ? RAMPA_POBREZA : RAMPA_META;
    return { valores, cortes, colores };
  }, [capa, ds, res]);

  // Estado vivo para callbacks de Leaflet (tooltip, estilos) sin recrear capas.
  const vivo = useRef({ valores, cortes, colores, capa, res, sel, onSelect });
  vivo.current = { valores, cortes, colores, capa, res, sel, onSelect };

  const colorDe = (i: number) => {
    const { valores: v, cortes: c, colores: col, capa: k } = vivo.current;
    if (k !== 'pobreza' && k !== 'calidad' && v[i] <= 1e-9) return C.sinDato;
    return col[Math.min(clase(v[i], c), col.length - 1)];
  };
  const estilo = (i: number): L.PathOptions => {
    const s = vivo.current.sel === i;
    return {
      fillColor: colorDe(i),
      fillOpacity: 0.92,
      color: s ? C.guinda : '#ffffff',
      weight: s ? 2.5 : 0.25,
      opacity: s ? 1 : 0.7,
    };
  };

  // Inicialización (una sola vez).
  useEffect(() => {
    if (!divRef.current || mapRef.current) return;
    const map = L.map(divRef.current, {
      preferCanvas: true,
      zoomControl: false,
      // La rueda no hace zoom hasta hacer clic en el mapa (así se puede desplazar la página).
      scrollWheelZoom: false,
      renderer: L.canvas({ padding: 0.3, tolerance: 2 }),
      zoomSnap: 0.25,
      minZoom: 4,
      maxZoom: 12,
      attributionControl: true,
    });
    map.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'topright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);
    map.on('click', () => map.scrollWheelZoom.enable());
    map.on('mouseout', () => map.scrollWheelZoom.disable());
    map.attributionControl.addAttribution('Marco Geoestadístico 2020 © INEGI · CONEVAL 2020');
    capasRef.current = new Array(ds.n).fill(null);

    const capaMun = L.geoJSON(geo.municipios, {
      style: (f) => {
        const i = idxPorCve.get(f?.properties.CVEGEO);
        return i == null ? { fillColor: C.sinDato, weight: 0.25, color: '#fff' } : estilo(i);
      },
      onEachFeature: (f, layer) => {
        const i = idxPorCve.get(f.properties.CVEGEO);
        if (i == null) return;
        const path = layer as L.Path;
        capasRef.current[i] = path;
        path.bindTooltip(() => tooltipHtml(i), { sticky: true, direction: 'top', offset: [0, -8], className: 'pvb-tooltip' });
        path.on('mouseover', () => path.setStyle({ weight: 2, color: C.ink, opacity: 1 }));
        path.on('mouseout', () => path.setStyle(estilo(i)));
        path.on('click', () => vivo.current.onSelect(i));
      },
    }).addTo(map);

    L.geoJSON(geo.estados, {
      interactive: false,
      style: { fill: false, color: C.ink, weight: 0.9, opacity: 0.55 },
      onEachFeature: (f, layer) => estadosRef.current.set(f.properties.CVE_ENT, layer as L.Polygon),
    }).addTo(map);

    map.fitBounds(capaMun.getBounds(), { padding: [8, 8] });
    mapRef.current = map;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(divRef.current);
    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function tooltipHtml(i: number): string {
    const { res: r } = vivo.current;
    const ent = ds.entidades[ds.ent[i]].nombre;
    const fila = (k: string, a: string, b: string) =>
      `<tr><td>${k}</td><td class="n">${a}</td><td class="n">${b}</td></tr>`;
    return `<div class="tt-t">${ds.municipio[i]}</div><div class="tt-s">${ent} · ${fmtInt(ds.pob[i])} hab.</div>
      <table><tr class="h"><td></td><td class="n">Antes</td><td class="n">Después</td></tr>
      ${fila('Pobreza', fmtPct(ds.base.pobreza[i]), fmtPct(r.despues.pobreza[i]))}
      ${fila('Extrema', fmtPct(ds.base.extrema[i]), fmtPct(r.despues.extrema[i]))}
      ${fila('Calidad viv.', fmtPct(ds.base.calidad_viv[i]), fmtPct(r.despues.calidad_viv[i]))}
      </table>
      <div class="tt-f">${fmtInt(r.viviendas[i])} viviendas${ds.metaDemo[i] ? ' (meta demo)' : ''} · Δ pobreza ${fmtPp(
        (r.despues.pobreza[i] - ds.base.pobreza[i]) * 100,
      )}</div>`;
  }

  // Recolorear cuando cambian resultados, capa o selección.
  useEffect(() => {
    capasRef.current.forEach((l, i) => l?.setStyle(estilo(i)));
    if (sel != null) capasRef.current[sel]?.bringToFront();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valores, cortes, colores, sel]);

  // Zoom a la entidad.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (ent == null) {
      const b = L.latLngBounds([14.5, -118.4], [32.7, -86.7]);
      map.flyToBounds(b, { padding: [8, 8], duration: 0.6 });
    } else {
      const capaEst = estadosRef.current.get(ds.entidades[ent].cve);
      if (capaEst) map.flyToBounds(capaEst.getBounds(), { padding: [16, 16], duration: 0.6 });
    }
  }, [ent, ds]);

  // Zoom a un municipio buscado.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !foco) return;
    const l = capasRef.current[foco.idx] as unknown as { getBounds?: () => L.LatLngBounds } | null;
    if (l?.getBounds) map.flyToBounds(l.getBounds(), { maxZoom: 9, padding: [40, 40], duration: 0.6 });
  }, [foco]);

  // Mapa base opcional (OpenStreetMap, gratuito, sin token).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (mapaBase && !baseRef.current) {
      baseRef.current = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© colaboradores de OpenStreetMap',
        opacity: 0.45,
        maxZoom: 12,
      }).addTo(map);
      baseRef.current.bringToBack();
    } else if (!mapaBase && baseRef.current) {
      baseRef.current.remove();
      baseRef.current = null;
    }
  }, [mapaBase]);

  const def = CAPAS.find((c) => c.id === capa)!;
  const fmtCorte = (v: number) =>
    v >= 10 ? fmtDec(v, 0) : new Intl.NumberFormat('es-MX', { maximumSignificantDigits: 2 }).format(v);
  const etiquetas = colores.slice(0, cortes.length + 1).map((_, k) => {
    if (k === 0) return `< ${fmtCorte(cortes[0])}`;
    if (k === cortes.length) return `≥ ${fmtCorte(cortes[k - 1])}`;
    return `${fmtCorte(cortes[k - 1])} – ${fmtCorte(cortes[k])}`;
  });

  return (
    <div className="relative h-full min-h-[420px] overflow-hidden rounded-lg border border-black/5 bg-white">
      <div ref={divRef} className="absolute inset-0 bg-paper" role="region" aria-label="Mapa coroplético municipal" />

      <div className="absolute top-2.5 left-2.5 z-[500] flex max-w-[calc(100%-4rem)] flex-wrap gap-1 rounded-md bg-white/95 p-1 shadow-md">
        {CAPAS.map((c) => (
          <button
            key={c.id}
            onClick={() => onCapa(c.id)}
            aria-pressed={capa === c.id}
            className={`rounded px-2 py-1 text-[11px] font-medium transition ${
              capa === c.id ? 'bg-verde-dark text-white' : 'text-ink hover:bg-paper'
            }`}
          >
            {c.nombre}
          </button>
        ))}
      </div>

      <div className="absolute bottom-6 left-2.5 z-[500] rounded-md bg-white/95 p-2.5 text-[11px] shadow-md">
        <div className="mb-1.5 font-semibold text-ink">
          {def.nombre} <span className="font-normal text-gray">({def.unidad})</span>
        </div>
        <ul className="space-y-0.5">
          {(def.rampa === 'meta' ? [{ c: C.sinDato, t: 'Sin viviendas / sin cambio' }] : []).map((x) => (
            <li key={x.t} className="flex items-center gap-1.5">
              <span className="inline-block h-3 w-5 rounded-xs border border-black/10" style={{ background: x.c }} />
              {x.t}
            </li>
          ))}
          {etiquetas.map((t, k) => (
            <li key={t} className="num flex items-center gap-1.5">
              <span className="inline-block h-3 w-5 rounded-xs" style={{ background: colores[k] }} />
              {t}
            </li>
          ))}
        </ul>
        <label className="mt-2 flex items-center gap-1.5 border-t border-black/5 pt-1.5 text-gray">
          <Layers className="size-3" aria-hidden />
          <input type="checkbox" className="size-3 accent-verde" checked={mapaBase} onChange={(e) => setMapaBase(e.target.checked)} />
          Mapa base OSM (opcional)
        </label>
      </div>
    </div>
  );
}
