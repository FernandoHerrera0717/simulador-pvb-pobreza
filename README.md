# Simulador de Impacto del Programa de Vivienda para el Bienestar (PVB) en la Pobreza Multidimensional Municipal

**App en vivo:** https://FernandoHerrera0717.github.io/simulador-pvb-pobreza/

Herramienta web 100 % estática para estimar cómo cambiaría la pobreza multidimensional de los
**2,469 municipios de México** (medición CONEVAL 2020) si se construyen las viviendas del Programa de
Vivienda para el Bienestar. Usa las metas municipales oficiales de Infonavit: **709,306 viviendas**
faltantes por contratar, con corte al 1 de diciembre de 2026. Todo se calcula en el navegador:
no hay backend, base de datos, APIs de pago ni tokens, y el mapa funciona sin servicios de mosaicos.

## Qué permite hacer

- **Dos modos de simulación.**
  - *Meta oficial PVB:* viviendas = meta municipal de Infonavit; costo fiscal = Σ viviendas × costo unitario.
  - *Presupuesto restringido:* ⌊presupuesto / costo⌋ viviendas, repartidas según un criterio de priorización (meta PVB, rezago en calidad y espacios, servicios básicos, pobreza extrema o población indígena). Se puede topar cada municipio a su rezago habitacional.
- **Supuestos editables.**
  - Costo de vivienda nueva y de mejoramiento, y la mezcla entre ambas.
  - Focalización por categoría CONEVAL (errores de inclusión y exclusión).
  - Prioridad demográfica: jefatura femenina, hogar indígena, jefatura joven y discapacidad.
  - Cobertura de servicios básicos, ahorro en renta (0–25 % de la LPI), efecto indirecto en salud y personas por vivienda.
- **Escenarios en un clic.** «Meta PVB Inercial», «Focalización Extrema e Indígena» y «Vivienda + Servicios + Renta», además de **Restaurar base**.
- **Resultados.**
  - Seis indicadores clave: viviendas, costo fiscal, salidas de pobreza y de pobreza extrema, carencia de calidad y espacios, y costo por salida de pobreza.
  - Mapa coroplético con 5 capas. Al pasar el cursor sobre un municipio aparece su resumen; al hacer clic se abre un panel *Antes/Después* con las 6 carencias, las líneas de ingreso LPI/LPEI y las categorías CONEVAL.
  - Cuatro gráficas: cascada, antes/después, dispersión clicable y sensibilidad demográfica.
- **Nivel nacional o por entidad**, buscador de municipios, modal de metodología y **descarga CSV** de resultados municipales.

### Resultados de referencia (nacional, datos al 1-dic-2026)

| Escenario | Viviendas | Costo | Salen de pobreza | Salen de pobreza extrema |
|---|---:|---:|---:|---:|
| Meta PVB Inercial | 709,306 | $377.7 mil mdp | 27,087 (−0.02 pp) | 23,854 (−0.02 pp) |
| Focalización Extrema e Indígena | 751,173 | $400.0 mil mdp | 38,677 (−0.03 pp) | 536,413 (−0.42 pp) |
| Vivienda + Servicios + Renta | 709,306 | $425.6 mil mdp | 55,883 (−0.04 pp) | 37,701 (−0.03 pp) |

Que la reducción de la pobreza total sea pequeña es un resultado del modelo, no un error. Para dejar de
ser pobre se necesita no tener ninguna carencia o superar la línea de pobreza por ingresos, y la vivienda
resuelve sobre todo una carencia: calidad y espacios. Por eso el efecto se concentra en la pobreza extrema,
y crece cuando el programa llega a los hogares más pobres.

## Cómo usarla

1. Elige el modo en la barra superior y, si quieres, una entidad o un municipio con el buscador.
2. Ajusta los parámetros en el panel izquierdo o aplica un escenario. Los resultados se recalculan en unos 10–25 ms.
3. Cambia de capa en el mapa y haz clic en un municipio para ver su detalle.
4. Descarga el CSV del ámbito seleccionado con el botón **CSV**.

## Metodología (resumen)

La explicación completa está en el modal **Metodología** de la app y en
[`scripts/README_DATA.md`](scripts/README_DATA.md).

