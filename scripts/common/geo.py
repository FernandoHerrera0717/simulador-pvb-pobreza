"""Utilidades geográficas compartidas por el scraper y la importación manual del PVB.

- Normalización de claves CVEGEO a 5 dígitos.
- Normalización de nombres (sin acentos, mayúsculas, sin artículos ni prefijos honoríficos).
- Empate de nombres de municipio dentro de una entidad (exacto → alias → difuso).
- Reparto de metas de agrupaciones metropolitanas entre sus municipios por población 2020.
"""
from __future__ import annotations

import difflib
import re
from dataclasses import dataclass, field

import pandas as pd
from unidecode import unidecode

from .paths import CATALOGO_CSV, EQUIVALENCIAS_CSV, RAW

# ---------------------------------------------------------------------------
# Claves
# ---------------------------------------------------------------------------

def cve_ent(value) -> str:
    """Clave de entidad a 2 dígitos ('1', 1, '01', '01000' → '01')."""
    s = re.sub(r"\D", "", str(value))
    if len(s) == 5:
        s = s[:2]
    return s.zfill(2)


def cvegeo(ent, mun=None) -> str:
    """CVEGEO de 5 dígitos. Acepta (ent, mun) o una sola clave ('1001', 1001, '01001')."""
    if mun is None:
        s = re.sub(r"\D", "", str(value_or_raise(ent)))
        if len(s) > 5:
            raise ValueError(f"Clave municipal inválida: {ent!r}")
        return s.zfill(5)
    e = re.sub(r"\D", "", str(ent)).zfill(2)
    m = re.sub(r"\D", "", str(mun)).zfill(3)
    if len(e) != 2 or len(m) != 3:
        raise ValueError(f"Clave municipal inválida: {ent!r}/{mun!r}")
    return e + m


def value_or_raise(v):
    if v is None or (isinstance(v, float) and pd.isna(v)):
        raise ValueError("Clave vacía")
    if isinstance(v, float):
        v = int(v)
    return v


def es_pseudoclave(clave: str) -> bool:
    """Infonavit usa claves 8xx/9xx (p. ej. 14998) para agrupaciones metropolitanas."""
    return int(clave[2:]) >= 800


# ---------------------------------------------------------------------------
# Nombres
# ---------------------------------------------------------------------------

_PREFIJOS = r"^(HEROICA CIUDAD DE |HEROICA VILLA DE |HEROICA |H\. |CIUDAD DE |VILLA DE |VILLA )"
_ARTICULOS = r"\b(DE|DEL|LA|LAS|LOS|EL|Y)\b"


def norm_nombre(s: str) -> str:
    """Forma canónica para comparar nombres: ASCII, mayúsculas, sin puntuación."""
    s = unidecode(str(s)).upper().strip()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def norm_nombre_laxo(s: str) -> str:
    """Forma laxa: además quita prefijos honoríficos, artículos y espacios."""
    s = norm_nombre(s)
    s = re.sub(_PREFIJOS, "", s + " ").strip()
    s = re.sub(_ARTICULOS, " ", s)
    return re.sub(r"\s+", "", s)


# ---------------------------------------------------------------------------
# Catálogo de municipios 2020 (2,469; Marco Geoestadístico / Censo 2020)
# ---------------------------------------------------------------------------

def construir_catalogo() -> pd.DataFrame:
    """Construye el catálogo desde el ITER del Censo 2020 (población total por municipio)."""
    iter_csv = next((RAW / "censo").rglob("conjunto_de_datos_iter_00CSV20.csv"), None)
    if iter_csv is None:
        raise FileNotFoundError(
            "No existe el catálogo versionado ni el ITER 2020 en data/raw/censo/. "
            "Consulta scripts/README_DATA.md."
        )
    df = pd.read_csv(iter_csv, dtype=str, encoding="utf-8-sig",
                     usecols=["ENTIDAD", "NOM_ENT", "MUN", "NOM_MUN", "LOC", "POBTOT"])
    df = df[(df.LOC == "0000") & (df.MUN != "000") & (df.ENTIDAD != "00")]
    out = pd.DataFrame({
        "cvegeo": df.ENTIDAD.str.zfill(2) + df.MUN.str.zfill(3),
        "cve_ent": df.ENTIDAD.str.zfill(2),
        "entidad": df.NOM_ENT,
        "municipio": df.NOM_MUN,
        "pobtot_2020": pd.to_numeric(df.POBTOT, errors="coerce").fillna(0).astype(int),
    })
    return out.sort_values("cvegeo").reset_index(drop=True)


