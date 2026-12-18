import { useEffect, useState } from 'react';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import { construirDataset, type Dataset, type EnighJSON, type MetadataJSON, type MunicipiosJSON } from '../engine';
import { dataUrl } from '../lib/dataUrl';

export interface Geo {
  municipios: Feature<Geometry, { CVEGEO: string; CVE_ENT: string; NOMGEO: string }>[];
  estados: Feature<Geometry, { CVE_ENT: string }>[];
}

export interface AppData {
  ds: Dataset;
  meta: MetadataJSON;
  geo: Geo;
}

const getJSON = async <T,>(f: string): Promise<T> => {
  const r = await fetch(dataUrl(f));
  if (!r.ok) throw new Error(`No se pudo cargar ${f} (${r.status})`);
  return (await r.json()) as T;
};

export function useAppData() {
  const [data, setData] = useState<AppData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    Promise.all([
      getJSON<MunicipiosJSON>('municipios.json'),
      getJSON<EnighJSON>('enigh_params.json'),
      getJSON<MetadataJSON>('metadata.json'),
      getJSON<Topology>('mx_municipios.topojson'),
      getJSON<Topology>('mx_estados.topojson'),
    ])
      .then(([mun, enigh, meta, tMun, tEst]) => {
        if (!vivo) return;
        const fc = (t: Topology, k: string) =>
          (feature(t, t.objects[k]) as unknown as FeatureCollection).features;
        setData({
          ds: construirDataset(mun, enigh, meta),
          meta,
          geo: {
            municipios: fc(tMun, 'municipios') as Geo['municipios'],
            estados: fc(tEst, 'estados') as Geo['estados'],
          },
        });
      })
      .catch((e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      vivo = false;
    };
  }, []);

  return { data, error };
}
