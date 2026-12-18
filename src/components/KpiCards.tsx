import type { ReactNode } from 'react';
import { Building2, HandCoins, HousePlus, Scale, TrendingDown, Users } from 'lucide-react';
import { delta, kpis, type Agregado, type SimResult } from '../engine';
import { fmtInt, fmtMxn, fmtPct, fmtPp, fmtSigned } from '../lib/format';

interface CardProps {
  icon: ReactNode;
  titulo: string;
  valor: string;
  detalle: ReactNode;
  tono?: 'verde' | 'guinda' | 'oro' | 'ink';
}

function Card({ icon, titulo, valor, detalle, tono = 'ink' }: CardProps) {
  const color = { verde: 'text-verde', guinda: 'text-guinda', oro: 'text-oro', ink: 'text-ink' }[tono];
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg border border-black/5 bg-white p-3 shadow-xs">
      <div className="flex items-start gap-1.5 text-[11px] leading-tight font-medium tracking-wide text-gray uppercase">
        <span className={`mt-px ${color}`}>{icon}</span>
        <span>{titulo}</span>
      </div>
      <div className={`num text-xl leading-tight font-semibold ${color}`}>{valor}</div>
      <div className="num text-[11px] leading-snug text-ink/70">{detalle}</div>
    </div>
  );
}

export function KpiCards({ ag, res }: { ag: Agregado; res: SimResult }) {
  const k = kpis(ag);
  const cv = delta(ag, 'calidad_viv');
  const costoPorPersona = k.pobreza.personas < 0 ? k.costo / -k.pobreza.personas : null;
  const esNacional = ag === res.nacional;
  return (
    <section aria-label="Indicadores clave" className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-6">
      <Card
        icon={<HousePlus className="size-3.5" />}
        titulo="Viviendas"
        valor={fmtInt(k.viviendas)}
        tono="verde"
        detalle={
          <>
            {res.params.modo === 'meta' ? `de ${fmtInt(k.meta)} de meta` : `costo prom. ${fmtMxn(res.costoPromedio)}`}
            {esNacional && res.viviendasNoColocadas > 0 && (
              <span className="block text-guinda">{fmtInt(res.viviendasNoColocadas)} sin colocar (topes)</span>
            )}
          </>
        }
      />
      <Card
        icon={<HandCoins className="size-3.5" />}
        titulo="Costo fiscal"
        valor={fmtMxn(k.costo)}
        detalle={<>{fmtInt(k.beneficiarios)} personas beneficiarias</>}
      />
      <Card
        icon={<TrendingDown className="size-3.5" />}
        titulo="Salen de pobreza"
        valor={fmtInt(-k.pobreza.personas)}
        tono="guinda"
        detalle={
          <>
            {fmtPp(k.pobreza.pp)} · {fmtPct(k.pobreza.antesPct / 100)} → {fmtPct(k.pobreza.despuesPct / 100)}
          </>
        }
      />
      <Card
        icon={<Users className="size-3.5" />}
        titulo="Salen de pobreza extrema"
        valor={fmtInt(-k.extrema.personas)}
        tono="guinda"
        detalle={
          <>
            {fmtPp(k.extrema.pp)} · {fmtPct(k.extrema.antesPct / 100)} → {fmtPct(k.extrema.despuesPct / 100)}
          </>
        }
      />
      <Card
        icon={<Building2 className="size-3.5" />}
        titulo="Carencia calidad y espacios"
        valor={fmtSigned(cv.personas)}
        tono="oro"
        detalle={
          <>
            {fmtPp(cv.pp)} · {fmtPct(cv.antesPct / 100)} → {fmtPct(cv.despuesPct / 100)}
          </>
        }
      />
      <Card
        icon={<Scale className="size-3.5" />}
        titulo="Costo por salida de pobreza"
        valor={costoPorPersona ? fmtMxn(costoPorPersona) : '—'}
        detalle={<>{k.eficiencia > 0 ? `${k.eficiencia.toFixed(1)} personas por cada $100 mdp` : 'sin reducción'}</>}
      />
    </section>
  );
}
