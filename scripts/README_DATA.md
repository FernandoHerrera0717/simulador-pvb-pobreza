# Pipeline de datos (local, gratuito)

Todo el procesamiento ocurre en tu máquina con herramientas libres. La app publicada en GitHub Pages
solo lee los archivos estáticos de `public/data/`; **no** consulta Infonavit, CONEVAL ni INEGI en
tiempo de ejecución.

```
data/raw/  (descargas oficiales, fuera de git salvo los CSV del PVB)
   ├─ pvb_unidades_raw.csv · pvb_metas_estatales.csv · pvb_municipios.csv   ← scrape_pvb.py / import_pvb_manual.py
   ├─ coneval/   Concentrado_indicadores_de_pobreza_2020.xlsx · pobreza_20.csv
   ├─ enigh/     conjunto_de_datos_viviendas_enigh_2020_ns.csv
   ├─ censo/     iter_00_cpv2020/…/conjunto_de_datos_iter_00CSV20.csv
   └─ inegi/     mg_2020_integrado.zip
        │
        ├─ build_dataset.py  →  public/data/municipios.json · enigh_params.json · metadata.json
        └─ build_topojson.py →  public/data/mx_municipios.topojson · mx_estados.topojson
```

## 0. Entorno

```powershell
py -3.12 -m venv .venv            # o: python -m venv .venv   (Python ≥ 3.11)
.venv\Scripts\python -m pip install -r scripts\requirements.txt
npm install                        # instala mapshaper (necesario para build_topojson.py)
```

## 1. Descargas oficiales (gratuitas)