1. **Matriz ingreso × carencias.** Cada municipio tiene una matriz de 12 celdas: 3 tramos de ingreso (menos que la LPEI, entre LPEI y LPI, LPI o más) por 4 tramos de carencias (0, 1, 2, 3+). Se estima con ajuste proporcional iterativo (IPF): parte de la matriz estatal de la ENIGH 2020 y se ajusta a los márgenes municipales publicados por CONEVAL.
2. **Asignación.** Las viviendas se convierten en personas beneficiarias según el tamaño de hogar del Censo 2020. Se reparten entre las celdas según los pesos de focalización, con un tope del 90 % de cada celda.
3. **Prioridad demográfica.** Cada hogar recibe una razón de momios Π OR_g según su combinación de 16 perfiles demográficos de la ENIGH. Los efectos se multiplican en lugar de sumarse, así que ningún grupo puede pasar del 100 %.
4. **Transiciones CONEVAL.**
   - *Carencias:* la vivienda nueva elimina la carencia de calidad y espacios, y la de servicios básicos con probabilidad igual a la cobertura. Las matrices de transición se estiman en la ENIGH 2020 y se calibran por municipio.
   - *Ingreso:* el ahorro en renta mueve hacia arriba a los hogares que quedan cerca de la LPEI o la LPI.
   - *Ejemplos de las reglas:* pasar de 3 a 2 carencias con ingreso menor que la LPEI mueve a la persona de pobreza extrema a moderada; pasar de 1 a 0 carencias la mueve de pobreza moderada a vulnerable por ingresos.
5. **Resultados.** Con la matriz nueva se recalculan las categorías CONEVAL y las carencias de cada municipio, y luego se agregan por entidad y a nivel nacional.

**Limitaciones.**
- La línea base es 2020, la última medición municipal.
- Es un modelo estático, sin efectos de equilibrio general.
- Supone ocupación inmediata de la vivienda y que los beneficiarios no cambian de municipio.
- La agregación municipal da 44.5 % de pobreza, contra 43.9 % de la ENIGH. La diferencia viene de la calibración de CONEVAL con el Censo.

## Datos y fuentes