def cargar_catalogo() -> pd.DataFrame:
    if CATALOGO_CSV.exists():
        return pd.read_csv(CATALOGO_CSV, dtype={"cvegeo": str, "cve_ent": str})
    cat = construir_catalogo()
    CATALOGO_CSV.parent.mkdir(parents=True, exist_ok=True)
    cat.to_csv(CATALOGO_CSV, index=False, encoding="utf-8")
    return cat


def _leer_equivalencias() -> pd.DataFrame:
    if not EQUIVALENCIAS_CSV.exists():
        return pd.DataFrame(columns=["cvegeo_nuevo", "cvegeo_2020", "nombre_nuevo", "nota"])
    return pd.read_csv(EQUIVALENCIAS_CSV, dtype=str, comment="#")


def cargar_equivalencias() -> dict[str, str]:
    """Municipios creados después de 2020 → municipio de origen en el catálogo 2020 (por clave)."""
    eq = _leer_equivalencias()
    return dict(zip(eq.cvegeo_nuevo, eq.cvegeo_2020))


def cargar_equivalencias_nombre() -> dict[tuple[str, str], str]:
    """(entidad, nombre laxo del municipio nuevo) → municipio de origen 2020. Para agrupaciones sin clave."""
    eq = _leer_equivalencias()
    return {(c[:2], norm_nombre_laxo(n)): o for c, o, n in zip(eq.cvegeo_nuevo, eq.cvegeo_2020, eq.nombre_nuevo)}


# ---------------------------------------------------------------------------
# Empate de nombres
# ---------------------------------------------------------------------------

@dataclass
class Empatador:
    catalogo: pd.DataFrame
    _por_ent: dict[str, dict[str, str]] = field(default_factory=dict, init=False)
    _laxo: dict[str, dict[str, str]] = field(default_factory=dict, init=False)

    def __post_init__(self):
        for ent, g in self.catalogo.groupby("cve_ent"):
            self._por_ent[ent] = {norm_nombre(n): c for n, c in zip(g.municipio, g.cvegeo)}
            self._laxo[ent] = {norm_nombre_laxo(n): c for n, c in zip(g.municipio, g.cvegeo)}

    def empatar(self, nombre: str, ent: str, corte: float = 0.86) -> tuple[str | None, str]:
        """Devuelve (cvegeo, método) o (None, 'sin_empate')."""
        ent = cve_ent(ent)
        exactos = self._por_ent.get(ent, {})
        n = norm_nombre(nombre)
        if n in exactos:
            return exactos[n], "exacto"
        laxos = self._laxo.get(ent, {})
        nl = norm_nombre_laxo(nombre)
        if nl in laxos:
            return laxos[nl], "alias"
        cand = difflib.get_close_matches(nl, list(laxos), n=1, cutoff=corte)
        if cand:
            return laxos[cand[0]], "difuso"
        return None, "sin_empate"


# ---------------------------------------------------------------------------
# Normalización de unidades Infonavit → municipios 2020
# ---------------------------------------------------------------------------

COLUMNAS_PVB = ["cvegeo", "entidad", "municipio", "meta_viviendas", "fecha_corte", "fuente_url"]


def dividir_agrupacion(nombre: str) -> list[str]:
    """'GUADALAJARA, EL SALTO, ZAPOPAN' → ['GUADALAJARA', 'EL SALTO', 'ZAPOPAN']."""
    # Solo comas/punto y coma: " Y " aparece dentro de nombres reales de municipios.
    return [p.strip() for p in re.split(r"[,;]", str(nombre)) if p.strip()]


