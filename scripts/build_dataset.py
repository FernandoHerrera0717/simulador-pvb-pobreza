"""Construye los datos estáticos del simulador en public/data/.

Entradas (ver scripts/README_DATA.md):
    data/raw/coneval/Concentrado_indicadores_de_pobreza_2020.xlsx   CONEVAL, pobreza municipal 2020
    data/raw/coneval/pobreza_20.csv                                 CONEVAL, base final MMP 2020 (ENIGH 2020)
    data/raw/enigh/conjunto_de_datos_viviendas_enigh_2020_ns.csv    ENIGH 2020, tenencia de la vivienda
    data/raw/censo/**/conjunto_de_datos_iter_00CSV20.csv            Censo 2020, ITER (indígena, hogar, discapacidad)
    data/raw/pvb_municipios.csv                                     metas PVB (scrape_pvb.py o import_pvb_manual.py)

Salidas:
    public/data/municipios.json     arreglos por columna (2,469 municipios)
    public/data/enigh_params.json   parámetros estatales/nacionales de la microsimulación
    public/data/metadata.json       fuentes, fechas, cobertura y bandera is_synthetic_demo

Si falta alguna fuente se genera un sustituto demostrativo (semilla fija) y se marca en metadata.

Modelo (resumen; detalle en el modal de Metodología de la app):
    Cada municipio se representa con la distribución conjunta de su población en 12 celdas
        ingreso r ∈ {E: < LPEI, M: LPEI–LPI, A: ≥ LPI} × carencias k ∈ {0, 1, 2, 3+}
    estimada por IPF (raking) a partir de la matriz estatal de ENIGH 2020 como semilla, cuadrando
    con los márgenes municipales publicados por CONEVAL (pobreza extrema, moderada, vulnerables,
    no pobre, < LPI, < LPEI, 0 y 3+ carencias).
"""
from __future__ import annotations

import json
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common.geo import cargar_catalogo  # noqa: E402
from common.paths import PUBLIC_DATA, PVB_CSV, RAW  # noqa: E402

warnings.filterwarnings("ignore", category=FutureWarning)

CONEVAL_XLSX = RAW / "coneval" / "Concentrado_indicadores_de_pobreza_2020.xlsx"
POBREZA20 = RAW / "coneval" / "pobreza_20.csv"
VIVIENDAS = RAW / "enigh" / "conjunto_de_datos_viviendas_enigh_2020_ns.csv"
PVB_ESTATALES = RAW / "pvb_metas_estatales.csv"

FILAS = ["E", "M", "A"]                       # ingreso: < LPEI, LPEI–LPI, ≥ LPI
COLS = ["0", "1", "2", "3+"]                  # número de carencias
CELDAS = [f"{r}{k}" for r in FILAS for k in COLS]
CARENCIAS = ["rezago_edu", "salud", "seg_social", "calidad_viv", "servicios_viv", "alimentacion"]
IC_CARENCIA = ["ic_rezedu", "ic_asalud", "ic_segsoc", "ic_cv", "ic_sbv", "ic_ali_nc"]
GRUPOS = ["mujer", "indigena", "joven", "discapacidad"]
COMBOS = [tuple((j >> b) & 1 for b in range(4)) for j in range(16)]   # bits: mujer, indígena, joven, discapacidad
# Escenarios de intervención (qué carencias se eliminan al beneficiario):
ESCENARIOS = {"cv": ["ic_cv"], "cv_sbv": ["ic_cv", "ic_sbv"],
              "cv_salud": ["ic_cv", "ic_asalud"], "cv_sbv_salud": ["ic_cv", "ic_sbv", "ic_asalud"]}
GRID_EPS = np.round(np.arange(0, 0.2501, 0.01), 2)   # ahorro como fracción de la LPI
SHRINK_K = 40.0                                       # contracción bayesiana hacia lo nacional (hogares)

REDONDEO = 5


def log(msg: str) -> None:
    print(msg, flush=True)


# ---------------------------------------------------------------------------
# 1. CONEVAL municipal 2020
# ---------------------------------------------------------------------------

CONEVAL_COLS = {  # índice de columna (0-based) en la hoja «Concentrado municipal», año 2020
    1: "cve_ent", 2: "entidad", 3: "cvegeo", 4: "municipio", 7: "pob",
    10: "pobreza", 16: "car_prom_pobreza", 19: "extrema", 28: "moderada", 37: "vul_car",
    46: "vul_ing", 52: "no_pobre",
    58: "rezago_edu", 67: "salud", 76: "seg_social", 85: "calidad_viv", 94: "servicios_viv",
    103: "alimentacion", 112: "al_menos_1", 121: "tres_mas", 130: "plpi", 139: "plpe",
}


