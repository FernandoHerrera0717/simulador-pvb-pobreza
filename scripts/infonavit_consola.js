/*
 * Plan B (alternativa sin Excel): exporta las metas PVB de TODAS las entidades en un solo CSV.
 *
 * Cómo usarlo, en TU navegador de siempre:
 *   1. Abre la página de Infonavit Constructora, pestaña
 *      «Viviendas faltantes por contratar para llegar a la meta».
 *   2. Abre las herramientas de desarrollador (F12) → Consola.
 *   3. Pega este archivo completo y presiona Enter. Tarda 1–2 minutos (≈340 consultas con pausa).
 *   4. Se descarga pvb_unidades_YYYYMM.csv. Luego ejecuta:
 *        .venv/Scripts/python scripts/import_pvb_manual.py ruta/a/pvb_unidades_YYYYMM.csv
 *
 * Hace las mismas consultas que el botón «Descargar Información» de la propia página,
 * pero para las 32 entidades de una vez.
 */
(async () => {
  const base = '/wps/PA_MapaConstructoraMX/rest-services/constructora-mx/';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const post = async (r) => (await fetch(base + r, { method: 'POST' })).json();
  const get = async (r) => (await fetch(base + r)).json();

  const per = String(window.periodoActual);
  const disp = (await post('estadosMunicipiosDisponibles/' + per)).data || {};
  const filas = [['cve_ent', 'unidad', 'nombre', 'meta']];
  for (let e = 1; e <= 32; e++) {
    const E = String(e).padStart(2, '0') + '000';
    const claves = disp[E] || [];
    if (!claves.length) continue;
    const nombres = {};
    for (const m of (await get('catalogos/municipios/' + E)).data || []) nombres[m.value] = m.label;
    for (const g of (await post('municipiosInCo/' + E)).data || []) nombres[g.idMunicipio] = g.nombre;
    for (const c of claves) {
      const meta = Number((await post('getMetaMaximaViviendas/' + c + '/' + per)).data) || 0;
      filas.push([E.slice(0, 2), c, nombres[c] || '', meta]);
      await sleep(150);
    }
    console.log(`Entidad ${E.slice(0, 2)} lista (${claves.length} unidades)`);
  }
  const csv = filas.map((f) => f.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
  a.download = `pvb_unidades_${per.slice(2)}${per.slice(0, 2)}.csv`;
  a.click();
  console.log(`Listo: ${filas.length - 1} unidades exportadas (periodo ${per}).`);
})();
