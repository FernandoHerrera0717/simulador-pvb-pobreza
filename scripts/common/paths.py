"""Rutas del proyecto, independientes del directorio desde el que se ejecute un script."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts"
SCRIPTS_DATA = SCRIPTS / "data"          # archivos pequeños versionados (catálogo, equivalencias)
RAW = ROOT / "data" / "raw"              # descargas oficiales (no versionadas)
PUBLIC_DATA = ROOT / "public" / "data"   # salidas estáticas que consume la app

CATALOGO_CSV = SCRIPTS_DATA / "catalogo_municipios_2020.csv"
EQUIVALENCIAS_CSV = SCRIPTS_DATA / "equivalencias_municipios_nuevos.csv"
PVB_RAW_CSV = RAW / "pvb_unidades_raw.csv"
PVB_CSV = RAW / "pvb_municipios.csv"

PVB_URL = (
    "https://portalmx.infonavit.org.mx/wps/portal/constructora/infonavit/constructora_home/"
    "!ut/p/z1/jZBBC4JAEIV_jVdnVFiXblaE1UWM0OYSGrYu6K6sW_79pDp0qKV3m8f35sEDghJIVXcpKiu1qrr5PhE7s-0aA77CMMVwgyxb7_kyzVNMYyieAP5QgkD_5B0Aud8XQM6KQ-QEgjxmb8BRsgMSna5feySqjrgAMs21MY3xb2a2W2uHceGhh9M0-bVUwr_o3sNvgVaPFspPDob-WKLM-oKPyQOp1p9R/"
    "dz/d5/L2dBISEvZ0FBIS9nQSEh/#parentHorizontalTab1"
)