def cargar_coneval() -> pd.DataFrame:
    raw = pd.read_excel(CONEVAL_XLSX, sheet_name="Concentrado municipal", header=None, dtype=object)
    df = raw.iloc[:, list(CONEVAL_COLS)].copy()
    df.columns = list(CONEVAL_COLS.values())
    df = df[df.cvegeo.astype(str).str.fullmatch(r"\d{5}")].copy()
    for c in df.columns:
        if c not in ("cve_ent", "entidad", "cvegeo", "municipio"):
            df[c] = pd.to_numeric(df[c], errors="coerce")
    pct = [c for c in df.columns if c not in ("cve_ent", "entidad", "cvegeo", "municipio", "pob", "car_prom_pobreza")]
    df[pct] = df[pct] / 100.0
    df["imputado"] = df.pobreza.isna()
    return df.reset_index(drop=True)


def cargar_coneval_estatal() -> pd.DataFrame:
    raw = pd.read_excel(CONEVAL_XLSX, sheet_name="Concentrado estatal", header=None, dtype=object)
    # Misma estructura sin las dos columnas de municipio (desplazamiento de 2).
    m = {1: "cve_ent", 2: "entidad"}
    m.update({k - 2: v for k, v in CONEVAL_COLS.items() if v not in ("cve_ent", "entidad", "cvegeo", "municipio")})
    df = raw.iloc[:, list(m)].copy()
    df.columns = list(m.values())
    df = df[df.cve_ent.astype(str).str.fullmatch(r"\d{2}")].copy()
    for c in df.columns[2:]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    pct = [c for c in df.columns if c not in ("cve_ent", "entidad", "pob", "car_prom_pobreza")]
    df[pct] = df[pct] / 100.0
    return df.set_index("cve_ent")


# ---------------------------------------------------------------------------
# 2. ENIGH 2020 (base final de pobreza CONEVAL)
# ---------------------------------------------------------------------------

def cargar_enigh() -> pd.DataFrame:
    cols = ["folioviv", "foliohog", "numren", "factor", "rururb", "ent", "edad", "sexo", "parentesco",
            "plp_e", "plp", "pobreza", "pobreza_e", "i_privacion", "ictpc", "hli", "discap", *IC_CARENCIA]
    p = pd.read_csv(POBREZA20, usecols=cols, dtype={"folioviv": str, "foliohog": str, "parentesco": str},
                    low_memory=False)
    p = p[p.pobreza.notna() & p.i_privacion.notna() & p.plp.notna()].copy()
    p["n_car"] = p.i_privacion.round().astype(int)   # número de carencias (0–6)
    p["cve_ent"] = p.ent.astype(int).astype(str).str.zfill(2)
    p["hog"] = p.folioviv + "-" + p.foliohog
    p["fila"] = np.where(p.plp_e == 1, 0, np.where(p.plp == 1, 1, 2))
    p["col"] = np.minimum(p.n_car, 3)
    p["celda"] = p.fila * 4 + p.col

    # Atributos del hogar (interseccionales): jefatura mujer / joven, hogar indígena (jefe o cónyuge
    # hablante de lengua indígena), al menos un integrante con discapacidad.
    par = p.parentesco.str[0]
    jefe = p[par == "1"].drop_duplicates("hog").set_index("hog")
    h = pd.DataFrame(index=p.hog.unique())
    h["mujer"] = (jefe.sexo == 2).reindex(h.index).fillna(False)
    h["joven"] = (jefe.edad < 35).reindex(h.index).fillna(False)
    h["indigena"] = p[par.isin(["1", "2"])].groupby("hog").hli.max().reindex(h.index).fillna(0) == 1
    h["discapacidad"] = p.groupby("hog").discap.max().reindex(h.index).fillna(0) == 1
    h = h.astype(int)
    p = p.join(h, on="hog")
    p["combo"] = p.mujer + 2 * p.indigena + 4 * p.joven + 8 * p.discapacidad

    # Tenencia de la vivienda (renta) → ENIGH viviendas
    if VIVIENDAS.exists():
        v = pd.read_csv(VIVIENDAS, usecols=["folioviv", "tenencia"], dtype=str, encoding="utf-8-sig")
        p = p.merge(v, on="folioviv", how="left")
        p["renta"] = (p.tenencia == "1").astype(int)
    else:
        p["renta"] = 0

    # Brecha a la siguiente línea en unidades de LPI (para la elasticidad de ingreso)
    lineas = {}
    for rr in (0, 1):
        s = p[p.rururb == rr]
        lineas[rr] = (float(s[s.plp_e == 0].ictpc.min()), float(s[s.plp == 0].ictpc.min()))
    lpe = p.rururb.map({k: v[0] for k, v in lineas.items()})
    lpi = p.rururb.map({k: v[1] for k, v in lineas.items()})
    p["brecha"] = np.where(p.fila == 0, (lpe - p.ictpc) / lpi, np.where(p.fila == 1, (lpi - p.ictpc) / lpi, np.nan))
    p.attrs["lineas"] = {"lpei_urbana": round(lineas[0][0], 2), "lpi_urbana": round(lineas[0][1], 2),
                         "lpei_rural": round(lineas[1][0], 2), "lpi_rural": round(lineas[1][1], 2)}
    return p


