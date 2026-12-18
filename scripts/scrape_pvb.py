"""Extrae las metas municipales del Programa de Vivienda para el Bienestar (PVB) desde Infonavit.

Fuente: pestaña «Viviendas faltantes por contratar para llegar a la meta» (#parentHorizontalTab1)
del portal Infonavit Constructora. Esa pestaña es un widget Vue que consume una API REST interna:

    POST estadosMunicipiosDisponibles/{MMYYYY}          → unidades con meta, por entidad
    GET  catalogos/municipios/{EE000}                    → nombres de municipios
    POST municipiosInCo/{EE000}                          → agrupaciones metropolitanas (claves 8xx/9xx)
    POST getMetaMaximaViviendas/{clave}/{MMYYYY}         → meta (00000 nacional, EE000 estatal, EEMMM municipal)

Es exactamente lo que hace el botón «Descargar Información» de la pestaña, para todas las entidades.
El sitio está detrás de Akamai y rechaza clientes HTTP simples (curl/requests no reciben respuesta),
por eso se usa Playwright con Chromium real y las llamadas se ejecutan *dentro* de la página.

Salidas:
    data/raw/pvb_unidades_raw.csv      unidades tal como las publica Infonavit (incluye agrupaciones)
    data/raw/pvb_metas_estatales.csv   meta por entidad y nacional (para validar sumas)
    data/raw/pvb_municipios.csv        cvegeo, entidad, municipio, meta_viviendas, fecha_corte, fuente_url
                                       (+ meta_imputada, unidad_infonavit)

Uso:
    .venv/Scripts/python scripts/scrape_pvb.py            # headless; reintenta con ventana si falla
    .venv/Scripts/python scripts/scrape_pvb.py --headed   # con ventana visible
    .venv/Scripts/python scripts/scrape_pvb.py --periodo 122026
"""
from __future__ import annotations

import argparse
import re
import sys
from datetime import date

import pandas as pd

sys.path.insert(0, str(__import__("pathlib").Path(__file__).resolve().parent))
from common.geo import cve_ent, es_pseudoclave, normalizar_unidades  # noqa: E402
from common.paths import PVB_CSV, PVB_RAW_CSV, PVB_URL, RAW  # noqa: E402

ESTATALES_CSV = RAW / "pvb_metas_estatales.csv"

MESES = {m: i for i, m in enumerate(
    ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto",
     "septiembre", "octubre", "noviembre", "diciembre"], start=1)}

JS_EXTRAER = r"""
async ({periodo, pausa}) => {
  const base = '/wps/PA_MapaConstructoraMX/rest-services/constructora-mx/';
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const pedir = async (ruta, metodo) => {
    for (let intento = 0; intento < 3; intento++) {
      try {
        const r = await fetch(base + ruta, { method: metodo });
        if (r.ok) return await r.json();
      } catch (e) { /* reintento */ }
      await sleep(800 * (intento + 1));
    }
    throw new Error('Fallo al consultar ' + ruta);
  };
  const post = (r) => pedir(r, 'POST');
  const get = (r) => pedir(r, 'GET');

  const per = periodo || String(window.periodoActual || '');
  if (!/^\d{6}$/.test(per)) throw new Error('No se pudo determinar el periodo MMYYYY');

  const disp = (await post('estadosMunicipiosDisponibles/' + per)).data || {};
  const nacional = (await post('getMetaMaximaViviendas/00000/' + per)).data;
  const estados = {};
  const unidades = [];
  for (let e = 1; e <= 32; e++) {
    const E = String(e).padStart(2, '0') + '000';
    estados[E] = (await post('getMetaMaximaViviendas/' + E + '/' + per)).data;
    const claves = disp[E] || [];
    if (!claves.length) continue;
    const nombres = {};
    for (const m of ((await get('catalogos/municipios/' + E)).data || [])) nombres[m.value] = m.label;
    for (const g of ((await post('municipiosInCo/' + E)).data || [])) nombres[g.idMunicipio] = g.nombre;
    for (const c of claves) {
      const meta = (await post('getMetaMaximaViviendas/' + c + '/' + per)).data;
      unidades.push({ cve_ent: E.slice(0, 2), unidad: c, nombre: nombres[c] || '', meta: Number(meta) || 0 });
      await sleep(pausa);
    }
  }
  const sec = document.querySelector('#mapa-viviendas-a-const');
  const txt = sec ? sec.innerText : document.body.innerText;
  const m = txt.match(/Datos al:\s*([^\n]+)/i);
  return { periodo: per, nacional: Number(nacional) || 0, estados, unidades, texto_fecha: m ? m[1].trim() : null };
}
"""


