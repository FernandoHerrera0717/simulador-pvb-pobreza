import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { LoaderCircle } from 'lucide-react';
import { PARAMS_BASE, agregadoDe, sensibilidadDemografica, simular, type Modo, type SimParams } from './engine';
import { useAppData } from './hooks/useAppData';
import { TopBar } from './components/TopBar';
import { DemoBanner } from './components/DemoBanner';
import { KpiCards } from './components/KpiCards';
import { ControlPanel } from './components/ControlPanel';
import { MapView, type CapaId } from './components/MapView';
import { MunicipioPanel } from './components/MunicipioPanel';
import { MethodologyModal } from './components/MethodologyModal';
import { AntesDespues, Cascada, Dispersion, Panel, Sensibilidad } from './components/charts/Charts';
import { csvResultados, descargar } from './lib/csv';

export default function App() {
  const { data, error } = useAppData();
  const [params, setParams] = useState<SimParams>(PARAMS_BASE);
  const [ent, setEnt] = useState<number | null>(null);
  const [sel, setSel] = useState<number | null>(null);
  const [foco, setFoco] = useState<{ idx: number; seq: number } | null>(null);
  const [capa, setCapa] = useState<CapaId>('red_pobreza');
  const [panel, setPanel] = useState(true);
  const [metodologia, setMetodologia] = useState(false);

  const p = useDeferredValue(params);
  const res = useMemo(() => (data ? simular(data.ds, p) : null), [data, p]);
  const pSens = useDeferredValue(p);
  const sens = useMemo(() => (data ? sensibilidadDemografica(data.ds, pSens, ent) : null), [data, pSens, ent]);

  const enfocar = useCallback(
    (i: number) => {
      setSel(i);
      setFoco((f) => ({ idx: i, seq: (f?.seq ?? 0) + 1 }));
    },
    [],
  );

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center">
        <div>
          <p className="font-semibold text-guinda">No se pudieron cargar los datos.</p>
          <p className="text-sm text-gray">{error}</p>
        </div>
      </div>
    );
  }
  if (!data || !res) {
    return (
      <div className="grid min-h-screen place-items-center bg-verde-dark text-white">
        <div className="flex items-center gap-3 text-sm">
          <LoaderCircle className="size-5 animate-spin text-arena" aria-hidden />
          Cargando 2,469 municipios, parámetros ENIGH y cartografía…
        </div>
      </div>
    );
  }

  const { ds, meta, geo } = data;
  const ag = agregadoDe(res, ent);
  const ambito = ent == null ? 'Nacional' : ds.entidades[ent].nombre;

  return (
    <div className="min-h-screen">
      <TopBar
        ds={ds}
        modo={params.modo}
        onModo={(m: Modo) => setParams({ ...params, modo: m })}
        ent={ent}
        onEnt={(e) => {
          setEnt(e);
          if (sel != null && e != null && ds.ent[sel] !== e) setSel(null);
        }}
        onMunicipio={enfocar}
        fechaCorte={meta.pvb.fecha_corte}
        onMetodologia={() => setMetodologia(true)}
        onCsv={() =>
          descargar(
            `simulacion_pvb_${ent == null ? 'nacional' : ds.entidades[ent].cve}_${params.modo}.csv`,
            csvResultados(ds, res, ent),
          )
        }
      />
      <DemoBanner meta={meta} />

      <div className="flex flex-col lg:flex-row">
        <ControlPanel params={params} onChange={setParams} res={res} abierto={panel} onToggle={() => setPanel(!panel)} />

        <main className="min-w-0 flex-1 space-y-3 p-3 lg:p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-ink">
              {ambito}{' '}
              <span className="text-sm font-normal text-gray">
                · {params.modo === 'meta' ? 'Meta oficial PVB' : 'Presupuesto restringido'} · línea base CONEVAL 2020
              </span>
            </h2>
            {params !== p && <span className="text-xs text-gray">Recalculando…</span>}
          </div>

          <KpiCards ag={ag} res={res} />

          <div className="relative h-[560px]">
            <MapView
              geo={geo}
              ds={ds}
              res={res}
              capa={capa}
              onCapa={setCapa}
              ent={ent}
              sel={sel}
              foco={foco}
              onSelect={setSel}
            />
            {sel != null && <MunicipioPanel ds={ds} res={res} i={sel} onClose={() => setSel(null)} />}
          </div>

          <div className="grid gap-3 xl:grid-cols-2">
            <Panel titulo="Recomposición de la población" subtitulo={`Cambio en personas por categoría CONEVAL · ${ambito}`}>
              <Cascada ag={ag} />
            </Panel>
            <Panel titulo="Indicadores antes y después" subtitulo={`Porcentaje de la población · ${ambito}`}>
              <AntesDespues ag={ag} />
            </Panel>
            <Panel
              titulo="Pobreza inicial contra reducción"
              subtitulo="Cada punto es un municipio con viviendas (tamaño ∝ viviendas; gris = meta demo). Clic para ver detalle."
            >
              <Dispersion ds={ds} res={res} ent={ent} sel={sel} onSelect={enfocar} />
            </Panel>
            <Panel
              titulo="Sensibilidad demográfica"
              subtitulo={`Personas que salen de pobreza por cada 1,000 viviendas al priorizar cada grupo (×3) · ${ambito}`}
            >
              <Sensibilidad datos={sens} />
            </Panel>
          </div>

          <footer className="pt-2 pb-4 text-center text-[11px] text-gray">
            Microsimulación con fines académicos. CONEVAL 2020 · ENIGH 2020 · Censo 2020 · Infonavit PVB. Sin backend,
            sin costos: todo se calcula en tu navegador.
          </footer>
        </main>
      </div>

      {metodologia && <MethodologyModal meta={meta} onClose={() => setMetodologia(false)} />}
    </div>
  );
}