| Fuente | Archivo | Guardar en | Tamaño |
|---|---|---|---|
| CONEVAL · Pobreza municipal 2020 ([página](https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx)) | [`Concentrado_indicadores_de_pobreza_2020.zip`](https://www.coneval.org.mx/Medicion/Documents/Pobreza_municipal/2020/Concentrado_indicadores_de_pobreza_2020.zip) → descomprimir el `.xlsx` | `data/raw/coneval/` | 4 MB |
| CONEVAL · Programas de cálculo MMP 2020 ([página](https://www.coneval.org.mx/Medicion/MP/Paginas/Programas_BD_2016-2020.aspx)) | [`R_MMP_2020.zip`](https://www.coneval.org.mx/Medicion/MP/Documents/Programas_calculo_pobreza_MMP_20/R_MMP_2020.zip) → extraer solo `Base final/pobreza_20.csv` | `data/raw/coneval/` | 98 MB |
| INEGI · ENIGH 2020 nueva serie ([página](https://www.inegi.org.mx/programas/enigh/nc/2020/#datos_abiertos)) | [`conjunto_de_datos_enigh_ns_2020_csv.zip`](https://www.inegi.org.mx/contenidos/programas/enigh/nc/2020/datosabiertos/conjunto_de_datos_enigh_ns_2020_csv.zip) → extraer `conjunto_de_datos_viviendas_enigh_2020_ns.csv` | `data/raw/enigh/` | 94 MB |
| INEGI · Censo 2020, ITER | [`iter_00_cpv2020_csv.zip`](https://www.inegi.org.mx/contenidos/programas/ccpv/2020/datosabiertos/iter/iter_00_cpv2020_csv.zip) → descomprimir | `data/raw/censo/` | 37 MB |
| INEGI · Marco Geoestadístico 2020 ([ficha](https://www.inegi.org.mx/app/biblioteca/ficha.html?upc=889463807469)) | `mg_2020_integrado.zip` (sin descomprimir) | `data/raw/inegi/` | 246 MB |

Ejemplo en PowerShell (`curl.exe` viene con Windows 10/11):

```powershell
curl.exe -L -o data\raw\coneval\Concentrado_indicadores_de_pobreza_2020.zip https://www.coneval.org.mx/Medicion/Documents/Pobreza_municipal/2020/Concentrado_indicadores_de_pobreza_2020.zip
```

> `pobreza_20.csv` es la base final de CONEVAL (una fila por persona de la ENIGH 2020) con las seis
> carencias, el número de carencias (`i_privacion`), y los indicadores de ingreso `plp` (< LPI) y
> `plp_e` (< LPEI) ya calculados. Usarla garantiza que la calibración reproduce la medición oficial
> (43.9 % de pobreza nacional en 2020).

## 2. Metas municipales del PVB (Infonavit)

Fuente: pestaña **«Viviendas faltantes por contratar para llegar a la meta»** (`#parentHorizontalTab1`) del
portal Infonavit Constructora. Al elegir una entidad, el botón **«Descargar Información»** exporta
`meta_viviendas_MMYYYY.xlsx` con la meta de cada municipio. Algunas metas vienen **agrupadas por zona
metropolitana** (clave ficticia 8xx/9xx; p. ej. `14998` = Guadalajara + 6 municipios). El pipeline las
reparte entre los municipios miembros **proporcionalmente a la población 2020** (redondeo de mayor
residuo, para conservar la suma) y las marca con `meta_imputada = True`.

**Opción A: scraper automático**

```powershell
.venv\Scripts\python -m playwright install chromium
.venv\Scripts\python scripts\scrape_pvb.py            # agrega --headed para ver la ventana
```

El portal está protegido por Akamai y puede rechazar navegadores automatizados
(`ERR_HTTP2_PROTOCOL_ERROR`). El script **no** intenta evadir esa protección: si falla, usa la opción B o C.

**Opción B: consola de tu navegador (recomendada, ~2 min)**

1. Abre el portal Infonavit en tu navegador habitual, pestaña «Viviendas faltantes…».
2. Presiona F12, ve a **Consola**, pega el contenido de `scripts/infonavit_consola.js` y presiona Enter.
3. Se descarga `pvb_unidades_AAAAMM.csv` con todas las entidades. Luego:

```powershell
.venv\Scripts\python scripts\import_pvb_manual.py $HOME\Downloads\pvb_unidades_202612.csv
```

**Opción C: Excel por entidad**

Descarga con el botón del portal un `meta_viviendas_*.xlsx` por cada entidad, ponlos en una carpeta y ejecuta:

```powershell
.venv\Scripts\python scripts\import_pvb_manual.py ruta\a\carpeta --fecha-corte 2026-12-01
```

Todas las opciones escriben `data/raw/pvb_municipios.csv` con las columnas
`cvegeo, entidad, municipio, meta_viviendas, fecha_corte, fuente_url` (+ `meta_imputada, unidad_infonavit`).
También imprimen en consola cuántos municipios empataron y cuáles no. Los municipios creados
después de 2020 se agregan a `scripts/data/equivalencias_municipios_nuevos.csv`.

## 3. Construir los datos de la app

```powershell
.venv\Scripts\python scripts\build_dataset.py
.venv\Scripts\python scripts\build_topojson.py
```

`build_dataset.py` nunca bloquea el despliegue. Si falta una fuente, genera un sustituto
**demostrativo** con semilla fija y marca `"is_synthetic_demo": true` en `metadata.json`
(`fuentes_estado` indica cuál). La app muestra entonces el banner *«Datos demostrativos — reemplaza
con fuentes oficiales usando scripts/build_dataset.py»*.

### Qué estima `build_dataset.py`

1. **Matriz municipal 3 × 4.** La población de cada municipio se reparte en
   *ingreso (< LPEI, LPEI–LPI, ≥ LPI) × carencias (0, 1, 2, 3+)*. Se estima por IPF (raking) usando
   la matriz estatal de ENIGH 2020 como semilla y cuadrando con los márgenes CONEVAL del municipio.
   Las cinco categorías de pobreza se reproducen exactamente; filas y columnas, con error mediano < 0.01 pp.
2. **Parámetros estatales (ENIGH 2020)** por celda:
   - probabilidad de cada carencia;
   - tamaño del hogar;
   - porcentaje de hogares que rentan;
   - matrices de transición de columna al eliminar *calidad y espacios*, *servicios básicos* o *salud*;
   - distribución de la brecha de ingreso a la siguiente línea, en fracción de la LPI.

   Se contraen hacia el valor nacional cuando la muestra estatal de una celda es pequeña.
3. **Interseccionalidad.** Prevalencia de las 16 combinaciones de *jefatura mujer × hogar indígena ×
   jefatura joven (< 35) × discapacidad* en cada celda. Desviaciones nacionales por combinación de
   carencias, renta y transiciones. Logit ponderado de pobreza y pobreza extrema sobre los cuatro
   atributos con efectos fijos estatales, que se reporta en el modal de Metodología.
4. **Calibración municipal.** Factores `f_cv`, `f_sbv` y `f_salud`, iguales a la tasa CONEVAL del municipio
   entre la tasa implícita en su matriz y las probabilidades estatales.
5. **Censo 2020 (ITER).** Porcentaje de población en hogares indígenas, con discapacidad, hogares con
   jefatura femenina y promedio de ocupantes por vivienda.

Los municipios sin estimación CONEVAL 2020 (Seybaplaya 04012, Honduras de la Sierra 07125 y
La Magdalena Tlaltelulco 29048) se imputan con los valores de su entidad y se marcan con `imputado_coneval`.