def parse_fecha(texto: str | None, periodo: str) -> str:
    """'01 de diciembre del 2026' → '2026-12-01'. Si falla, usa el día 1 del periodo MMYYYY."""
    if texto:
        m = re.search(r"(\d{1,2})\s+de\s+([a-záéíóú]+)\s+(?:de|del)\s+(\d{4})", texto.lower())
        if m and m.group(2) in MESES:
            return date(int(m.group(3)), MESES[m.group(2)], int(m.group(1))).isoformat()
    return date(int(periodo[2:]), int(periodo[:2]), 1).isoformat()


def extraer(headed: bool, periodo: str | None, pausa_ms: int) -> dict:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not headed)
        ctx = browser.new_context(locale="es-MX", viewport={"width": 1366, "height": 900})
        page = ctx.new_page()
        print(f"Abriendo portal Infonavit ({'con ventana' if headed else 'headless'})…")
        page.goto(PVB_URL, wait_until="domcontentloaded", timeout=120_000)
        page.wait_for_function("() => window.periodoActual !== undefined", timeout=90_000)
        page.wait_for_selector("#mapa-viviendas-a-const", timeout=90_000)
        print("Widget cargado; consultando la API del mapa (puede tardar 1–2 min)…")
        datos = page.evaluate(JS_EXTRAER, {"periodo": periodo, "pausa": pausa_ms})
        browser.close()
        return datos


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--headed", action="store_true", help="Abrir Chromium con ventana visible")
    ap.add_argument("--periodo", help="Periodo MMYYYY (por defecto el vigente en el portal)")
    ap.add_argument("--pausa-ms", type=int, default=120, help="Pausa entre consultas (cortesía)")
    args = ap.parse_args()

    # El portal está protegido por Akamai y puede rechazar navegadores automatizados
    # (p. ej. ERR_HTTP2_PROTOCOL_ERROR). Este script NO intenta evadir esa protección:
    # si el sitio rechaza la sesión, usa el plan B (scripts/import_pvb_manual.py).
    try:
        datos = extraer(args.headed, args.periodo, args.pausa_ms)
    except Exception as exc:
        print(f"\n✗ El portal rechazó o no completó la sesión automatizada: {str(exc).splitlines()[0][:200]}")
        print("  Usa el plan B: descarga los Excel con el botón «Descargar Información» del portal")
        print("  y ejecuta scripts/import_pvb_manual.py (ver scripts/README_DATA.md).")
        return 1

    periodo = datos["periodo"]
    fecha_corte = parse_fecha(datos.get("texto_fecha"), periodo)
    print(f"Periodo {periodo} · datos al {fecha_corte} · {len(datos['unidades'])} unidades")

    unidades = pd.DataFrame(datos["unidades"])
    unidades["unidad"] = unidades.unidad.astype(str).str.zfill(5)
    unidades["es_agrupacion"] = unidades.unidad.map(es_pseudoclave)
    unidades["periodo"] = periodo
    unidades["fecha_corte"] = fecha_corte
    RAW.mkdir(parents=True, exist_ok=True)
    unidades.to_csv(PVB_RAW_CSV, index=False, encoding="utf-8")

    est = pd.DataFrame({"clave": list(datos["estados"]), "meta": list(datos["estados"].values())})
    est["cve_ent"] = est.clave.map(cve_ent)
    suma_unidades = unidades.groupby("cve_ent").meta.sum()
    est["suma_unidades"] = est.cve_ent.map(suma_unidades).fillna(0).astype(int)
    est["diferencia"] = est.meta - est.suma_unidades
    est = pd.concat([est, pd.DataFrame([{
        "clave": "00000", "meta": datos["nacional"], "cve_ent": "00",
        "suma_unidades": int(unidades.meta.sum()), "diferencia": datos["nacional"] - int(unidades.meta.sum()),
    }])], ignore_index=True)
    est["periodo"] = periodo
    est["fecha_corte"] = fecha_corte
    est.to_csv(ESTATALES_CSV, index=False, encoding="utf-8")

    print("\n=== Validación de sumas (meta estatal publicada vs. Σ unidades) ===")
    difs = est[est.diferencia != 0]
    if difs.empty:
        print("✓ Todas las entidades y el total nacional cuadran.")
    else:
        print(difs[["clave", "meta", "suma_unidades", "diferencia"]].to_string(index=False))

    out, _ = normalizar_unidades(unidades, fecha_corte, PVB_URL.split("#")[0] + "#parentHorizontalTab1")
    out.to_csv(PVB_CSV, index=False, encoding="utf-8")
    print(f"\nEscrito {PVB_CSV.relative_to(PVB_CSV.parents[2])} ({len(out)} municipios)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
