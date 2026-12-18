import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, PanelLeftClose, PanelLeftOpen, RotateCcw, Sparkles } from 'lucide-react';
import {
  CATEGORIAS,
  ESCENARIOS_1CLIC,
  GRUPOS,
  PARAMS_BASE,
  costoPromedio,
  type Categoria,
  type CriterioPriorizacion,
  type Grupo,
  type SimParams,
  type SimResult,
} from '../engine';
import { RAMPA_POBREZA } from '../lib/colors';
import { CRITERIOS, ETIQUETA_CATEGORIA, ETIQUETA_GRUPO } from '../lib/labels';
import { fmtDec, fmtInt, fmtMxn, fmtPct } from '../lib/format';

interface Props {
  params: SimParams;
  onChange: (p: SimParams) => void;
  res: SimResult | null;
  abierto: boolean;
  onToggle: () => void;
}

/* ------------------------------------------------------------------ */

function Slider(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  fmt: (v: number) => string;
  ayuda?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className={`space-y-1 ${props.disabled ? 'opacity-40' : ''}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-xs text-ink/85">
          {props.label}
        </label>
        <output htmlFor={id} className="num shrink-0 text-xs font-semibold text-verde-dark">
          {props.fmt(props.value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="w-full accent-guinda"
      />
      {props.ayuda && <p className="text-[10.5px] leading-snug text-gray">{props.ayuda}</p>}
    </div>
  );
}

function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={`flex items-center gap-2 text-xs text-ink/85 ${props.disabled ? 'opacity-40' : ''}`}>
      <input
        type="checkbox"
        className="size-3.5 accent-guinda"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      {props.label}
    </label>
  );
}

function Acordeon({ titulo, children, inicial = false }: { titulo: string; children: ReactNode; inicial?: boolean }) {
  const [abierto, setAbierto] = useState(
    () => inicial && (typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches),
  );
  const id = useId();
  return (
    <section className="border-b border-black/5">
      <h3>
        <button
          aria-expanded={abierto}
          aria-controls={id}
          onClick={() => setAbierto(!abierto)}
          className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[13px] font-semibold text-verde-dark hover:bg-paper"
        >
          {titulo}
          <ChevronDown className={`size-4 transition-transform ${abierto ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      </h3>
      <div id={id} hidden={!abierto} className="space-y-3.5 px-4 pt-1 pb-4">
        {children}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

const iguales = (a: SimParams, b: SimParams) => JSON.stringify(a) === JSON.stringify(b);

export function ControlPanel({ params: p, onChange, res, abierto, onToggle }: Props) {
  const set = <K extends keyof SimParams>(k: K, v: SimParams[K]) => onChange({ ...p, [k]: v });
  const setFoc = (c: Categoria, v: number) => set('focalizacion', { ...p.focalizacion, [c]: v });
  const setDem = (g: Grupo, v: number) => set('demografia', { ...p.demografia, [g]: v });

  const totalFoc = CATEGORIAS.reduce((s, c) => s + p.focalizacion[c], 0) || 1;
  const presupuesto = p.modo === 'presupuesto';

  if (!abierto) {
    return (
      <aside className="hidden shrink-0 border-r border-black/5 bg-white lg:block">
        <button
          onClick={onToggle}
          className="m-2 rounded-md p-2 text-verde-dark hover:bg-paper"
          aria-label="Mostrar panel de parámetros"
          title="Mostrar parámetros"
        >
          <PanelLeftOpen className="size-5" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Parámetros de simulación"
      className="w-full shrink-0 border-black/5 bg-white lg:sticky lg:top-[57px] lg:h-[calc(100vh-57px)] lg:w-80 lg:overflow-y-auto lg:border-r"
    >
      <div className="flex items-center justify-between px-4 pt-3 pb-2">
        <h2 className="text-sm font-semibold text-ink">Parámetros</h2>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChange(PARAMS_BASE)}
            disabled={iguales(p, PARAMS_BASE)}
            className="flex items-center gap-1 rounded-md border border-black/10 px-2 py-1 text-[11px] font-medium text-ink hover:bg-paper disabled:opacity-40"
          >
            <RotateCcw className="size-3.5" aria-hidden /> Restaurar base
          </button>
          <button
            onClick={onToggle}
            className="hidden rounded-md p-1.5 text-gray hover:bg-paper lg:block"
            aria-label="Ocultar panel de parámetros"
          >
            <PanelLeftClose className="size-4" />
          </button>
        </div>
      </div>

      <div className="space-y-1.5 px-4 pb-3">
        <p className="flex items-center gap-1 text-[11px] font-medium tracking-wide text-gray uppercase">
          <Sparkles className="size-3" aria-hidden /> Escenarios en un clic
        </p>
        {ESCENARIOS_1CLIC.map((e) => {
          const activo = iguales(p, e.params);
          return (
            <button
              key={e.id}
              onClick={() => onChange(e.params)}
              title={e.descripcion}
              aria-pressed={activo}
              className={`w-full rounded-md border px-3 py-2 text-left transition ${
                activo ? 'border-guinda bg-guinda/5' : 'border-black/10 hover:border-verde/50 hover:bg-paper'
              }`}
            >
              <span className={`block text-xs font-semibold ${activo ? 'text-guinda' : 'text-ink'}`}>{e.nombre}</span>
              <span className="block text-[10.5px] leading-snug text-gray">{e.descripcion}</span>
            </button>
          );
        })}
      </div>

      <div className="border-t border-black/5">
        <Acordeon titulo="Programa y presupuesto" inicial>
          <Slider
            label="Presupuesto total"
            value={p.presupuesto / 1e9}
            min={0}
            max={800}
            step={5}
            disabled={!presupuesto}
            onChange={(v) => set('presupuesto', v * 1e9)}
            fmt={(v) => `$${fmtInt(v)} mil mdp`}
            ayuda={
              presupuesto
                ? `Financia ⌊presupuesto / costo promedio⌋ = ${fmtInt(Math.floor(p.presupuesto / costoPromedio(p)))} viviendas.`
                : 'Activo en modo «Presupuesto restringido».'
            }
          />
          <Slider
            label="Costo unitario · vivienda nueva"
            value={p.costoUnitario}
            min={300_000}
            max={1_200_000}
            step={10_000}
            onChange={(v) => set('costoUnitario', v)}
            fmt={(v) => `$${fmtInt(v / 1000)} mil`}
          />
          <Slider
            label="Costo unitario · mejoramiento/ampliación"
            value={p.costoMejoramiento}
            min={30_000}
            max={400_000}
            step={5_000}
            onChange={(v) => set('costoMejoramiento', v)}
            fmt={(v) => `$${fmtInt(v / 1000)} mil`}
          />
          <Slider
            label="Vivienda nueva vs. mejoramiento"
            value={p.pctNueva}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => set('pctNueva', v)}
            fmt={(v) => `${fmtInt(v * 100)} % / ${fmtInt((1 - v) * 100)} %`}
            ayuda={`Costo promedio ponderado: ${fmtMxn(costoPromedio(p))} por acción.`}
          />
          <div className={`space-y-1 ${presupuesto ? '' : 'opacity-40'}`}>
            <label className="text-xs text-ink/85" htmlFor="criterio">
              Criterio de priorización municipal
            </label>
            <select
              id="criterio"
              value={p.criterio}
              disabled={!presupuesto}
              onChange={(e) => set('criterio', e.target.value as CriterioPriorizacion)}
              className="w-full rounded-md border border-black/15 bg-white px-2 py-1.5 text-xs focus:ring-2 focus:ring-verde/40 focus:outline-none"
            >
              {CRITERIOS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>
          </div>
          <Check
            label="Tope municipal = rezago habitacional"
            checked={p.topeRezago}
            disabled={!presupuesto}
            onChange={(v) => set('topeRezago', v)}
          />
        </Acordeon>

        <Acordeon titulo="Focalización (errores de inclusión/exclusión)">
          <p className="text-[10.5px] leading-snug text-gray">
            Peso relativo de cada categoría CONEVAL entre los beneficiarios; se normaliza a 100 %.
          </p>
          <div className="flex h-2.5 overflow-hidden rounded-full" aria-hidden>
            {CATEGORIAS.map((c, k) => (
              <div
                key={c}
                style={{
                  width: `${(p.focalizacion[c] / totalFoc) * 100}%`,
                  background: [RAMPA_POBREZA[4], RAMPA_POBREZA[3], RAMPA_POBREZA[2], RAMPA_POBREZA[1], '#9ec0b7'][k],
                }}
              />
            ))}
          </div>
          {CATEGORIAS.map((c) => (
            <Slider
              key={c}
              label={ETIQUETA_CATEGORIA[c]}
              value={p.focalizacion[c]}
              min={0}
              max={100}
              step={1}
              onChange={(v) => setFoc(c, v)}
              fmt={() => fmtPct(p.focalizacion[c] / totalFoc, 0)}
            />
          ))}
        </Acordeon>

        <Acordeon titulo="Prioridad demográfica">
          <p className="text-[10.5px] leading-snug text-gray">
            Razón de momios de asignación (1 = sin prioridad). Se combinan multiplicativamente por hogar (modelo
            logístico), así que las participaciones nunca rebasan 100 %.
          </p>
          {GRUPOS.map((g) => (
            <Slider
              key={g}
              label={ETIQUETA_GRUPO[g]}
              value={p.demografia[g]}
              min={1}
              max={5}
              step={0.1}
              onChange={(v) => setDem(g, v)}
              fmt={(v) => `×${fmtDec(v)}`}
              ayuda={res ? `Participación entre beneficiarios: ${fmtPct(res.beneficiariosGrupo[g])}` : undefined}
            />
          ))}
        </Acordeon>

        <Acordeon titulo="Efectos del programa">
          <Slider
            label="Cobertura de servicios básicos"
            value={p.coberturaServicios}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => set('coberturaServicios', v)}
            fmt={(v) => fmtPct(v, 0)}
            ayuda="Probabilidad de que la vivienda nueva tenga agua, drenaje, electricidad y combustible adecuados."
          />
          <Slider
            label="Ahorro en renta (elasticidad de ingreso)"
            value={p.elasticidadIngreso}
            min={0}
            max={0.25}
            step={0.01}
            onChange={(v) => set('elasticidadIngreso', v)}
            fmt={(v) => `${fmtInt(v * 100)} % de la LPI`}
            ayuda="Aumento del ingreso disponible per cápita; mueve hogares cercanos a la LPEI/LPI por encima de la línea."
          />
          <Check label="Aplicar ahorro solo a hogares que rentaban" checked={p.soloRenta} onChange={(v) => set('soloRenta', v)} />
          <Slider
            label="Multiplicador salud / cohesión"
            value={p.multiplicadorSalud}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => set('multiplicadorSalud', v)}
            fmt={(v) => (v === 0 ? 'apagado' : fmtPct(v, 0))}
            ayuda="Efecto indirecto: probabilidad de resolver la carencia de acceso a salud (0 = sin efecto)."
          />
          <Slider
            label="Efectividad del mejoramiento"
            value={p.efectividadMejoramiento}
            min={0}
            max={1}
            step={0.05}
            onChange={(v) => set('efectividadMejoramiento', v)}
            fmt={(v) => fmtPct(v, 0)}
          />
          <Check
            label="Tamaño de hogar del Censo 2020 (por municipio)"
            checked={p.tamHogar == null}
            onChange={(v) => set('tamHogar', v ? null : 3.6)}
          />
          {p.tamHogar != null && (
            <Slider
              label="Personas por vivienda"
              value={p.tamHogar}
              min={2}
              max={6}
              step={0.1}
              onChange={(v) => set('tamHogar', v)}
              fmt={(v) => fmtDec(v)}
            />
          )}
        </Acordeon>
      </div>
      <p className="px-4 py-3 text-[10.5px] text-gray num">
        Recalculo: {res ? `${fmtDec(res.tiempoMs)} ms` : '…'} · 2,469 municipios
      </p>
    </aside>
  );
}