def _wmean(x: pd.Series, w: pd.Series) -> float:
    s = w.sum()
    return float((x * w).sum() / s) if s > 0 else float("nan")


def _destino(p: pd.DataFrame, quitar: list[str]) -> pd.Series:
    """Columna de carencias (0..3) tras eliminar las carencias indicadas."""
    n = p.n_car - p[quitar].fillna(0).astype(int).sum(axis=1)
    return np.minimum(n.clip(lower=0), 3)


def parametros_grupo(p: pd.DataFrame) -> dict:
    """Parámetros por celda para un subconjunto (estado o nacional)."""
    w = p.factor
    out: dict = {}
    pob_celda = w.groupby(p.celda).sum().reindex(range(12), fill_value=0)
    out["matriz"] = (pob_celda / pob_celda.sum()).tolist()
    hog_celda = p.drop_duplicates(["hog", "celda"]).groupby("celda").factor.sum().reindex(range(12), fill_value=0)
    out["n_hog"] = p.drop_duplicates(["hog", "celda"]).groupby("celda").size().reindex(range(12), fill_value=0).tolist()
    out["tam_hog"] = (pob_celda / hog_celda.replace(0, np.nan)).tolist()
    out["p_car"] = [[_wmean(p.loc[p.celda == c, ic].fillna(0), w[p.celda == c]) for c in range(12)]
                    for ic in IC_CARENCIA]
    out["renta"] = [_wmean(p.loc[p.celda == c, "renta"], w[p.celda == c]) for c in range(12)]
    out["combo"] = [(w[p.celda == c].groupby(p.combo[p.celda == c]).sum().reindex(range(16), fill_value=0)
                     / max(w[p.celda == c].sum(), 1e-9)).tolist() for c in range(12)]
    trans = {}
    for nombre, quitar in ESCENARIOS.items():
        dest = _destino(p, quitar)
        mats = []
        for c in range(12):
            m = p.celda == c
            d = w[m].groupby(dest[m]).sum().reindex(range(4), fill_value=0)
            tot = d.sum()
            mats.append((d / tot).tolist() if tot > 0 else [1.0 if k == c % 4 else 0.0 for k in range(4)])
        trans[nombre] = mats
    out["trans"] = trans
    out["brecha"] = {}
    for fila, nom in ((0, "E"), (1, "M")):
        m = p.fila == fila
        b, ww = p.brecha[m].to_numpy(), w[m].to_numpy()
        tot = ww.sum()
        out["brecha"][nom] = [float(ww[b <= e].sum() / tot) if tot > 0 else 0.0 for e in GRID_EPS]
    return out


def contraer(estado: dict, nacional: dict) -> dict:
    """Contracción empírica-Bayes de parámetros estatales hacia los nacionales, por celda."""
    n = np.array(estado["n_hog"], dtype=float)
    a = n / (n + SHRINK_K)                    # peso del dato estatal

    def mezcla(e, nat):
        e, nat = np.nan_to_num(np.asarray(e, float), nan=np.nan), np.asarray(nat, float)
        e = np.where(np.isnan(e), nat, e)
        if e.ndim == 1:
            return (a * e + (1 - a) * nat).tolist()
        if e.shape[0] == 12:                  # [celda][x]
            return (a[:, None] * e + (1 - a[:, None]) * nat).tolist()
        return (a[None, :] * e + (1 - a[None, :]) * nat).tolist()   # [x][celda]

    out = {"matriz": estado["matriz"], "tam_hog": mezcla(estado["tam_hog"], nacional["tam_hog"]),
           "p_car": mezcla(estado["p_car"], nacional["p_car"]), "renta": mezcla(estado["renta"], nacional["renta"]),
           "combo": mezcla(estado["combo"], nacional["combo"]),
           "trans": {k: mezcla(estado["trans"][k], nacional["trans"][k]) for k in ESCENARIOS},
           "brecha": estado["brecha"], "n_hog": estado["n_hog"]}
    return out


