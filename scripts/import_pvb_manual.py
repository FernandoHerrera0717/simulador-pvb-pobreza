"""Plan B: importa metas PVB descargadas manualmente y genera data/raw/pvb_municipios.csv.

Acepta cualquiera de estos insumos (uno o varios archivos, o una carpeta):

1. Los Excel que exporta el botón «Descargar Información» de la pestaña
   «Viviendas faltantes por contratar para llegar a la meta» (meta_viviendas_MMYYYY.xlsx),
   uno por entidad seleccionada. Columnas: Estado, Municipio(s), Meta.
   Las agrupaciones metropolitanas vienen como una fila con nombres separados por comas.
2. El CSV que genera scripts/infonavit_consola.js (columnas cve_ent, unidad, nombre, meta).
3. Un CSV/XLSX ya normalizado con columnas cvegeo y meta_viviendas.

Uso:
    .venv/Scripts/python scripts/import_pvb_manual.py descargas/              # carpeta con los .xlsx
    .venv/Scripts/python scripts/import_pvb_manual.py a.xlsx b.xlsx --fecha-corte 2026-12-01
"""
from __future__ import annotations

import argparse
import difflib
import re
import sys
from datetime import date
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.geo import cargar_catalogo, cve_ent, norm_nombre_laxo, normalizar_unidades  # noqa: E402
from common.paths import PVB_CSV, PVB_URL  # noqa: E402

FUENTE = PVB_URL.split("#")[0] + "#parentHorizontalTab1"


def _col(df: pd.DataFrame, *patrones: str) -> str | None:
    for c in df.columns:
        n = norm_nombre_laxo(c).lower()
        if any(re.search(p, n) for p in patrones):
            return c
    return None


def _leer(path: Path) -> pd.DataFrame:
    if path.suffix.lower() in {".xlsx", ".xls"}:
        crudo = pd.read_excel(path, header=None, dtype=str)
        # El encabezado puede no estar en la primera fila: buscar la fila que mencione «municip».
        fila = next((i for i, r in crudo.iterrows()
                     if any("municip" in str(v).lower() for v in r.values)), 0)
        df = pd.read_excel(path, header=fila, dtype=str)
    else:
        df = pd.read_csv(path, dtype=str, encoding="utf-8-sig")
    df.columns = [str(c).strip() for c in df.columns]
    return df.dropna(how="all")


def _fecha_de_nombre(stem: str) -> str | None:
    """Fecha de corte a partir del nombre: AAAAMM (pvb_unidades_202612) o MMAAAA (meta_viviendas_122026)."""
    for m in re.finditer(r"(?<!\d)(\d{6})(?!\d)", stem):
        d = m.group(1)
        for anio, mes in ((d[:4], d[4:]), (d[2:], d[:2])):
            if 2020 <= int(anio) <= 2040 and 1 <= int(mes) <= 12:
                return date(int(anio), int(mes), 1).isoformat()
    return None


def _entidad_a_clave(nombre: str, catalogo: pd.DataFrame) -> str:
    ents = {norm_nombre_laxo(n): c for n, c in zip(catalogo.entidad, catalogo.cve_ent)}
    ents.update({"MEXICO": "15", "ESTADOMEXICO": "15", "CIUDADMEXICO": "09", "CDMX": "09",
                 "COAHUILA": "05", "MICHOACAN": "16", "VERACRUZ": "30"})
    n = norm_nombre_laxo(nombre)
    if n in ents:
        return ents[n]
    # 'VERACRUZ IGNACION DE LA LLAVE' (errata del portal) y similares
    for k, v in ents.items():
        if n.startswith(k) or k.startswith(n):
            return v
    cand = difflib.get_close_matches(n, list(ents), n=1, cutoff=0.75)
    if not cand:
        raise ValueError(f"No reconozco la entidad «{nombre}»")
    return ents[cand[0]]


