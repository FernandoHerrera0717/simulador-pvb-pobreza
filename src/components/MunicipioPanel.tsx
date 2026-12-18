import { X } from 'lucide-react';
import { CARENCIAS, CATEGORIAS, type Dataset, type Indicador, type SimResult } from '../engine';
import { RAMPA_POBREZA } from '../lib/colors';
import { ETIQUETA, ETIQUETA_CATEGORIA } from '../lib/labels';
import { fmtInt, fmtMxn, fmtPct, fmtPp } from '../lib/format';

const COLOR_CAT = [RAMPA_POBREZA[4], RAMPA_POBREZA[3], RAMPA_POBREZA[2], RAMPA_POBREZA[1], '#9ec0b7'];

function Barra({ valores, titulo }: { valores: number[]; titulo: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-[11px] text-gray">{titulo}</span>
      <div className="flex h-4 flex-1 overflow-hidden rounded-sm">
        {valores.map((v, k) => (
          <div key={k} style={{ width: `${v * 100}%`, background: COLOR_CAT[k] }} title={`${ETIQUETA_CATEGORIA[CATEGORIAS[k]]}: ${fmtPct(v)}`} />
        ))}
      </div>
    </div>
  );
}

export function MunicipioPanel({ ds, res, i, onClose }: { ds: Dataset; res: SimResult; i: number; onClose: () => void }) {
  const pob = ds.pob[i];
  const fila = (k: Indicador) => {
    const a = ds.base[k][i];
    const d = res.despues[k][i];
    const pp = (d - a) * 100;
    return (
      <tr key={k} className="border-t border-black/5">
        <td className="py-1 pr-2 text-ink/85">{ETIQUETA[k]}</td>
        <td className="num py-1 text-right">{fmtPct(a)}</td>
        <td className="num py-1 text-right font-medium">{fmtPct(d)}</td>
        <td className={`num py-1 pl-2 text-right ${pp < -1e-6 ? 'text-verde' : 'text-gray'}`}>{fmtPp(pp)}</td>
        <td className="num py-1 pl-2 text-right text-gray">{fmtInt((d - a) * pob)}</td>
      </tr>
    );
  };
  const origen = ds.metaDemo[i] ? 'Meta demo' : ds.metaImputada[i] ? 'Meta oficial (agrupación repartida)' : 'Meta oficial';

  return (
    <aside
      aria-label={`Detalle de ${ds.municipio[i]}`}
      className="absolute inset-y-0 right-0 z-[600] flex w-full max-w-[380px] flex-col border-l border-black/10 bg-white shadow-xl"
    >
      <div className="flex items-start justify-between gap-2 bg-verde-dark px-4 py-3 text-white">
        <div>
          <h2 className="text-base leading-tight font-semibold">{ds.municipio[i]}</h2>
          <p className="text-xs text-arena">
            {ds.entidades[ds.ent[i]].nombre} · CVEGEO {ds.cvegeo[i]}
          </p>
        </div>
        <button onClick={onClose} aria-label="Cerrar detalle" className="rounded p-1 hover:bg-white/10">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        <dl className="grid grid-cols-2 gap-2">
          {[
            ['Población 2020', fmtInt(pob)],
            ['Meta PVB', `${fmtInt(ds.metaPvb[i])}`],
            ['Viviendas simuladas', fmtInt(res.viviendas[i])],
            ['Beneficiarios', fmtInt(res.beneficiarios[i])],
            ['Costo fiscal', fmtMxn(res.costo[i])],
            ['Origen de la meta', origen],
          ].map(([k, v]) => (
            <div key={k} className="rounded-md bg-paper px-2.5 py-1.5">
              <dt className="text-[10.5px] text-gray">{k}</dt>
              <dd className="num font-semibold text-ink">{v}</dd>
            </div>
          ))}
        </dl>

        <section>
          <h3 className="mb-1.5 font-semibold text-verde-dark">Composición CONEVAL</h3>
          <div className="space-y-1">
            <Barra titulo="Antes" valores={CATEGORIAS.map((c) => ds.base[c][i])} />
            <Barra titulo="Después" valores={CATEGORIAS.map((c) => res.despues[c][i])} />
          </div>
          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px] text-gray">
            {CATEGORIAS.map((c, k) => (
              <li key={c} className="flex items-center gap-1">
                <span className="inline-block size-2 rounded-xs" style={{ background: COLOR_CAT[k] }} />
                {ETIQUETA_CATEGORIA[c]}
              </li>
            ))}
          </ul>
        </section>

        {[
          { t: 'Pobreza', ks: ['pobreza', 'extrema', 'moderada', 'vul_car', 'vul_ing', 'no_pobre'] as Indicador[] },
          { t: 'Carencias sociales', ks: [...CARENCIAS] as Indicador[] },
          { t: 'Ingreso', ks: ['plpi', 'plpe'] as Indicador[] },
        ].map((g) => (
          <section key={g.t}>
            <table className="w-full">
              <thead>
                <tr className="text-[10.5px] text-gray">
                  <th className="pb-1 text-left font-semibold text-verde-dark">{g.t}</th>
                  <th className="pb-1 text-right font-normal">Antes</th>
                  <th className="pb-1 text-right font-normal">Después</th>
                  <th className="pb-1 text-right font-normal">Δ</th>
                  <th className="pb-1 text-right font-normal">Personas</th>
                </tr>
              </thead>
              <tbody>{g.ks.map(fila)}</tbody>
            </table>
          </section>
        ))}
      </div>
    </aside>
  );
}
