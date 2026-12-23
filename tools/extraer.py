"""Lee los Excel de la carpeta y genera, en privado/ (fuera de GitHub):
   proyectos.json  -> datos de seguimiento, SIN DNI, domicilios ni celulares
   contactos.json  -> celulares, DNI y domicilios: va en la carpeta compartida de OneDrive
Uso:  python tools/extraer.py      (requiere: pip install openpyxl)
"""
import datetime as dt, difflib, glob, json, re, sys, unicodedata
from pathlib import Path
import openpyxl

sys.stdout.reconfigure(encoding="utf-8")
RAIZ = Path(__file__).resolve().parent.parent
SAL = RAIZ / "privado"
# Los contactos llevan la fecha del Excel más reciente: así una versión nueva reemplaza a la anterior.
MARCA = dt.datetime.fromtimestamp(max(f.stat().st_mtime for f in RAIZ.glob("*.xlsx") if "~$" not in f.name), dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
MES = "ene feb mar abr may jun jul ago sep oct nov dic".split()

def s(x):
    if x is None: return ""
    if isinstance(x, dt.datetime): return x.strftime("%Y-%m-%d")
    t = " ".join(str(x).split())
    return "" if t in ("-", "0") else t

def fecha(x): return x.strftime("%Y-%m-%d") if isinstance(x, dt.datetime) else ""

def llave(x):
    t = unicodedata.normalize("NFD", s(x).upper())
    return re.sub(r"[^A-Z0-9]", "", "".join(c for c in t if not unicodedata.combining(c)))

def monto(x):
    if x is None or isinstance(x, (int, float)): return x
    t = re.sub(r"[^\d.,]", "", str(x))
    if not t: return None
    m = re.fullmatch(r"(.*)[.,](\d{2})", t)
    ent, dec = (m[1], m[2]) if m else (t, "00")
    return float((re.sub(r"\D", "", ent) or "0") + "." + dec)

def escuela(x):
    k = llave(x)
    for clave, nombre in [("ENERG", "Ingeniería en Energías Renovables"), ("TEXTIL", "Ingeniería Textil y de Confecciones"),
        ("AMBIENTAL", "Ingeniería Ambiental y Forestal"), ("ALIMENTARIA", "Ingeniería en Industrias Alimentarias"),
        ("GESTIONPUBLICA", "Gestión Pública y Desarrollo Social"), ("ADMINISTRACION", "Administración y Emprendimiento Empresarial")]:
        if clave in k: return nombre
    return s(x)

def gestor(x):
    t = s(x)
    return re.sub(r"^Cpc\.", "CPC.", t.title()) if t.isupper() else t

def libro(patron):
    r = [f for f in glob.glob(str(RAIZ / patron)) if "~$" not in f]
    if len(r) != 1: sys.exit(f"Se esperaba un solo archivo para {patron}: {r}")
    return openpyxl.load_workbook(r[0], data_only=True)

def filas(ws, col=0):
    return [r for r in ws.iter_rows(values_only=True) if isinstance(r[col], (int, float)) or s(r[col]).isdigit()]

def casar(titulo, tabla):
    """Empareja por título: igual, o muy parecido (hay erratas entre hojas)."""
    k = llave(titulo)
    if k in tabla: return tabla[k]
    q = difflib.get_close_matches(k, tabla, n=1, cutoff=0.8)
    return tabla[q[0]] if q else None

TIPOS = {"DO": "Docente", "SE": "Semillero", "TE": "Tesis", "IE": "Innovación estratégica", "IF": "Investigación formativa"}
CONCURSO = {("DO", 2018): "V Concurso Docente 2018", ("SE", 2019): "VI Concurso Semilleros 2019", ("TE", 2019): "II Concurso de Tesis 2019",
    ("TE", 2021): "IV Concurso de Tesis 2021", ("TE", 2022): "Proyectos de Tesis 2022", ("TE", 2023): "VI Concurso de Tesis 2023"}
PLURAL = {"DO": "Docentes", "SE": "Semilleros", "TE": "Tesis", "IE": "Innovación estratégica", "IF": "Investigación formativa"}
BASE = dict(codigo="", anio=0, concurso="", tipo="", titulo="", escuela="", linea="", tesistas="", asesor="", responsable="",
    estado="", detalleEstado="", adenda="", ampliacion="", gestor="", resGanadores="", contrato="", resCierre="", fechaCierre="", informeCierre="",
    presAprobado=None, presEjecutado=None, inicio="", fin="", pilar="", repositorio="", sgi="", observaciones="", antecedentes=[], fuente="")

proyectos, contactos, avisos = [], {}, []

def agregar(id, **k):
    p = {"id": id, **{a: (list(b) if isinstance(b, list) else b) for a, b in BASE.items()}, **k}
    p["antecedentes"] = [[a, b] for a, b in p["antecedentes"] if b]
    proyectos.append(p)
    return p

def dni(x):
    t = re.sub(r"\D", "", s(x).upper().replace("O", "0"))
    return t.zfill(8) if 7 <= len(t) <= 8 else ""

def contacto(id, *personas):
    """Cada persona: (clave fija, rol, nombre, celular, dni, domicilio)."""
    l = {}
    for clave, rol, nombre, tel, doc, dir in personas:
        n = re.findall(r"9\d{8}", re.sub(r"[\s-]", "", s(tel)))
        c = {"rol": rol, "nombre": s(nombre), "tel": n[0] if n else "", "dni": dni(doc), "dir": s(dir)}
        if s(nombre) and (c["tel"] or c["dni"] or c["dir"]): l[clave] = {**c, "t": MARCA, "eliminado": False}
    if l: contactos[id] = l

def dos(tesistas):
    p = [t.strip() for t in s(tesistas).split("/")] + [""]
    return p[0], p[1]

M = libro("PROYECTOS*INVESTIGACION*.xlsx")

# ---- detalle por hoja, para completar la hoja resumen -------------------------------------------------
det19 = {llave(r[5]): r for r in filas(M["PROY II TESIS 2019"], 1)}
sem19 = {llave(r[2]): r for r in filas(M["PROY SEMILLERO 2019"], 1)}
doc18 = {llave(r[2]): r for r in filas(M["PROY DOCENT 2018"], 1)}
det21 = {llave(r[1]): r for r in M["PROYECTO 2021"].iter_rows(min_row=7, values_only=True) if s(r[7]) and s(r[7]) != "CÓDIGO"}
det22 = {llave(re.sub(r"^TITULO DEL PROYECTO:", "", s(r[1]))): r for r in filas(M["TESIS 2022"])}
VI = {llave(r[4]): r for r in filas(libro("*VI 2023*.xlsx")["Concursos VI"])}

# ---- hoja resumen 2013-2024 ---------------------------------------------------------------------------
ws = M.worksheets[0]
orig = {}
for g in ws.merged_cells.ranges:
    for f in range(g.min_row, g.max_row + 1):
        for c in range(g.min_col, g.max_col + 1): orig[f, c] = (g.min_row, g.min_col)
val = lambda f, c: ws.cell(*orig.get((f, c + 1), (f, c + 1))).value
EST = {"CERRADO": "Cerrado", "CANCELADO": "Cancelado", "EN EVALUACION": "En trámite de cierre",
       "PARA APROBACION EN SECION DE CONSEJO": "En trámite de cierre", "": "Pendiente de cierre"}
DET = {"EN EVALUACION": "En evaluación", "PARA APROBACION EN SECION DE CONSEJO": "Para aprobación en sesión de Consejo"}
usados = set()
for f in range(8, 106):
    cod, tit = s(val(f, 2)).replace(" ", ""), s(val(f, 6))
    m = re.fullmatch(r"(\d\d)(DO|SE|TE|IE|IF)O?(\d\d)", cod)
    if not m or not tit: continue
    anio, t = 2000 + int(m[1]), m[2]
    e = s(val(f, 24)).upper()
    if e not in EST: sys.exit(f"Estado desconocido en fila {f}: {e}")
    sin_res = e == "CERRADO" and not re.search(r"\d", s(val(f, 33)))
    inf = val(f, 31)
    p = agregar(f"P{int(val(f, 0)):03d}", codigo=f"{m[1]}{t}{m[3]}", anio=anio, tipo=TIPOS[t], titulo=tit.strip("“”\" "),
        concurso=CONCURSO.get((t, anio), f"{PLURAL[t]} {anio}"), estado="Falta resolución" if sin_res else EST[e], detalleEstado="Figura cerrado; falta el número de resolución" if sin_res else DET.get(e, ""),
        gestor=gestor(val(f, 32)), resGanadores=s(val(f, 27)), resCierre=s(val(f, 33)), responsable=s(val(f, 28)),
        informeCierre=f"{MES[inf.month-1]}-{inf:%y}" if isinstance(inf, dt.datetime) else s(inf),
        presAprobado=monto(val(f, 29)), presEjecutado=monto(val(f, 30)), inicio=fecha(val(f, 4)), fin=fecha(val(f, 5)),
        observaciones=s(val(f, 26)), fuente=f"Resumen, fila {f}")
    r = None
    if (t, anio) == ("TE", 2019) and (r := casar(tit, det19)):
        p.update(tesistas=s(r[2]), asesor=s(r[3]), presAprobado=p["presAprobado"] or monto(r[8]), resGanadores=p["resGanadores"] or s(r[9]))
    elif (t, anio) == ("SE", 2019) and (r := casar(tit, sem19)):
        p.update(tesistas=s(r[5]), escuela=escuela(r[3]), resGanadores=p["resGanadores"] or s(r[8]))
    elif (t, anio) == ("DO", 2018) and (r := casar(tit, doc18)):
        p.update(responsable=p["responsable"] or s(r[4]), escuela=escuela(r[3]), resGanadores=p["resGanadores"] or s(r[8]))
    elif anio == 2021 and (r := casar(tit, det21)):
        p.update(responsable=s(r[3]), escuela=escuela(r[2]), detalleEstado=s(r[9]), inicio="2021", fin="2023",
                 antecedentes=[("Cierre", s(r[11]) if len(s(r[11])) > 15 else "")])
    elif anio == 2022 and (r := casar(tit, det22)):
        p.update(responsable=s(r[3]), escuela=escuela(r[2]), detalleEstado=s(r[9]), inicio="2022", fin="2023")
    elif anio == 2023 and (r := casar(tit, VI)):
        a, b = dos(r[1])
        p.update(tesistas=s(r[1]), asesor=s(r[2]), escuela=escuela(r[3]), linea=s(r[5]), resGanadores=s(r[7]), presAprobado=monto(r[10]),
            fin=fecha(r[23]), pilar=s(r[39]), repositorio=s(r[45]), sgi=s(r[46]), observaciones=s(r[42]),
            detalleEstado="Figura con renuncia: verificar" if r[20] == 1 else "Contrato vencido",
            adenda="Con adenda" if "ADENDA" in s(r[44]).upper() else "", ampliacion="Aprobada" if s(r[32]).upper().startswith("SI") else "",
            antecedentes=[("Desembolso", s(r[22])), ("Informes DITT", s(r[30])), ("Informes DITT 2025", s(r[40])), ("Informe EGI", s(r[41])), ("Adenda", s(r[44]))])
        contacto(p["id"], ("t1", "Tesista", a, r[17], r[11], r[14]), ("t2", "Tesista", b, r[18], r[12], r[15]), ("as", "Asesor(a)", r[2], r[19], r[13], r[16]))
    if anio in (2018, 2021, 2022, 2023) or (t, anio) in (("TE", 2019), ("SE", 2019)):
        if r is None: avisos.append(f"{p['codigo']}: sin detalle en la hoja de su concurso")
        else: usados.add(id(r))
    if p["resCierre"]: p["resCierre"] = re.sub(r"\bRESOLUCION\b", "RESOLUCIÓN", p["resCierre"]).replace("COMISION", "COMISIÓN")
for n, tab in (("2019", det19), ("2021", det21), ("2022", det22), ("VI 2023", VI)):
    for r in tab.values():
        if id(r) not in usados: avisos.append(f"Hoja {n}: fila {s(r[0]) or s(r[1])} no aparece en el resumen")

# ---- VII concurso 2024 --------------------------------------------------------------------------------
W = libro("*VII Concurso*.xlsx")
seg = {llave(r[5]): r for r in filas(W["25 Proyectos "], 1)}
vistos = 0
for r in filas(W["DATOS"]):
    n = int(r[0])
    if r[8] != 1:
        avisos.append(f"VII concurso N° {n}: figura como NO ganador, se omite"); continue
    q = casar(r[4], seg); vistos += q is not None
    ant = [("Contrato vigente", s(r[13])), ("Adenda", s(r[14])), ("Informes DITT", s(r[41])), ("Opinión EGI", s(r[42])), ("Resolución de Consejo", s(r[45])),
           ("Expediente de adenda", s(r[46])), ("Modificación de adenda 1", s(r[47])), ("Modificación de adenda 2", s(r[48])), ("Carta múltiple 2026", s(r[50]))]
    if q: ant += [("Solicitud de modificación", s(q[51])), ("Asesoría Jurídica", s(q[52])), ("Resolución de ampliación", s(q[53])),
                  ("Solicitud 2026", s(q[54])), ("Situación", s(q[55])), ("Notas", " ".join(x for x in (s(q[58]), s(q[59])) if x))]
    if r[25] == 1: est, dets = "Cancelado", "Renuncia"
    elif q and "RENUNCIA" in s(q[54]).upper(): est, dets = "Cancelado", "Renuncia (solicitud 2026)"
    elif q and ("AMPLIACION" in s(q[54]).upper() or "AMPLIACION" in s(q[59]).upper()): est, dets = "Para ampliación", s(q[59]) or "Presentó nueva solicitud"
    elif q and q[53]: est, dets = "Vigente", "Modificación aprobada con RCU N° 048-2026"
    else: est, dets = "Vigente", "Ampliación de 6 meses aprobada" if n != 14 else "En ejecución; acta de cierre prevista para abril"
    # Adenda: solo la de modificación (2025-2026); la de adecuación de 2024 la tienen casi todos.
    ade = "Con adenda" if s(r[47]) or "ADENDA DE MODIFICACION" in s(r[43]).upper() else ""
    amp = ("" if est == "Cancelado" else "Aprobada" if est == "Vigente" else "Solicitada" if s(q[54]) else "Necesita")
    a, b = dos(r[1])
    p = agregar(f"VII24-{n:02d}", codigo=f"VII-{n:02d}", anio=2024, tipo="Tesis", concurso="VII Concurso de Tesis 2024", titulo=s(r[4]), escuela=escuela(r[3]),
        linea=s(r[5]), tesistas=s(r[1]), asesor=s(r[2]), estado=est, detalleEstado=dets, adenda=ade, ampliacion=amp, resGanadores=s(r[10]), contrato=s(r[13]), presAprobado=monto(r[15]),
        fin=fecha(r[28]), pilar=s(r[39]), repositorio=s(q[56]) if q else "", sgi=s(q[57]) if q else "", observaciones=s(r[43]), antecedentes=ant[1:], fuente=f"VII Concurso, N° {n}")
    contacto(p["id"], ("t1", "Tesista", a, r[22], r[16], r[19]), ("t2", "Tesista", b, r[23], r[17], r[20]), ("as", "Asesor(a)", r[2], r[24], r[18], r[21]))
if vistos != len(seg): avisos.append(f"VII concurso: {vistos} de {len(seg)} proyectos de la hoja '25 Proyectos' emparejados")

# ---- VIII concurso 2024 -------------------------------------------------------------------------------
domicilio = {}  # los domicilios del VIII están en el archivo principal: se cruzan por DNI
for r in M["VIII TESIS 2024"].iter_rows(values_only=True):
    for d, c in ((r[9], r[10]), (r[11], r[13])):
        if dni(d): domicilio[dni(d)] = s(c)
sit8 = {int(r[0]): s(r[16]).upper() for r in filas(M["VIII TESIS 2024"])}
for r in filas(libro("*VIII Concurso*.xlsx")["2026"]):
    n = int(r[0]); ade = "Necesita" if "NO TIENE ADENDA" in sit8.get(n, "") else "En trámite" if "ADENDA" in sit8.get(n, "") else ""
    nota = s(r[37]).upper()
    est, dets = (("Cancelado", "Renuncia") if nota == "RENUNCIO" else ("Para ampliación", "Solicitud en proceso") if nota == "EN PROCESO"
                 else ("Pendiente de cierre", "Contrato vencido"))
    a, b = dos(r[1])
    p = agregar(f"VIII24-{n:02d}", codigo=f"VIII-{n:02d}", anio=2024, tipo="Tesis", concurso="VIII Concurso de Tesis 2024", titulo=s(r[4]), escuela=escuela(r[3]),
        linea=s(r[5]), tesistas=s(r[1]), asesor=s(r[2]), estado=est, detalleEstado=dets, adenda=ade, ampliacion="Solicitada" if est == "Para ampliación" else "", resGanadores=s(r[7]), contrato=s(r[11]), presAprobado=monto(r[10]), fin=fecha(r[20]),
        pilar=s(r[28]) or s(r[29]), repositorio=s(r[38]), sgi=s(r[39]), observaciones=s(r[32]),
        antecedentes=[("Informe DITT", s(r[30])), ("Seguimiento PILAR", s(r[36])), ("Notas", s(r[41]))], fuente=f"VIII Concurso, N° {n}")
    contacto(p["id"], ("t1", "Tesista", a, r[16], r[13], domicilio.get(dni(r[13]))), ("t2", "Tesista", b, r[17], r[14], domicilio.get(dni(r[14]))),
        ("as", "Asesor(a)", r[2], r[18], r[15], domicilio.get(dni(r[15]))))

# ---- Docente 2024, IX tesis y VII semilleros 2026 -----------------------------------------------------
for r in filas(M["DOCENTE 2024"]):
    n = int(r[0])
    agregar(f"DOC24-{n:02d}", codigo=f"DOC24-{n:02d}", anio=2024, tipo="Docente", concurso="Docentes 2024", titulo=s(r[1]), linea=s(r[2]), responsable=s(r[3]),
        estado="Pendiente de cierre", detalleEstado="Plazo vencido", presAprobado=monto(r[16]), presEjecutado=monto(r[17]), inicio=fecha(r[12]), fin=fecha(r[13]),
        antecedentes=[("Personal de apoyo", s(r[5]))], fuente=f"DOCENTE 2024, N° {n}")
for r in filas(M["IX TESIS 2026"]):
    n = int(r[0])
    agregar(f"IX26-{n:02d}", codigo=f"IX-{n:02d}", anio=2026, tipo="Tesis", concurso="IX Concurso de Tesis 2026", titulo=s(r[4]), escuela=escuela(r[3]), linea=s(r[5]),
        tesistas=s(r[1]), asesor=s(r[2]), estado="Vigente", detalleEstado="En ejecución", resGanadores=s(r[6]), contrato=s(r[9]), presAprobado=monto(r[10]), fuente=f"IX TESIS 2026, N° {n}")
for r in filas(M["VII SEMILLERO 2026"]):
    n = int(r[0])
    agregar(f"SEM26-{n:02d}", codigo=f"SEM26-{n:02d}", anio=2026, tipo="Semillero", concurso="VII Concurso Semilleros 2026", titulo=s(r[4]), escuela=escuela(r[3]), linea=s(r[5]),
        tesistas=s(r[2]), asesor=s(r[1]), estado="Vigente", detalleEstado="En ejecución", resGanadores=s(r[6]), contrato=s(r[9]), presAprobado=monto(r[10]), fuente=f"VII SEMILLERO 2026, N° {n}")

# ---- control: nada de DNI ni celulares en los datos publicables ---------------------------------------
ids = [p["id"] for p in proyectos]
assert len(ids) == len(set(ids)), "identificadores repetidos"
sospechosos = set(re.findall(r"(?<![\d-])(?:9\d{8}|\d{8})(?![\d-])", json.dumps(proyectos, ensure_ascii=False)))
if sospechosos: sys.exit(f"Posibles DNI o celulares en los datos: {len(sospechosos)}. Revisar antes de publicar.")

SAL.mkdir(exist_ok=True)
(SAL / "proyectos.json").write_text(json.dumps(proyectos, ensure_ascii=False, indent=1), encoding="utf-8")
(SAL / "contactos.json").write_text(json.dumps({"app": "seguimiento-vri", "clase": "contactos", "contactos": contactos}, ensure_ascii=False, indent=1), encoding="utf-8")
from collections import Counter
print(len(proyectos), "proyectos;", dict(Counter(p["estado"] for p in proyectos)))
for c in dict.fromkeys(p["concurso"] for p in proyectos): print("  ", c, dict(Counter(p["estado"] for p in proyectos if p["concurso"] == c)))
cs = [c for l in contactos.values() for c in l.values()]
print("contactos:", len(contactos), "proyectos;", len(cs), "personas;", {k: sum(bool(c[k]) for c in cs) for k in ("tel", "dni", "dir")}); print("\n".join("AVISO " + a for a in avisos))