def a_unidades(df: pd.DataFrame, catalogo: pd.DataFrame) -> pd.DataFrame | None:
    """Convierte un insumo a unidades (cve_ent, unidad, nombre, meta). None si ya viene normalizado."""
    if _col(df, r"^cvegeo$") and _col(df, r"metaviviendas"):
        return None
    if {"cve_ent", "nombre", "meta"}.issubset(df.columns):
        out = df[["cve_ent", "nombre", "meta"] + (["unidad"] if "unidad" in df.columns else [])].copy()
        out["cve_ent"] = out.cve_ent.map(cve_ent)
        return out
    c_est, c_mun = _col(df, r"estado|entidad"), _col(df, r"municip")
    c_meta = _col(df, r"meta|vivienda")
    if not (c_est and c_mun and c_meta):
        raise ValueError(f"Columnas no reconocidas: {list(df.columns)}")
    out = pd.DataFrame({
        "cve_ent": df[c_est].map(lambda s: _entidad_a_clave(s, catalogo)),
        "nombre": df[c_mun].astype(str).str.strip(),
        "meta": pd.to_numeric(df[c_meta].astype(str).str.replace(r"[^\d.]", "", regex=True),
                              errors="coerce").fillna(0),
    })
    return out[out.nombre.ne("") & out.nombre.str.lower().ne("nan")]


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("entradas", nargs="+", type=Path, help="Archivos .xlsx/.csv o carpetas")
    ap.add_argument("--fecha-corte", help="AAAA-MM-DD (por defecto: el MMYYYY del nombre o hoy)")
    ap.add_argument("--reemplazar", action="store_true",
                    help="Descarta las metas ya importadas (por defecto se acumulan por entidad: "
                         "las entidades del nuevo insumo sustituyen a las anteriores y el resto se conserva)")
    args = ap.parse_args()

    archivos: list[Path] = []
    for e in args.entradas:
        archivos += sorted(p for p in e.rglob("*") if p.suffix.lower() in {".xlsx", ".xls", ".csv"}) \
            if e.is_dir() else [e]
    if not archivos:
        print("No se encontraron archivos .xlsx/.csv")
        return 1

    fecha = args.fecha_corte or next(filter(None, (_fecha_de_nombre(p.stem) for p in archivos)),
                                     date.today().isoformat())

    catalogo = cargar_catalogo()
    unidades, normalizados = [], []
    for p in archivos:
        df = _leer(p)
        u = a_unidades(df, catalogo)
        print(f"· {p.name}: {len(df)} filas ({'normalizado' if u is None else 'unidades Infonavit'})")
        (normalizados if u is None else unidades).append(df if u is None else u)

    partes = []
    if unidades:
        u = pd.concat(unidades, ignore_index=True)
        # Si se descargó dos veces la misma entidad, conservar una sola fila por (entidad, nombre).
        u = u.drop_duplicates(subset=["cve_ent", "nombre"], keep="last")
        out, _ = normalizar_unidades(u, fecha, FUENTE)
        partes.append(out)
    for df in normalizados:
        d = df.rename(columns={_col(df, r"^cvegeo$"): "cvegeo", _col(df, r"metaviviendas"): "meta_viviendas"})
        d["cvegeo"] = d.cvegeo.astype(str).str.replace(r"\D", "", regex=True).str.zfill(5)
        cat = catalogo.set_index("cvegeo")
        fuera = sorted(set(d.cvegeo) - set(cat.index))
        if fuera:
            print(f"⚠ {len(fuera)} CVEGEO no existen en el catálogo 2020: {fuera[:15]}")
        d = d[d.cvegeo.isin(cat.index)]
        partes.append(pd.DataFrame({
            "cvegeo": d.cvegeo, "entidad": d.cvegeo.str[:2].map(dict(zip(catalogo.cve_ent, catalogo.entidad))),
            "municipio": d.cvegeo.map(cat.municipio), "meta_viviendas": pd.to_numeric(d.meta_viviendas).fillna(0).astype(int),
            "fecha_corte": d.get("fecha_corte", fecha), "fuente_url": d.get("fuente_url", FUENTE),
            "meta_imputada": d.get("meta_imputada", False), "unidad_infonavit": d.get("unidad_infonavit", ""),
        }))

    final = (pd.concat(partes, ignore_index=True)
               .groupby(["cvegeo", "entidad", "municipio", "fecha_corte", "fuente_url"], as_index=False)
               .agg(meta_viviendas=("meta_viviendas", "sum"), meta_imputada=("meta_imputada", "any"),
                    unidad_infonavit=("unidad_infonavit", lambda s: "|".join(sorted({str(x) for x in s if str(x)})))))
    cols = ["cvegeo", "entidad", "municipio", "meta_viviendas", "fecha_corte", "fuente_url",
            "meta_imputada", "unidad_infonavit"]
    # Descarga nacional (consola, ≥ 30 entidades): las entidades ausentes del portal (p. ej. CDMX)
    # no tienen metas PVB; se registran con meta 0 oficial en lugar de recibir metas demostrativas.
    cubiertas = set(final.cvegeo.str[:2])
    if len(cubiertas) >= 30:
        faltan = catalogo[~catalogo.cve_ent.isin(cubiertas)]
        if len(faltan):
            print(f"· Descarga nacional: {faltan.cve_ent.nunique()} entidades sin metas en el portal "
                  f"({', '.join(sorted(faltan.entidad.unique()))}) → meta 0")
            final = pd.concat([final, pd.DataFrame({
                "cvegeo": faltan.cvegeo, "entidad": faltan.entidad, "municipio": faltan.municipio,
                "meta_viviendas": 0, "fecha_corte": fecha, "fuente_url": FUENTE,
                "meta_imputada": False, "unidad_infonavit": ""})], ignore_index=True)
    if PVB_CSV.exists() and not args.reemplazar:
        previo = pd.read_csv(PVB_CSV, dtype={"cvegeo": str})
        nuevas = set(final.cvegeo.str[:2])
        conservar = previo[~previo.cvegeo.str[:2].isin(nuevas)]
        if len(conservar):
            print(f"· Se conservan {conservar.cvegeo.str[:2].nunique()} entidades importadas antes "
                  f"({len(conservar)} municipios)")
        final = pd.concat([conservar[cols], final[cols]], ignore_index=True)
    final[cols].sort_values("cvegeo").to_csv(PVB_CSV, index=False, encoding="utf-8")
    print(f"\nEscrito {PVB_CSV} · {len(final)} municipios · meta total {int(final.meta_viviendas.sum()):,}")
    print(f"Entidades cubiertas: {final.cvegeo.str[:2].nunique()} de 32")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