def normalizar_unidades(unidades: pd.DataFrame, fecha_corte: str, fuente_url: str,
                        verbose: bool = True) -> tuple[pd.DataFrame, dict]:
    """Convierte unidades de Infonavit a municipios 2020 con CVEGEO de 5 dígitos.

    `unidades` requiere: cve_ent, nombre, meta; opcional: unidad (clave Infonavit).
    Una unidad es agrupación si su clave es pseudoclave (8xx/9xx) o su nombre trae comas.
    Las metas de agrupaciones se reparten por población total 2020 (redondeo de mayor residuo,
    para que la suma por agrupación se conserve exactamente).
    """
    cat = cargar_catalogo()
    pob = dict(zip(cat.cvegeo, cat.pobtot_2020))
    nombres = dict(zip(cat.cvegeo, cat.municipio))
    entidades = dict(zip(cat.cve_ent, cat.entidad))
    equivalencias = cargar_equivalencias()
    equiv_nombre = cargar_equivalencias_nombre()
    emp = Empatador(cat)

    filas: list[dict] = []
    sin_empate: list[str] = []
    metodos: dict[str, int] = {}

    for u in unidades.itertuples(index=False):
        ent = cve_ent(u.cve_ent)
        clave = str(getattr(u, "unidad", "") or "")
        clave = clave.zfill(5) if clave.isdigit() else ""
        meta = int(round(float(u.meta or 0)))
        es_grupo = (clave and es_pseudoclave(clave)) or ("," in str(u.nombre))

        if not es_grupo:
            cg = None
            if clave:
                cg = equivalencias.get(clave, clave)
                metodo = "clave" if clave in pob else "equivalencia"
                if cg not in pob:
                    cg = None
            if cg is None:
                cg, metodo = emp.empatar(u.nombre, ent)
            if cg is None:
                sin_empate.append(f"{ent} | {clave or '-'} | {u.nombre} | meta={meta}")
                continue
            metodos[metodo] = metodos.get(metodo, 0) + 1
            filas.append({"cvegeo": cg, "meta": meta, "imputada": False, "unidad": clave or u.nombre})
            continue

        miembros = []
        for nombre in dividir_agrupacion(u.nombre):
            cg, metodo = emp.empatar(nombre, ent)
            if cg is None and (ent, norm_nombre_laxo(nombre)) in equiv_nombre:
                cg, metodo = equiv_nombre[(ent, norm_nombre_laxo(nombre))], "equivalencia"
                if cg in miembros:  # su población 2020 ya está en el municipio de origen
                    metodos[metodo] = metodos.get(metodo, 0) + 1
                    continue
            if cg is None:
                sin_empate.append(f"{ent} | {clave or '-'} | {nombre} (de agrupación) | meta grupo={meta}")
            else:
                metodos[metodo] = metodos.get(metodo, 0) + 1
                miembros.append(cg)
        if not miembros:
            continue
        pesos = [max(pob.get(c, 0), 1) for c in miembros]
        filas.extend(
            {"cvegeo": c, "meta": m, "imputada": True, "unidad": clave or u.nombre}
            for c, m in zip(miembros, reparto_mayor_residuo(meta, pesos))
        )

    df = pd.DataFrame(filas, columns=["cvegeo", "meta", "imputada", "unidad"])
    out = (df.groupby("cvegeo", as_index=False)
             .agg(meta_viviendas=("meta", "sum"),
                  meta_imputada=("imputada", "any"),
                  unidad_infonavit=("unidad", lambda s: "|".join(sorted(set(map(str, s)))))))
    out["entidad"] = out.cvegeo.str[:2].map(entidades)
    out["municipio"] = out.cvegeo.map(nombres)
    out["fecha_corte"] = fecha_corte
    out["fuente_url"] = fuente_url
    out = out[COLUMNAS_PVB + ["meta_imputada", "unidad_infonavit"]].sort_values("cvegeo")

    reporte = {
        "unidades_infonavit": int(len(unidades)),
        "municipios_con_meta": int((out.meta_viviendas > 0).sum()),
        "municipios_empatados": int(len(out)),
        "metodos_empate": metodos,
        "sin_empate": sin_empate,
        "meta_total_unidades": int(round(pd.to_numeric(unidades.meta).fillna(0).sum())),
        "meta_total_municipios": int(out.meta_viviendas.sum()),
    }
    if verbose:
        imprimir_reporte(reporte)
    return out.reset_index(drop=True), reporte


def reparto_mayor_residuo(total: int, pesos: list[float]) -> list[int]:
    """Reparte un entero proporcional a pesos conservando la suma exacta (Hamilton)."""
    s = float(sum(pesos))
    if total <= 0 or s <= 0:
        return [0] * len(pesos)
    cuotas = [total * p / s for p in pesos]
    base = [int(q) for q in cuotas]
    faltan = total - sum(base)
    orden = sorted(range(len(pesos)), key=lambda i: cuotas[i] - base[i], reverse=True)
    for i in orden[:faltan]:
        base[i] += 1
    return base


def imprimir_reporte(r: dict) -> None:
    print("\n=== Empate de municipios PVB ===")
    print(f"Unidades Infonavit leídas:        {r['unidades_infonavit']:>8,}")
    print(f"Municipios 2020 empatados:        {r['municipios_empatados']:>8,}")
    print(f"  · con meta > 0:                 {r['municipios_con_meta']:>8,}")
    print(f"Métodos de empate:                {r['metodos_empate']}")
    print(f"Meta total (unidades Infonavit):  {r['meta_total_unidades']:>8,}")
    print(f"Meta total (municipios 2020):     {r['meta_total_municipios']:>8,}")
    if r["sin_empate"]:
        print(f"\n⚠ {len(r['sin_empate'])} nombre(s) SIN empate (revisar equivalencias):")
        for s in r["sin_empate"]:
            print("   -", s)
    else:
        print("✓ Todos los municipios empataron.")