| Fuente | Uso | Archivo generado |
|---|---|---|
| [Infonavit · PVB](https://portalmx.infonavit.org.mx/) (pestaña «Viviendas faltantes por contratar para llegar a la meta») | Metas por municipio | `data/raw/pvb_municipios.csv` |
| [CONEVAL · Pobreza municipal 2020](https://www.coneval.org.mx/Medicion/Paginas/Pobreza-municipio-2010-2020.aspx) | Márgenes municipales | `public/data/municipios.json` |
| [CONEVAL · MMP 2020 (ENIGH 2020)](https://www.coneval.org.mx/Medicion/MP/Paginas/Programas_BD_2016-2020.aspx) | Matrices, transiciones, logit | `public/data/enigh_params.json` |
| [INEGI · Censo 2020 (ITER)](https://www.inegi.org.mx/programas/ccpv/2020/) | Población, hogares, % indígena y discapacidad | `municipios.json` |
| [INEGI · Marco Geoestadístico 2020](https://www.inegi.org.mx/app/biblioteca/ficha.html?upc=889463807469) | Cartografía simplificada | `public/data/mx_*.topojson` |

**Cómo se trataron las metas PVB:**
- Infonavit publica 309 unidades en 31 entidades; la Ciudad de México no aparece en el portal y queda con meta 0.
- Las **agrupaciones metropolitanas** (claves 8xx/9xx, p. ej. «Guadalajara, Zapopan, …») se reparten entre sus municipios **según la población de 2020**, con redondeo de mayor residuo. Esos municipios quedan marcados como `meta_imputada`.
- Los municipios creados después de 2020 se asignan a su municipio de origen con [`scripts/data/equivalencias_municipios_nuevos.csv`](scripts/data/equivalencias_municipios_nuevos.csv). Por ejemplo, Villa de Pozos (2024) se asigna a San Luis Potosí.
- La suma municipal cuadra exactamente con el total nacional publicado (709,306).

`public/data/metadata.json` registra la fecha de corte, el estado de cada fuente y el indicador
`is_synthetic_demo`. Si alguna fuente faltara, el pipeline genera datos demostrativos en su lugar y la app
muestra un aviso visible.

## Actualizar las metas PVB (scraper y plan B)

El portal de Infonavit está detrás de una protección anti-bots que bloquea las descargas automáticas
desde un servidor. El proyecto **no** intenta evadirla. Hay tres vías, en este orden:

1. **Scraper** ([`scripts/scrape_pvb.py`](scripts/scrape_pvb.py), Playwright). Lee la API pública del widget desde una página real del navegador. Si el portal lo bloquea, termina e imprime las instrucciones del plan B.
2. **Plan B, consola del navegador (recomendado).** Abre el portal en tu navegador, pega [`scripts/infonavit_consola.js`](scripts/infonavit_consola.js) en la consola de DevTools y se descargará `pvb_unidades_AAAAMM.csv` con todas las entidades.
3. **Plan B, Excel por entidad.** En la pestaña de metas, elige cada entidad y presiona «Descargar información». Se descarga un `meta_viviendas_MMAAAA.xlsx` por entidad.

Luego importa y regenera los datos:

```powershell
.\.venv\Scripts\python scripts\import_pvb_manual.py C:\ruta\pvb_unidades_202612.csv --reemplazar
.\.venv\Scripts\python scripts\build_dataset.py
```

- `import_pvb_manual.py` acepta archivos o carpetas.
- Sin `--reemplazar`, **acumula por entidad**: puedes importar los Excel uno por uno.
- La fecha de corte se toma del nombre del archivo; puedes fijarla con `--fecha-corte AAAA-MM-DD`.

## Cargar los datos desde cero

Las fuentes oficiales pesan varios GB y no se versionan (`data/raw/` está en `.gitignore`). En
[`scripts/README_DATA.md`](scripts/README_DATA.md) están los enlaces exactos y la carpeta de cada archivo. Luego:

```powershell
python -m venv .venv
.\.venv\Scripts\pip install -r scripts\requirements.txt
.\.venv\Scripts\python scripts\build_topojson.py   # cartografía INEGI → TopoJSON ≤ 2.5 MB
.\.venv\Scripts\python scripts\build_dataset.py    # CONEVAL + ENIGH + Censo + PVB → public/data/*.json
```

## Correr localmente

Requiere Node.js ≥ 20.19.

```powershell
npm ci
npm run dev        # http://localhost:5173/simulador-pvb-pobreza/
npm run test       # 35 pruebas de Vitest del motor
npm run build      # compila tipos y genera dist/
npm run preview    # sirve dist/ igual que GitHub Pages
```

Las pruebas cubren:
- conservación de la población y ningún porcentaje fuera de [0, 100];
- viviendas = 0 ⇒ Δ = 0;
- monotonía: más presupuesto o mejor focalización reducen más la pobreza;
- efecto de los servicios básicos y de la elasticidad de ingreso;
- cada regla de transición CONEVAL;
- recálculo en menos de 50 ms.

## Publicación en GitHub Pages

El workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) corre `npm ci`, las pruebas y el build,
y publica `dist/` con las acciones oficiales (`configure-pages`, `upload-pages-artifact`, `deploy-pages`).

Activación (una sola vez):

1. En GitHub, abre el repositorio → **Settings → Pages**.
2. En **Build and deployment → Source**, elige **GitHub Actions**.
3. Haz push a `main`, o ejecuta el workflow a mano desde la pestaña **Actions**.

`vite.config.ts` usa `base: '/simulador-pvb-pobreza/'` y todos los datos se piden con
`${import.meta.env.BASE_URL}data/...`, así que las rutas funcionan en el subdirectorio de Pages.

## Estructura

```
src/
  engine/        motor puro en TypeScript (asignación, focalización, transiciones, agregados) + pruebas
  components/    barra superior, KPIs, panel de parámetros, mapa Leaflet, panel municipal, gráficas ECharts
  hooks/ lib/    carga de datos, formato es-MX, paleta, CSV
public/data/     JSON y TopoJSON servidos tal cual
scripts/         pipeline de datos en Python (scraper, plan B, IPF, estimación ENIGH, cartografía)
```

**Stack:** React 19 · TypeScript · Vite · Tailwind CSS 4 · Leaflet (canvas) + topojson-client · Apache ECharts ·
lucide-react · Vitest · pandas/statsmodels/mapshaper para el pipeline. Todo es libre y gratuito; el mapa base
de OpenStreetMap es opcional y viene apagado.

---

Proyecto académico (ITAM). Las cifras son estimaciones de un modelo, no proyecciones oficiales del Gobierno de México,
Infonavit ni CONEVAL.
