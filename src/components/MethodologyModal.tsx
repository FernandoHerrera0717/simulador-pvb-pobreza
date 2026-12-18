import { useEffect, useRef, type ReactNode } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { MetadataJSON } from '../engine';
import { fmtFecha, fmtInt } from '../lib/format';

function S({ t, children }: { t: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-sm font-semibold text-verde-dark">{t}</h3>
      <div className="space-y-1.5 text-[13px] leading-relaxed text-ink/85">{children}</div>
    </section>
  );
}

export function MethodologyModal({ meta, onClose }: { meta: MetadataJSON; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // Sin close() en la limpieza: dispararía onClose (y en StrictMode cerraría el modal al montarlo).
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="titulo-metodologia"
      className="m-auto max-h-[88vh] w-[min(820px,94vw)] overflow-hidden rounded-xl p-0 shadow-2xl backdrop:bg-ink/50"
    >
      <div className="flex items-center justify-between bg-verde-dark px-5 py-3.5 text-white">
        <h2 id="titulo-metodologia" className="font-semibold">
          Metodología y fuentes
        </h2>
        <button onClick={onClose} aria-label="Cerrar" className="rounded p-1 hover:bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className="max-h-[calc(88vh-56px)] space-y-5 overflow-y-auto px-5 py-4">
        <S t="Qué simula">
          <p>
            El efecto del Programa de Vivienda para el Bienestar (PVB) sobre la pobreza multidimensional de los 2,469
            municipios con la medición oficial de CONEVAL 2020. Es una <strong>microsimulación estática calibrada</strong>:
            reasigna población entre las celdas de la medición sin modelar efectos de equilibrio general ni cambios
            posteriores a 2020.
          </p>
        </S>
        <S t="1. Matriz de ingreso × carencias">
          <p>
            Cada municipio se representa con una matriz de 12 celdas: tres tramos de ingreso (menor a la LPEI, entre
            LPEI y LPI, mayor o igual a la LPI) por cuatro tramos de carencias sociales (0, 1, 2, 3 o más). Se estima
            por ajuste proporcional iterativo (IPF) partiendo de la matriz estatal de la ENIGH 2020 (MCS, microdatos
            de CONEVAL) y forzando los márgenes municipales publicados: población bajo LPI y LPEI, con 3+ carencias,
            sin carencias y las cinco categorías. Las categorías se aplican al último, así que coinciden exactamente.
          </p>
          <p>
            Reglas CONEVAL: <em>pobreza extrema</em> = ingreso &lt; LPEI y 3+ carencias; <em>pobreza moderada</em> =
            resto de la pobreza (ingreso &lt; LPI y al menos una carencia); <em>vulnerable por carencias</em> = ingreso
            ≥ LPI con carencias; <em>vulnerable por ingresos</em> = ingreso &lt; LPI sin carencias.
          </p>
        </S>
        <S t="2. Viviendas y beneficiarios">
          <p>
            <strong>Meta oficial</strong>: las viviendas por municipio son las «viviendas faltantes por contratar para
            llegar a la meta» del portal de Infonavit. Las agrupaciones metropolitanas se reparten entre sus
            municipios según su población 2020 (mayor residuo). El costo fiscal es Σ viviendas × costo promedio.
            <br />
            <strong>Presupuesto restringido</strong>: ⌊presupuesto / costo promedio⌋ viviendas, repartidas en
            proporción al criterio de priorización elegido y con tope opcional al rezago habitacional (hogares con
            carencia de calidad y espacios). El excedente de los municipios topados se redistribuye.
          </p>
          <p>Beneficiarios = viviendas × personas por hogar (Censo 2020), con tope del 90 % de cada celda.</p>
        </S>
        <S t="3. Focalización">
          <p>
            Los beneficiarios se reparten entre categorías CONEVAL según los pesos de focalización (normalizados a
            100 %), lo que representa los errores de inclusión y exclusión. La prioridad demográfica multiplica la
            razón de momios de asignación de cada hogar según su combinación de jefatura femenina, hogar indígena,
            jefatura joven y discapacidad (16 combinaciones de la ENIGH). Es una reponderación logística: los efectos se
            componen multiplicativamente y la participación de cada grupo queda siempre entre 0 y 100 %.
          </p>
        </S>
        <S t="4. Transiciones">
          <p>
            Para cada celda, la ENIGH 2020 da la distribución del número de carencias tras eliminar: (a) calidad y
            espacios; (b) calidad + servicios básicos; (c) calidad + salud; (d) las tres. La vivienda nueva elimina
            calidad y espacios y, con probabilidad igual a la cobertura de servicios, también servicios básicos. El
            mejoramiento la elimina con la efectividad indicada. El multiplicador de salud agrega la eliminación de la
            carencia de salud. Los factores de calibración municipal (carencia municipal ÷ estatal) ajustan la
            probabilidad de tener cada carencia.
          </p>
          <p>
            Ingreso: el ahorro en renta eleva el ingreso per cápita en ε × LPI. La proporción de cada tramo que cruza
            la siguiente línea sale de la distribución de la brecha de ingreso en la ENIGH, ponderada por la proporción
            de hogares que rentaban (o por todos, si se desactiva esa opción).
          </p>
        </S>
        <S t="5. Sensibilidad demográfica">
          <p>
            Compara la reducción de pobreza por cada 1,000 viviendas sin prioridad demográfica contra priorizar cada
            grupo con razón de momios 3, manteniendo el resto de los parámetros.
          </p>
        </S>
        <S t="Limitaciones">
          <ul className="list-disc space-y-1 pl-5">
            <li>
              Línea base 2020 (última medición municipal). La agregación municipal da 44.5 % de pobreza frente al
              43.9 % de la ENIGH por la calibración de CONEVAL con el Censo.
            </li>
            <li>Supone que los beneficiarios permanecen en su municipio y que la vivienda se ocupa de inmediato.</li>
            <li>Los parámetros por celda se contraen hacia el promedio nacional en entidades con pocos hogares en la muestra.</li>
            <li>
              Metas PVB: corte al {fmtFecha(meta.pvb.fecha_corte)}; {fmtInt(meta.pvb.meta_total)} viviendas en{' '}
              {fmtInt(meta.pvb.municipios_con_meta)} municipios.
              {meta.fuentes_estado.pvb !== 'oficial' &&
                ` Solo ${(meta.pvb.entidades_oficiales ?? []).map((c) => meta.entidades[c]).join(', ') || 'ninguna entidad'} tiene metas oficiales; el resto son demostrativas.`}
            </li>
          </ul>
        </S>
        <S t="Fuentes">
          <ul className="space-y-1">
            {meta.fuentes.map((f) => (
              <li key={f.nombre}>
                {f.url ? (
                  <a href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-guinda hover:underline">
                    {f.nombre} <ExternalLink className="size-3" aria-hidden />
                  </a>
                ) : (
                  f.nombre
                )}
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-gray">Datos generados: {fmtFecha(meta.generado)}.</p>
        </S>
      </div>
    </dialog>
  );
}
