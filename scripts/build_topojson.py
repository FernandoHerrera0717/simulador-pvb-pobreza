"""Convierte el Marco Geoestadístico 2020 de INEGI a TopoJSON simplificado para la app.

Entrada:  data/raw/inegi/mg_2020_integrado.zip  (o 00mun.shp ya extraído en data/raw/inegi/mg2020/)
Salidas:  public/data/mx_municipios.topojson   objeto «municipios», propiedad CVEGEO (5 dígitos), < 2.5 MB
          public/data/mx_estados.topojson      objeto «estados», propiedad CVE_ENT (disuelto de municipios,
                                               así los contornos estatales coinciden con los municipales)

Usa mapshaper (MPL-2.0, instalado como devDependency de npm): reproyecta de la cónica conforme de
Lambert de INEGI a WGS84, simplifica con Visvalingam ponderado conservando todas las geometrías y
cuantiza coordenadas. Busca el mayor nivel de detalle que cumpla el tope de tamaño.

Uso:
    .venv/Scripts/python scripts/build_topojson.py [--max-mb 2.5]
"""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.paths import PUBLIC_DATA, RAW, ROOT  # noqa: E402

ZIP = RAW / "inegi" / "mg_2020_integrado.zip"
DIR = RAW / "inegi" / "mg2020"
MAPSHAPER = ROOT / "node_modules" / "mapshaper" / "bin" / "mapshaper"
OUT_MUN = PUBLIC_DATA / "mx_municipios.topojson"
OUT_EST = PUBLIC_DATA / "mx_estados.topojson"


def extraer() -> Path:
    shp = DIR / "00mun.shp"
    if shp.exists():
        return shp
    if not ZIP.exists():
        raise FileNotFoundError(f"No existe {ZIP}. Ver scripts/README_DATA.md (Marco Geoestadístico 2020).")
    DIR.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(ZIP) as z:
        for n in z.namelist():
            if Path(n).name.startswith("00mun."):
                with z.open(n) as src, open(DIR / Path(n).name, "wb") as dst:
                    shutil.copyfileobj(src, dst)
    return shp


def mapshaper(*args: str) -> None:
    node = shutil.which("node") or r"C:\Program Files\nodejs\node.exe"
    cmd = [node, str(MAPSHAPER), *args]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        raise RuntimeError(f"mapshaper falló:\n{r.stderr or r.stdout}")


def generar(shp: Path, pct: str) -> None:
    mapshaper(
        "-i", str(shp), "encoding=utf8",
        "-proj", "wgs84",
        "-simplify", pct, "weighted", "keep-shapes", "planar",
        "-clean",
        "-filter-fields", "CVEGEO,CVE_ENT,NOMGEO",
        "-rename-layers", "municipios",
        "-o", str(OUT_MUN), "format=topojson", "quantization=100000", "precision=0.0001", "force",
    )


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-mb", type=float, default=2.5)
    args = ap.parse_args()
    if not MAPSHAPER.exists():
        print("Falta mapshaper: ejecuta `npm install` en la raíz del proyecto.")
        return 1

    shp = extraer()
    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    for pct in ("12%", "10%", "8%", "7%", "6%", "5%", "4%", "3%", "2%"):
        generar(shp, pct)
        mb = OUT_MUN.stat().st_size / 1e6
        print(f"  simplificación {pct:>5}: {mb:.2f} MB")
        if mb <= args.max_mb:
            break
    else:
        print("⚠ No se alcanzó el tope de tamaño.")

    # Estados = disolución de los municipios simplificados (fronteras idénticas).
    mapshaper("-i", str(OUT_MUN), "-dissolve", "CVE_ENT", "-rename-layers", "estados",
              "-o", str(OUT_EST), "format=topojson", "force")

    topo = json.loads(OUT_MUN.read_text(encoding="utf-8"))
    geoms = topo["objects"]["municipios"]["geometries"]
    claves = {g["properties"]["CVEGEO"] for g in geoms}
    print(f"\nmx_municipios.topojson: {len(geoms):,} municipios · {len(claves):,} CVEGEO únicos · "
          f"{OUT_MUN.stat().st_size / 1e6:.2f} MB")
    print(f"mx_estados.topojson: {OUT_EST.stat().st_size / 1e6:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
