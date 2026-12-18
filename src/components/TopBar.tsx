import { useMemo, useRef, useState } from 'react';
import { BookOpen, CalendarDays, Download, Home, Search } from 'lucide-react';
import type { Dataset, Modo } from '../engine';
import { fmtFecha, normaliza } from '../lib/format';

interface Props {
  ds: Dataset;
  modo: Modo;
  onModo: (m: Modo) => void;
  ent: number | null;
  onEnt: (e: number | null) => void;
  onMunicipio: (i: number) => void;
  fechaCorte: string | null;
  onMetodologia: () => void;
  onCsv: () => void;
}

export function TopBar(p: Props) {
  const [q, setQ] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  const indice = useMemo(
    () => p.ds.municipio.map((m, i) => `${normaliza(m)} ${normaliza(p.ds.entidades[p.ds.ent[i]].nombre)} ${p.ds.cvegeo[i]}`),
    [p.ds],
  );
  const resultados = useMemo(() => {
    const t = normaliza(q.trim());
    if (t.length < 2) return [];
    const partes = t.split(/\s+/);
    const out: number[] = [];
    for (let i = 0; i < indice.length && out.length < 12; i++) {
      if (partes.every((x) => indice[i].includes(x))) out.push(i);
    }
    return out;
  }, [q, indice]);

  const elegir = (i: number) => {
    p.onMunicipio(i);
    setQ('');
    setAbierto(false);
    ref.current?.blur();
  };

  return (
    <header className="sticky top-0 z-[1100] bg-verde-dark text-white shadow-md">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-md bg-guinda">
            <Home className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 leading-tight">
            <h1 className="truncate text-[15px] font-semibold">Simulador de Impacto del PVB</h1>
            <p className="truncate text-xs text-arena">Programa de Vivienda para el Bienestar · Pobreza multidimensional municipal</p>
          </div>
        </div>

        <div role="radiogroup" aria-label="Modo de simulación" className="flex rounded-md bg-white/10 p-0.5 text-xs font-medium">
          {(
            [
              ['meta', 'Meta oficial PVB'],
              ['presupuesto', 'Presupuesto restringido'],
            ] as const
          ).map(([m, t]) => (
            <button
              key={m}
              role="radio"
              aria-checked={p.modo === m}
              onClick={() => p.onModo(m)}
              className={`rounded px-3 py-1.5 transition ${p.modo === m ? 'bg-arena text-verde-dark' : 'text-white/85 hover:bg-white/10'}`}
            >
              {t}
            </button>
          ))}
        </div>

        <select
          aria-label="Entidad federativa"
          value={p.ent ?? ''}
          onChange={(e) => p.onEnt(e.target.value === '' ? null : Number(e.target.value))}
          className="rounded-md border border-white/20 bg-white/10 px-2 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-arena [&>option]:text-ink"
        >
          <option value="">Nacional</option>
          {p.ds.entidades.map((e, i) => (
            <option key={e.cve} value={i}>
              {e.nombre}
            </option>
          ))}
        </select>

        <div className="relative min-w-52 flex-1 sm:max-w-80">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-white/60" aria-hidden />
          <input
            ref={ref}
            type="search"
            value={q}
            placeholder="Buscar municipio…"
            aria-label="Buscar municipio"
            onChange={(e) => {
              setQ(e.target.value);
              setAbierto(true);
              setActivo(0);
            }}
            onFocus={() => setAbierto(true)}
            onBlur={() => setTimeout(() => setAbierto(false), 150)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setActivo((a) => Math.min(a + 1, resultados.length - 1));
              else if (e.key === 'ArrowUp') setActivo((a) => Math.max(a - 1, 0));
              else if (e.key === 'Enter' && resultados[activo] != null) elegir(resultados[activo]);
              else if (e.key === 'Escape') setAbierto(false);
            }}
            className="w-full rounded-md border border-white/20 bg-white/10 py-1.5 pr-2 pl-8 text-xs text-white placeholder:text-white/55 focus:outline-none focus:ring-2 focus:ring-arena"
          />
          {abierto && resultados.length > 0 && (
            <ul className="absolute top-full right-0 left-0 mt-1 max-h-72 overflow-auto rounded-md border border-black/10 bg-white py-1 text-xs text-ink shadow-lg">
              {resultados.map((i, k) => (
                <li key={i}>
                  <button
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => elegir(i)}
                    className={`flex w-full items-baseline justify-between gap-2 px-3 py-1.5 text-left ${k === activo ? 'bg-arena/40' : 'hover:bg-paper'}`}
                  >
                    <span className="font-medium">{p.ds.municipio[i]}</span>
                    <span className="shrink-0 text-gray">{p.ds.entidades[p.ds.ent[i]].nombre}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span
            className="hidden items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-arena md:flex"
            title="Fecha de corte de las metas PVB (Infonavit)"
          >
            <CalendarDays className="size-3.5" aria-hidden />
            Metas al {fmtFecha(p.fechaCorte)}
          </span>
          <button
            onClick={p.onMetodologia}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs hover:bg-white/10"
          >
            <BookOpen className="size-4" aria-hidden />
            <span className="hidden sm:inline">Metodología</span>
          </button>
          <button
            onClick={p.onCsv}
            className="flex items-center gap-1.5 rounded-md bg-guinda px-2.5 py-1.5 text-xs font-medium hover:bg-guinda-dark"
          >
            <Download className="size-4" aria-hidden />
            <span className="hidden sm:inline">CSV</span>
          </button>
        </div>
      </div>
    </header>
  );
}
