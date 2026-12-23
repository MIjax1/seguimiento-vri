(function () {
  'use strict';

  const ESTADOS = Object.freeze(['Vigente', 'Para ampliación', 'Pendiente de cierre',
    'En trámite de cierre', 'Falta resolución', 'Cerrado', 'Cancelado']);
  const ADENDA = Object.freeze(['No necesita', 'Necesita', 'En trámite', 'Con adenda']);
  const AMPLIACION = Object.freeze(['No necesita', 'Necesita', 'Solicitada', 'Aprobada']);
  const activo = p => p.estado !== 'Cerrado' && p.estado !== 'Cancelado';
  const propio = (obj, k) => Object.hasOwn(obj, k) ? obj[k] : undefined;
  const transformar = (obj, fn) => Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [k, fn(v, k)]));
  const comparar = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  function crearEstado() {
    return {version: 1, cambios: {}, nuevos: {}, seguimientos: {}};
  }

  function cambiar(e, id, campos, por, t) {
    const cambios = {...propio(e.cambios, id), ...transformar(campos, v => ({v, t, por}))};
    return {...e, cambios: {...e.cambios, [id]: cambios}};
  }

  function agregarProyecto(e, p, t) {
    return {...e, nuevos: {...e.nuevos, [p.id]: {p, t}}};
  }

  function guardarSeguimiento(e, seg) {
    return {...e, seguimientos: {...e.seguimientos, [seg.id]: seg}};
  }

  function eliminarSeguimiento(e, id, t) {
    const seg = propio(e.seguimientos, id);
    return seg ? guardarSeguimiento(e, {...seg, eliminado: true, t}) : e;
  }

  function aplicar(base, e) {
    return base.concat(Object.values(e.nuevos).map(n => n.p)).map(p => ({
      ...p, ...transformar(propio(e.cambios, p.id) || {}, campo => campo.v)
    }));
  }

  function seguimientosDe(e, id) {
    return Object.values(e.seguimientos)
      .filter(s => !s.eliminado && s.proyectoId === id)
      .sort((a, b) => comparar(b.fecha, a.fecha) || comparar(b.t, a.t));
  }

  function anioResolucion(texto) {
    const m = texto?.match(/\b\d+\s*[-–—/]\s*(\d{4})\b/);
    return m ? Number(m[1]) : null;
  }

  function anioCierre(p) {
    return p.fechaCierre ? Number(p.fechaCierre.slice(0, 4)) : anioResolucion(p.resCierre);
  }

  function resumen(ps) {
    const porEstado = Object.fromEntries(ESTADOS.map(k => [k, 0]));
    for (const p of ps) if (Object.hasOwn(porEstado, p.estado)) porEstado[p.estado]++;
    return {total: ps.length, porEstado};
  }

  function porConcurso(ps) {
    const grupos = new Map();
    for (const p of ps) {
      const clave = JSON.stringify([p.anio, p.concurso]);
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push(p);
    }
    return Array.from(grupos.values(), grupo => {
      const {concurso, anio} = grupo[0];
      const {total, porEstado} = resumen(grupo);
      const n = total - porEstado.Cancelado;
      return {concurso, anio, total, porEstado, avance: n ? porEstado.Cerrado / n : null};
    }).sort((a, b) => b.anio - a.anio || a.concurso.localeCompare(b.concurso, 'es'));
  }

  function porGestor(ps, segs, anio) {
    const filas = new Map();
    function fila(gestor) {
      if (!filas.has(gestor)) filas.set(gestor, {
        gestor, cerrados: 0, enTramite: 0, asignados: 0, comunicaciones: 0, ids: []
      });
      return filas.get(gestor);
    }
    for (const p of ps) {
      if (!p.gestor?.trim()) continue;
      const f = fila(p.gestor);
      if (p.estado === 'Cerrado' && (anio == null || anioCierre(p) === anio)) {
        f.cerrados++;
        f.ids.push(p.id);
      }
      if (activo(p)) f.asignados++;
      if (p.estado === 'En trámite de cierre') f.enTramite++;
    }
    for (const s of Object.values(segs)) {
      if (!s.eliminado && s.gestor?.trim() && (anio == null || Number(s.fecha.slice(0, 4)) === anio))
        fila(s.gestor).comunicaciones++;
    }
    return [...filas.values()].sort((a, b) =>
      b.cerrados - a.cerrados || a.gestor.localeCompare(b.gestor, 'es'));
  }

  function cierresPorVerificar(ps) {
    const pendientes = [];
    for (const p of ps) {
      if (p.estado !== 'Cerrado') continue;
      const falta = [];
      if (!/\d/.test(p.resCierre || '')) falta.push('N° de resolución');
      if (anioCierre(p) == null) falta.push('año de cierre');
      if (!p.gestor?.trim()) falta.push('gestor');
      if (falta.length) pendientes.push({id: p.id, falta});
    }
    return pendientes;
  }

  const normalizar = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  function filtrar(ps, filtros = {}) {
    const palabras = normalizar(filtros.texto || '').split(/\s+/).filter(Boolean);
    const claves = ['concurso', 'estado', 'gestor', 'tipo', 'anio']
      .filter(k => filtros[k] != null && filtros[k] !== '');
    return ps.filter(p => {
      if (!claves.every(k => String(p[k]) === String(filtros[k]))) return false;
      const texto = normalizar([p.codigo, p.titulo, p.tesistas, p.asesor,
        p.responsable, p.resCierre, p.resGanadores].join(' '));
      return palabras.every(palabra => texto.includes(palabra));
    });
  }

  function agenda(ps, e, hoy) {
    const tareas = [];
    for (const proyecto of ps.filter(activo)) {
      const seg = seguimientosDe(e, proyecto.id)[0];
      if (seg?.proximaFecha) tareas.push({proyecto, seg, vencida: seg.proximaFecha < hoy});
    }
    return tareas.sort((a, b) => comparar(a.seg.proximaFecha, b.seg.proximaFecha));
  }

  // El desempate usa un orden total independiente del orden de las claves.
  function canonico(x) {
    if (Array.isArray(x)) return '[' + x.map(canonico).join(',') + ']';
    if (x && typeof x === 'object') return '{' + Object.keys(x).sort()
      .map(k => JSON.stringify(k) + ':' + canonico(x[k])).join(',') + '}';
    return JSON.stringify(x);
  }

  function reciente(a, b) {
    return (comparar(a.t, b.t) || comparar(canonico(a), canonico(b))) >= 0 ? a : b;
  }

  function unir(a, b, resolver = reciente) {
    return transformar({...a, ...b}, (v, k) => Object.hasOwn(a, k) && Object.hasOwn(b, k)
      ? resolver(a[k], b[k]) : v);
  }

  function fusionar(a, b) {
    return {version: 1, cambios: unir(a.cambios, b.cambios, unir),
      nuevos: unir(a.nuevos, b.nuevos), seguimientos: unir(a.seguimientos, b.seguimientos)};
  }

  // Contactos: {[proyectoId]: {[clave]: {rol,nombre,tel,dni,dir,t,eliminado}}}; gana la marca más reciente.
  const fusionarContactos = (a, b) => unir(a, b, unir);
  function limpiarContactos(x, limite) {
    const r = {}, corto = (v, n) => cadena(v) ? v.slice(0, n) : '';
    for (const [id, l] of Object.entries(objeto(x) ? x : {})) {
      if (!idValido(id) || !objeto(l)) continue;
      const v = Object.entries(l).filter(([k, c]) => idValido(k) && objeto(c) && cadena(c.t) && MARCA.test(c.t) && !(limite && c.t > limite)).map(([k, c]) => [k, {
        rol: corto(c.rol, 40), nombre: corto(c.nombre, 120), tel: /^9\d{8}$/.test(c.tel) ? String(c.tel) : '',
        dni: /^\d{8}$/.test(c.dni) ? String(c.dni) : '', dir: corto(c.dir, 200), t: c.t, eliminado: c.eliminado === true}]);
      if (v.length) r[id] = Object.fromEntries(v);
    }
    return r;
  }

  const cadena = v => typeof v === 'string';
  const idValido = v => cadena(v) && /^[A-Za-z0-9_-]{1,80}$/.test(v);
  const objeto = v => v !== null && typeof v === 'object' &&
    [Object.prototype, null].includes(Object.getPrototypeOf(v));
  const textos = (o, campos) => campos.split(' ').every(k => cadena(propio(o, k)));
  const mapa = (o, comprobar) => objeto(o) &&
    Object.entries(o).every(([id, v]) => idValido(id) && objeto(v) && comprobar(v, id));
  const camposTexto = 'codigo concurso tipo titulo escuela tesistas asesor responsable detalleEstado gestor resGanadores resCierre fechaCierre inicio fin observaciones';

  const FECHA = /^\d{4}-\d\d-\d\d$/, MARCA = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/;
  const EDITABLES = ['adenda', 'ampliacion', 'estado', 'detalleEstado', 'gestor', 'resCierre', 'fechaCierre', 'fin', 'observaciones', 'presEjecutado'];
  const pares = v => v === undefined || Array.isArray(v) && v.every(a => Array.isArray(a) && a.length === 2 && a.every(cadena));

  function valorValido(k, v) {
    if (k === 'id') return idValido(v);
    if (k === 'adenda') return v === '' || ADENDA.includes(v);
    if (k === 'ampliacion') return v === '' || AMPLIACION.includes(v);
    if (k === 'estado') return ESTADOS.includes(v);
    if (k === 'fechaCierre') return v === '' || cadena(v) && FECHA.test(v);
    if (k === 'anio') return Number.isInteger(v);
    if (k === 'presAprobado' || k === 'presEjecutado') return v === null || Number.isFinite(v);
    if (camposTexto.split(' ').includes(k)) return cadena(v);
    return v === null || cadena(v) || Number.isFinite(v) || typeof v === 'boolean';
  }

  function nuevoValido(n, id) {
    const p = propio(n, 'p');
    return textos(n, 't') && MARCA.test(n.t) && objeto(p) && pares(propio(p, 'antecedentes')) && propio(p, 'id') === id && textos(p, camposTexto) &&
      ['anio', 'estado', 'fechaCierre', 'presAprobado', 'presEjecutado'].every(k => valorValido(k, propio(p, k)));
  }

  function seguimientoValido(s, id) {
    return propio(s, 'id') === id && idValido(propio(s, 'proyectoId')) &&
      textos(s, 'fecha tipo resultado detalle gestor proximaAccion proximaFecha t') &&
      FECHA.test(s.fecha) && (s.proximaFecha === '' || FECHA.test(s.proximaFecha)) && MARCA.test(s.t) &&
      typeof propio(s, 'eliminado') === 'boolean' && Array.isArray(propio(s, 'adjuntos')) &&
      s.adjuntos.every(a => objeto(a) && idValido(propio(a, 'id')) &&
        textos(a, 'nombre tipo') && Number.isFinite(propio(a, 'tam')) && a.tam >= 0);
  }

  // `limite`: marca ISO máxima admitida; una fecha futura bloquearía las ediciones siguientes.
  function validarRespaldo(x, limite) {
    const error = mensaje => ({ok: false, error: mensaje});
    try {
      if (!objeto(x) || propio(x, 'version') !== 1) return error('Versión no válida');
      if (!mapa(propio(x, 'cambios'), campos => Object.entries(campos).every(
        ([k, c]) => EDITABLES.includes(k) && objeto(c) && textos(c, 't por') && MARCA.test(c.t) &&
          valorValido(k, propio(c, 'v'))))) return error('Cambios no válidos');
      if (!mapa(propio(x, 'nuevos'), nuevoValido)) return error('Proyectos no válidos');
      if (!mapa(propio(x, 'seguimientos'), seguimientoValido)) return error('Seguimientos no válidos');
      const marcas = [...Object.values(x.cambios).flatMap(c => Object.values(c)), ...Object.values(x.nuevos), ...Object.values(x.seguimientos)];
      if (limite && marcas.some(m => m.t > limite)) return error('Tiene registros con fecha futura. Revise la hora del equipo que lo generó');
      return {ok: true};
    } catch {
      return error('No se pudo leer el respaldo');
    }
  }

  function celda(v) {
    let s = String(v ?? '');
    if (cadena(v) && /^[=+@\t\r-]/.test(s)) s = "'" + s;
    return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function aCSV(filas, columnas) {
    const cabecera = columnas.map(c => celda(c.t)).join(';');
    return '\uFEFF' + [cabecera, ...filas.map(f =>
      columnas.map(c => celda(propio(f, c.k))).join(';'))].join('\r\n');
  }

  const Core = {ESTADOS, ADENDA, AMPLIACION, crearEstado, cambiar, agregarProyecto, guardarSeguimiento,
    eliminarSeguimiento, aplicar, seguimientosDe, anioResolucion, anioCierre, resumen,
    porConcurso, porGestor, cierresPorVerificar, filtrar, agenda, fusionar, fusionarContactos, limpiarContactos, validarRespaldo, aCSV};
  if (typeof module!=='undefined'&&module.exports) module.exports=Core; else window.Core=Core;
})();