def parametros_combo_nacional(p: pd.DataFrame) -> dict:
    """Desviaciones nacionales por combinación de grupos (celda × combo), contraídas al promedio de la celda."""
    nat = parametros_grupo(p)
    res = {"p_cv": [], "p_sbv": [], "p_salud": [], "renta": [], "trans": {k: [] for k in ESCENARIOS}}
    for c in range(12):
        sub = p[p.celda == c]
        fila = {k: [] for k in ("p_cv", "p_sbv", "p_salud", "renta")}
        tr = {k: [] for k in ESCENARIOS}
        for j in range(16):
            s = sub[sub.combo == j]
            nh = s.hog.nunique()
            a = nh / (nh + SHRINK_K)
            w = s.factor
            base = {"p_cv": nat["p_car"][3][c], "p_sbv": nat["p_car"][4][c], "p_salud": nat["p_car"][1][c],
                    "renta": nat["renta"][c]}
            vals = {"p_cv": _wmean(s.ic_cv.fillna(0), w) if nh else 0, "p_sbv": _wmean(s.ic_sbv.fillna(0), w) if nh else 0,
                    "p_salud": _wmean(s.ic_asalud.fillna(0), w) if nh else 0, "renta": _wmean(s.renta, w) if nh else 0}
            for k in fila:
                v = vals[k] if nh and not np.isnan(vals[k]) else base[k]
                fila[k].append(round(a * v + (1 - a) * base[k], REDONDEO))
            for nombre, quitar in ESCENARIOS.items():
                basev = np.array(nat["trans"][nombre][c])
                if nh:
                    d = w.groupby(_destino(s, quitar)).sum().reindex(range(4), fill_value=0)
                    v = (d / d.sum()).to_numpy() if d.sum() > 0 else basev
                else:
                    v = basev
                tr[nombre].append(np.round(a * v + (1 - a) * basev, REDONDEO).tolist())
        for k in fila:
            res[k].append(fila[k])
        for nombre in ESCENARIOS:
            res["trans"][nombre].append(tr[nombre])
    return res


def logit_grupos(p: pd.DataFrame) -> dict:
    """Logit ponderado de pobreza y pobreza extrema sobre atributos del hogar + efectos fijos estatales."""
    import statsmodels.api as sm

    X = p[GRUPOS].astype(float)
    X = pd.concat([X, pd.get_dummies(p.cve_ent, prefix="ent", drop_first=True, dtype=float)], axis=1)
    X = sm.add_constant(X)
    fw = p.factor / p.factor.mean()
    res = {}
    for y in ("pobreza", "pobreza_e"):
        m = sm.GLM(p[y].astype(float), X, family=sm.families.Binomial(), freq_weights=fw).fit()
        res["extrema" if y == "pobreza_e" else "pobreza"] = {
            g: {"coef": round(float(m.params[g]), 4), "odds_ratio": round(float(np.exp(m.params[g])), 4)}
            for g in GRUPOS}
    return res


# ---------------------------------------------------------------------------
# 3. IPF municipal
# ---------------------------------------------------------------------------

# Restricciones lineales: (índices de celdas, columna de CONEVAL). Las 5 categorías de pobreza
# forman una partición de las 12 celdas y se aplican al final de cada ciclo, de modo que se
# reproducen exactamente; filas (< LPEI, LPEI–LPI) y columnas (0, 3+) se ajustan lo más posible.
RESTRICCIONES = [
    ([0, 1, 2, 3], "plpe"),               # fila E
    ([4, 5, 6, 7], "plpi_menos_plpe"),    # fila M
    ([3, 7, 11], "tres_mas"),             # columna 3+
    ([0, 4, 8], "cero_car"),              # columna 0
    ([8], "no_pobre"),                    # A0
    ([9, 10, 11], "vul_car"),             # A1..A3
    ([0, 4], "vul_ing"),                  # E0, M0
    ([3], "extrema"),                     # E3
    ([1, 2, 5, 6, 7], "moderada"),        # E1, E2, M1, M2, M3
]


def ipf(semilla: np.ndarray, objetivos: dict[str, float], iters: int = 200, tol: float = 1e-9) -> np.ndarray:
    x = np.clip(semilla.astype(float), 1e-6, None)
    x /= x.sum()
    for _ in range(iters):
        x_prev = x.copy()
        for idx, nombre in RESTRICCIONES:
            t = objetivos.get(nombre)
            if t is None or not np.isfinite(t):
                continue
            s = x[idx].sum()
            if s > 0:
                x[idx] *= max(t, 0.0) / s
        x /= x.sum()
        if np.abs(x - x_prev).max() < tol:
            break
    return x


def matrices_municipales(mun: pd.DataFrame, params_est: dict) -> np.ndarray:
    out = np.zeros((len(mun), 12))
    for i, r in enumerate(mun.itertuples(index=False)):
        semilla = np.asarray(params_est[r.cve_ent]["matriz"])
        obj = {"no_pobre": r.no_pobre, "vul_car": r.vul_car, "vul_ing": r.vul_ing, "extrema": r.extrema,
               "moderada": r.moderada, "plpe": r.plpe, "plpi_menos_plpe": r.plpi - r.plpe,
               "tres_mas": r.tres_mas, "cero_car": 1 - r.al_menos_1}
        out[i] = ipf(semilla, obj)
    return out


# ---------------------------------------------------------------------------
# 4. Censo 2020 (ITER municipal)
# ---------------------------------------------------------------------------

