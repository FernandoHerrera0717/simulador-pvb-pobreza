import { useState } from 'react';
import { TriangleAlert, X } from 'lucide-react';
import type { MetadataJSON } from '../engine';
import { fmtInt } from '../lib/format';

export function DemoBanner({ meta }: { meta: MetadataJSON }) {
  const [visible, setVisible] = useState(true);
  if (!meta.is_synthetic_demo || !visible) return null;

  const demo = Object.entries(meta.fuentes_estado).filter(([, v]) => v === 'demo').map(([k]) => k);
  const oficiales = meta.pvb.entidades_oficiales ?? [];
  const parcial = meta.fuentes_estado.pvb === 'parcial';
  const nombres = oficiales.map((c) => meta.entidades[c] ?? c);

  return (
    <div role="status" className="flex items-start gap-3 border-b border-oro/40 bg-arena/50 px-4 py-2 text-xs text-ink">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-oro" aria-hidden />
      <p className="flex-1 leading-relaxed">
        <strong className="font-semibold">Datos parcialmente demostrativos.</strong>{' '}
        {parcial ? (
          <>
            Las metas municipales del PVB son oficiales (Infonavit) solo para{' '}
            <strong>{nombres.join(', ')}</strong> ({fmtInt(meta.pvb.meta_oficial_total ?? 0)} viviendas); las demás
            entidades usan metas sintéticas proporcionales a la población hasta importar sus descargas.
          </>
        ) : demo.length ? (
          <>Fuentes en modo demostrativo: {demo.join(', ')}. Los resultados ilustran el funcionamiento del modelo.</>
        ) : null}{' '}
        Las cifras de pobreza (CONEVAL 2020), ENIGH 2020 y Censo 2020 son oficiales.
      </p>
      <button onClick={() => setVisible(false)} aria-label="Ocultar aviso" className="rounded p-0.5 hover:bg-black/5">
        <X className="size-4" />
      </button>
    </div>
  );
}