def cargar_iter() -> pd.DataFrame | None:
    f = next((RAW / "censo").rglob("conjunto_de_datos_iter_00CSV20.csv"), None)
    if f is None:
        return None
    cols = ["ENTIDAD", "MUN", "LOC", "POBTOT", "PHOG_IND", "PCON_DISC", "TOTHOG", "HOGJEF_F", "PROM_OCUP",
            "VIVPAR_HAB", "VPH_PISOTI", "VPH_1CUART"]
    df = pd.read_csv(f, dtype=str, usecols=cols, encoding="utf-8-sig")
    df = df[(df.LOC == "0000") & (df.MUN != "000") & (df.ENTIDAD != "00")].copy()
    df["cvegeo"] = df.ENTIDAD.str.zfill(2) + df.MUN.str.zfill(3)
    for c in cols[3:]:
        df[c] = pd.to_numeric(df[c], errors="coerce")
    return pd.DataFrame({
        "cvegeo": df.cvegeo,
        "pct_indigena": (df.PHOG_IND / df.POBTOT).clip(0, 1),
        "pct_discapacidad": (df.PCON_DISC / df.POBTOT).clip(0, 1),
        "pct_jefa": (df.HOGJEF_F / df.TOTHOG).clip(0, 1),
        "tam_hog": df.PROM_OCUP,
        "hogares": df.TOTHOG,
    })


# ---------------------------------------------------------------------------
# 5. Datos demostrativos (si faltan fuentes)
# ---------------------------------------------------------------------------

def coneval_sintetico(cat: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    n = len(cat)
    base = rng.beta(2.2, 2.6, n)                         # «nivel de rezago» latente
    extrema = np.clip(base ** 2.2 * 0.55, 0.002, 0.7)
    pobreza = np.clip(extrema + 0.15 + base * 0.45, 0.05, 0.98)
    moderada = pobreza - extrema
    vul_ing = np.clip(0.02 + rng.normal(0.06, 0.02, n), 0.0, 0.2)
    vul_car = np.clip((1 - pobreza - vul_ing) * rng.uniform(0.35, 0.8, n), 0, None)
    no_pobre = np.clip(1 - pobreza - vul_ing - vul_car, 0, None)
    plpi = pobreza + vul_ing
    plpe = np.clip(extrema + base * 0.2, extrema, plpi)
    tres = np.clip(extrema * 1.3 + base * 0.25, extrema, pobreza + vul_car)
    df = pd.DataFrame({
        "cve_ent": cat.cve_ent, "entidad": cat.entidad, "cvegeo": cat.cvegeo, "municipio": cat.municipio,
        "pob": cat.pobtot_2020.clip(lower=100), "pobreza": pobreza, "car_prom_pobreza": 2 + base,
        "extrema": extrema, "moderada": moderada, "vul_car": vul_car, "vul_ing": vul_ing, "no_pobre": no_pobre,
        "rezago_edu": np.clip(0.1 + base * 0.35, 0, 1), "salud": np.clip(0.2 + base * 0.3, 0, 1),
        "seg_social": np.clip(0.35 + base * 0.5, 0, 1), "calidad_viv": np.clip(0.03 + base ** 1.5 * 0.5, 0, 1),
        "servicios_viv": np.clip(0.05 + base ** 1.3 * 0.7, 0, 1), "alimentacion": np.clip(0.12 + base * 0.25, 0, 1),
        "al_menos_1": np.clip(pobreza + vul_car, 0, 1), "tres_mas": tres, "plpi": plpi, "plpe": plpe,
    })
    df["imputado"] = False
    return df


def pvb_sintetico(mun: pd.DataFrame, rng: np.random.Generator) -> pd.DataFrame:
    """~330 municipios urbanos con metas proporcionales a población, como el patrón real del PVB."""
    pob = mun.pob.to_numpy()
    elegibles = np.argsort(-pob)[:330]
    meta = np.zeros(len(mun), dtype=int)
    meta[elegibles] = np.round(pob[elegibles] * rng.uniform(0.002, 0.012, len(elegibles))).astype(int)
    return pd.DataFrame({"cvegeo": mun.cvegeo, "meta_viviendas": meta, "meta_imputada": False})


# ---------------------------------------------------------------------------
# 6. Ensamblado
# ---------------------------------------------------------------------------

def r5(x) -> list:
    return [None if (v is None or (isinstance(v, float) and not np.isfinite(v))) else round(float(v), REDONDEO)
            for v in x]


def limpiar(o):
    if isinstance(o, dict):
        return {k: limpiar(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [limpiar(v) for v in o]
    if isinstance(o, (float, np.floating)):
        return None if not np.isfinite(o) else round(float(o), REDONDEO)
    if isinstance(o, np.integer):
        return int(o)
    return o


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    rng = np.random.default_rng(20201)
    cat = cargar_catalogo()
    fuentes = {}

    # --- CONEVAL municipal
    if CONEVAL_XLSX.exists():
        log("· CONEVAL 2020 municipal…")
        mun = cargar_coneval()
        est = cargar_coneval_estatal()
        fuentes["coneval"] = "oficial"
        imputar = mun.imputado
        if imputar.any():
            for c in est.columns:
                if c in mun.columns and c not in ("entidad", "pob"):
                    mun.loc[imputar, c] = mun.loc[imputar, "cve_ent"].map(est[c])
            pob_cat = dict(zip(cat.cvegeo, cat.pobtot_2020))
            mun.loc[imputar & mun.pob.isna(), "pob"] = mun.loc[imputar & mun.pob.isna(), "cvegeo"].map(pob_cat)
            log(f"  imputados con valores estatales: {', '.join(mun.loc[imputar, 'cvegeo'])}")
    else:
        log("⚠ Falta CONEVAL municipal: se generan indicadores DEMOSTRATIVOS.")
        mun, est = coneval_sintetico(cat, rng), None
        fuentes["coneval"] = "demo"
    mun["pob"] = mun.pob.fillna(0).astype(int)

    # --- ENIGH / microsimulación
    if POBREZA20.exists():
        log("· ENIGH 2020 (base de pobreza CONEVAL): parámetros estatales…")
        p = cargar_enigh()
        nacional = parametros_grupo(p)
        params_est = {}
        for e in sorted(p.cve_ent.unique()):
            params_est[e] = contraer(parametros_grupo(p[p.cve_ent == e]), nacional)
        log("· ENIGH 2020: desviaciones nacionales por combinación de grupos (16 combos × 12 celdas)…")
        combo = parametros_combo_nacional(p)
        log("· ENIGH 2020: logit ponderado de pobreza por grupo…")
        try:
            logit = logit_grupos(p)
        except Exception as exc:  # pragma: no cover
            log(f"  (logit omitido: {exc})")
            logit = None
        prevalencia = {g: _wmean(p[g], p.factor) for g in GRUPOS}
        lineas = p.attrs["lineas"]
        fuentes["enigh"] = "oficial"
    else:
        log("⚠ Falta ENIGH/pobreza_20: se usan parámetros DEMOSTRATIVOS.")
        nacional, params_est, combo, logit, prevalencia, lineas = parametros_demo(mun)
        fuentes["enigh"] = "demo"

    # --- IPF municipal
    log("· IPF municipal (12 celdas ingreso × carencias)…")
    M = matrices_municipales(mun, params_est)
    cat_err = max(abs(M[:, 3] - mun.extrema).max(), abs(M[:, 8] - mun.no_pobre).max(),
                  abs(M[:, [1, 2, 5, 6, 7]].sum(1) - mun.moderada).max())
    fila_err = np.abs(M[:, :4].sum(1) - mun.plpe) + np.abs(M[:, :8].sum(1) - mun.plpi)
    col_err = np.abs(M[:, [3, 7, 11]].sum(1) - mun.tres_mas)
    log(f"  error máx. categorías CONEVAL: {cat_err:.1e}")
    log(f"  error filas (<LPEI,<LPI): mediana {np.median(fila_err)*100:.2f} pp · p95 {np.percentile(fila_err, 95)*100:.2f} pp")
    log(f"  error columna 3+ carencias:  mediana {np.median(col_err)*100:.2f} pp · p95 {np.percentile(col_err, 95)*100:.2f} pp")

    # Factores de calibración municipal de carencias de vivienda y salud:
    # tasa CONEVAL / tasa implicada por la matriz × probabilidades estatales.
    def factor(idx_car: int, col: str) -> np.ndarray:
        pc = np.array([params_est[e]["p_car"][idx_car] for e in mun.cve_ent])
        impl = (M * pc).sum(1)
        return np.clip(mun[col].to_numpy() / np.where(impl > 1e-9, impl, np.nan), 0.05, 6.0)

    f_cv, f_sbv, f_salud = (np.nan_to_num(factor(i, c), nan=1.0) for i, c in
                            ((3, "calidad_viv"), (4, "servicios_viv"), (1, "salud")))

    # --- Censo (demografía municipal)
    it = cargar_iter()
    if it is not None:
        mun = mun.merge(it, on="cvegeo", how="left")
        fuentes["censo"] = "oficial"
    else:
        mun["pct_indigena"] = rng.beta(0.6, 4, len(mun))
        mun["pct_discapacidad"] = rng.uniform(0.04, 0.09, len(mun))
        mun["pct_jefa"] = rng.uniform(0.25, 0.4, len(mun))
        mun["tam_hog"] = rng.uniform(3.2, 4.3, len(mun))
        mun["hogares"] = mun.pob / mun.tam_hog
        fuentes["censo"] = "demo"
    mun["tam_hog"] = mun.tam_hog.fillna(3.6).clip(2, 7)
    mun["hogares"] = mun.hogares.fillna(mun.pob / mun.tam_hog)

    # --- PVB
    pvb_info = {}
    ent_oficiales: list[str] = []
    if PVB_CSV.exists():
        pvb = pd.read_csv(PVB_CSV, dtype={"cvegeo": str})
        pvb_info = {"fecha_corte": str(pvb.fecha_corte.max()) if len(pvb) else None,
                    "fuente_url": str(pvb.fuente_url.iloc[0]) if len(pvb) else None}
        ent_oficiales = sorted(set(pvb.cvegeo.str[:2]))
    # Cobertura parcial: las entidades sin metas oficiales importadas reciben metas DEMOSTRATIVAS.
    faltan = sorted(set(mun.cve_ent) - set(ent_oficiales))
    if faltan:
        log(f"⚠ Sin metas oficiales para {len(faltan)} entidades: se usan metas PVB DEMOSTRATIVAS en ellas.")
        demo = pvb_sintetico(mun, rng)
        demo = demo[demo.cvegeo.str[:2].isin(faltan)]
        pvb = pd.concat([pvb[["cvegeo", "meta_viviendas", "meta_imputada"]], demo], ignore_index=True) \
            if ent_oficiales else demo
    fuentes["pvb"] = "oficial" if not faltan else ("parcial" if ent_oficiales else "demo")
    pvb["meta_imputada"] = pvb.meta_imputada.astype(str).str.lower().isin(["true", "1"])
    pvb = pvb.groupby("cvegeo", as_index=False).agg(meta_viviendas=("meta_viviendas", "sum"),
                                                    meta_imputada=("meta_imputada", "any"))
    mun = mun.merge(pvb, on="cvegeo", how="left")
    no_empatados = sorted(set(pvb.cvegeo) - set(mun.cvegeo))
    mun["meta_viviendas"] = mun.meta_viviendas.fillna(0).astype(int)
    mun["meta_imputada"] = mun.meta_imputada.fillna(False).astype(bool)

    # --- Salidas
    PUBLIC_DATA.mkdir(parents=True, exist_ok=True)
    mun = mun.sort_values("cvegeo").reset_index(drop=True)
    orden = {c: i for i, c in enumerate(mun.cvegeo)}
    M = M[[orden[c] for c in mun.cvegeo]] if len(M) == len(mun) else M
    columnas = {
        "cvegeo": mun.cvegeo.tolist(), "cve_ent": mun.cve_ent.tolist(), "municipio": mun.municipio.tolist(),
        "pob": mun.pob.astype(int).tolist(), "hogares": [int(round(x)) for x in mun.hogares],
        "tam_hog": r5(mun.tam_hog),
        **{c: r5(mun[c]) for c in ["pobreza", "extrema", "moderada", "vul_car", "vul_ing", "no_pobre",
                                    *CARENCIAS, "plpi", "plpe", "tres_mas", "al_menos_1", "car_prom_pobreza",
                                    "pct_indigena", "pct_discapacidad", "pct_jefa"]},
        "meta_pvb": mun.meta_viviendas.tolist(), "meta_imputada": mun.meta_imputada.astype(int).tolist(),
        "meta_demo": (~mun.cve_ent.isin(ent_oficiales)).astype(int).tolist(),
        "imputado_coneval": mun.imputado.astype(int).tolist(),
        "f_cv": r5(f_cv), "f_sbv": r5(f_sbv), "f_salud": r5(f_salud),
        "matriz": [r5(row) for row in M],
    }
    with open(PUBLIC_DATA / "municipios.json", "w", encoding="utf-8") as fh:
        json.dump({"n": len(mun), "celdas": CELDAS, "carencias": CARENCIAS, "columnas": columnas},
                  fh, ensure_ascii=False, separators=(",", ":"))

    entidades = (cat.drop_duplicates("cve_ent").set_index("cve_ent").entidad.to_dict())
    enigh = {
        "anio": 2020, "celdas": CELDAS, "carencias_orden": CARENCIAS, "grupos": GRUPOS,
        "combos": [list(c) for c in COMBOS], "escenarios": list(ESCENARIOS), "grid_eps": GRID_EPS.tolist(),
        "lineas_2020": lineas, "prevalencia_grupos": prevalencia, "logit": logit,
        "nacional": {k: v for k, v in nacional.items() if k != "n_hog"},
        "estados": {e: {k: v for k, v in d.items() if k != "n_hog"} for e, d in params_est.items()},
        "combo_nacional": combo,
    }
    with open(PUBLIC_DATA / "enigh_params.json", "w", encoding="utf-8") as fh:
        json.dump(limpiar(enigh), fh, ensure_ascii=False, separators=(",", ":"))

    est_pvb = None
    if PVB_ESTATALES.exists():
        e = pd.read_csv(PVB_ESTATALES, dtype={"clave": str, "cve_ent": str})
        est_pvb = {r.cve_ent: int(r.meta) for r in e.itertuples() if r.cve_ent != "00"}
    con_meta = int((mun.meta_viviendas > 0).sum())
    meta = {
        "titulo": "Simulador de Impacto del PVB en la Pobreza Multidimensional Municipal",
        "generado": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "is_synthetic_demo": any(v in ("demo", "parcial") for v in fuentes.values()),
        "fuentes_estado": fuentes,
        "anio_base_coneval": 2020, "anio_enigh": 2020,
        "pvb": {
            "fecha_corte": pvb_info.get("fecha_corte"), "fuente_url": pvb_info.get("fuente_url"),
            "definicion": "Viviendas faltantes por contratar para llegar a la meta (desglose municipal Infonavit)",
            "meta_total": int(mun.meta_viviendas.sum()), "municipios_con_meta": con_meta,
            "municipios_meta_imputada": int(mun.meta_imputada.sum()),
            "cvegeo_no_empatados": no_empatados, "metas_estatales_publicadas": est_pvb,
            "entidades_oficiales": ent_oficiales,
            "meta_oficial_total": int(mun.loc[mun.cve_ent.isin(ent_oficiales), "meta_viviendas"].sum()),
        },
        "cobertura": {"municipios": len(mun), "municipios_coneval_imputados": mun.loc[mun.imputado, "cvegeo"].tolist()},
        "entidades": entidades,
        "fuentes": [
            {"nombre": "Infonavit · Programa de Vivienda para el Bienestar (metas municipales)", "url": pvb_info.get("fuente_url")},
            {"nombre": "CONEVAL · Pobreza municipal 2020", "url": "https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx"},
            {"nombre": "CONEVAL · Programas de cálculo y bases de datos MMP 2020 (ENIGH 2020)", "url": "https://www.coneval.org.mx/Medicion/MP/Paginas/Programas_BD_2016-2020.aspx"},
            {"nombre": "INEGI · ENIGH 2020 (nueva serie)", "url": "https://www.inegi.org.mx/programas/enigh/nc/2020/"},
            {"nombre": "INEGI · Censo de Población y Vivienda 2020 (ITER)", "url": "https://www.inegi.org.mx/programas/ccpv/2020/"},
            {"nombre": "INEGI · Marco Geoestadístico 2020", "url": "https://www.inegi.org.mx/app/biblioteca/ficha.html?upc=889463807469"},
        ],
    }
    with open(PUBLIC_DATA / "metadata.json", "w", encoding="utf-8") as fh:
        json.dump(limpiar(meta), fh, ensure_ascii=False, indent=2)

    for f in ("municipios.json", "enigh_params.json", "metadata.json"):
        log(f"  → public/data/{f}: {(PUBLIC_DATA / f).stat().st_size / 1024:,.0f} KB")
    log(f"\nMunicipios: {len(mun):,} · con meta PVB: {con_meta:,} · meta total: {int(mun.meta_viviendas.sum()):,}")
    log(f"Fuentes: {fuentes} · is_synthetic_demo={meta['is_synthetic_demo']}")
    return 0


def parametros_demo(mun: pd.DataFrame):
    """Parámetros plausibles (no estimados) para correr sin ENIGH."""
    matriz = np.array([0.004, 0.02, 0.03, 0.05, 0.03, 0.10, 0.12, 0.09, 0.22, 0.17, 0.10, 0.06])
    matriz = (matriz / matriz.sum()).tolist()
    pcar = [[0 if c % 4 == 0 else min(0.9, 0.08 * (c % 4) + 0.05 * (2 - c // 4) + base) for c in range(12)]
            for base in (0.10, 0.12, 0.35, 0.05, 0.08, 0.10)]
    trans = {}
    for nombre in ESCENARIOS:
        q = {"cv": 0.25, "cv_sbv": 0.45, "cv_salud": 0.4, "cv_sbv_salud": 0.55}[nombre]
        trans[nombre] = [[1.0 if k == c % 4 else 0.0 for k in range(4)] if c % 4 == 0 else
                         [q if k == c % 4 - 1 else (1 - q if k == c % 4 else 0.0) for k in range(4)]
                         for c in range(12)]
    nacional = {"matriz": matriz, "tam_hog": [3.8] * 12, "p_car": pcar, "renta": [0.15] * 12,
                "combo": [[1 / 16] * 16 for _ in range(12)], "trans": trans,
                "brecha": {"E": np.linspace(0, 0.5, len(GRID_EPS)).tolist(), "M": np.linspace(0, 0.4, len(GRID_EPS)).tolist()},
                "n_hog": [100] * 12}
    estados = {e: dict(nacional) for e in sorted(mun.cve_ent.unique())}
    combo = {"p_cv": [[pcar[3][c]] * 16 for c in range(12)], "p_sbv": [[pcar[4][c]] * 16 for c in range(12)],
             "p_salud": [[pcar[1][c]] * 16 for c in range(12)], "renta": [[0.15] * 16 for _ in range(12)],
             "trans": {k: [[v[c]] * 16 for c in range(12)] for k, v in trans.items()}}
    lineas = {"lpei_urbana": 1702.37, "lpi_urbana": 3559.99, "lpei_rural": 1299.31, "lpi_rural": 2520.62}
    return nacional, estados, combo, None, {g: 0.2 for g in GRUPOS}, lineas


if __name__ == "__main__":
    raise SystemExit(main())
