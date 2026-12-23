'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const igual = assert.deepStrictEqual;
const t = '2026-02-01T10:00:00.000Z', despues = '2026-02-02T10:00:00.000Z';
const p = Object.freeze({
  id: 'p', codigo: 'IN-34', anio: 2024, concurso: 'Brisa', tipo: 'Tesis',
  titulo: 'Energía del río', escuela: 'Física', tesistas: 'Inés', asesor: 'Raúl',
  responsable: 'Luz', estado: 'Vigente', detalleEstado: '', gestor: 'Sol',
  resGanadores: 'N° 034-2024', resCierre: '', fechaCierre: '', presAprobado: 100,
  presEjecutado: null, inicio: '', fin: '', observaciones: ''
});
const s = Object.freeze({
  id: 's', proyectoId: 'p', fecha: '2026-02-01', tipo: 'Llamada', resultado: 'Recibido',
  detalle: '', gestor: 'Ana', proximaAccion: 'Revisar', proximaFecha: '2026-02-04',
  adjuntos: [{id: 'a', nombre: 'nota', tipo: 'texto', tam: 4}], t, eliminado: false
});
const cerrado = {...p, id: 'c', estado: 'Cerrado', resCierre: 'Nº1072-2026-CU-LUNA'};
const vacio = C.crearEstado();
const conSegs = (...lista) => lista.reduce(C.guardarSeguimiento, vacio);

test('aplica cambios por campo sin alterar la base ni los estados previos', () => {
  const e = C.agregarProyecto(vacio, cerrado, t);
  let f = C.cambiar(e, 'c', {gestor: 'Ana', titulo: 'Mar'}, 'Sol', t);
  f = C.cambiar(f, 'c', {titulo: 'Sol'}, 'Ana', despues);
  igual(f.cambios.c.titulo, {v: 'Sol', por: 'Ana', t: despues});
  igual(C.aplicar([p], C.cambiar(f, 'otro', {tipo: ''}, '', t)),
    [p, {...cerrado, gestor: 'Ana', titulo: 'Sol'}]);
  igual(e.cambios, {});
  igual(vacio, {version: 1, nuevos: {}, seguimientos: {}, cambios: {}});
});

test('trata las claves especiales como datos propios', () => {
  const e = C.cambiar(vacio, '__proto__', {['__proto__']: {marca: true}}, '', t);
  const [q] = C.aplicar([{id: '__proto__'}], C.fusionar(e, vacio));
  igual(Object.getPrototypeOf(q), Object.prototype);
  igual(q.marca, undefined);
  igual(q.__proto__, {marca: true});
});

test('ordena por fecha y marca temporal y conserva la eliminación', () => {
  const b = {...s, id: 'b', t: despues};
  const a = {...s, id: 'a', fecha: '2026-02-02'};
  const e = conSegs(s, a, b, {...s, id: 'x', proyectoId: 'otro'});
  const f = C.eliminarSeguimiento(e, 'a', despues);
  igual(C.seguimientosDe(e, 'p'), [a, b, s]);
  igual(f.seguimientos.a, {...a, t: despues, eliminado: true});
  igual(C.seguimientosDe(C.fusionar(f, e), 'p'), [b, s]);
});

test('la agenda usa solo la última acción de cada proyecto activo', () => {
  const b = {...s, id: 'b', proyectoId: 'b', proximaFecha: '2026-02-03'};
  const q = {...p, id: 'b'};
  const e = conSegs(s, b, {...s, id: 'c', proyectoId: 'c'}, {...s, id: 'd', proyectoId: 'd'});
  igual(C.agenda([p, cerrado, q, {...p, id: 'd', estado: 'Cancelado'}], e, '2026-02-04'), [
    {proyecto: q, seg: b, vencida: true}, {proyecto: p, seg: s, vencida: false}
  ]);
  igual(C.agenda([p], C.guardarSeguimiento(e, {...s, id: 'z', t: despues, proximaFecha: ''}), s.fecha), []);
});

test('determina el año y detecta cierres incompletos', () => {
  igual(C.anioResolucion('N° 055-2022-CCO-LUNA'), 2022);
  igual(C.anioCierre(cerrado), 2026);
  igual(C.anioCierre({...cerrado, fechaCierre: '2025-10-01'}), 2025);
  for (const x of ['', null, 'RESOLUCIÓN DE CONSEJO']) igual(C.anioResolucion(x), null);
  igual(C.cierresPorVerificar([p, cerrado, {...cerrado, id: 'b', gestor: '', resCierre: 'Pendiente'},
    {...cerrado, id: 'd', resCierre: '', fechaCierre: '2025-10-01'}]), [
    {id: 'b', falta: ['N° de resolución', 'año de cierre', 'gestor']},
    {id: 'd', falta: ['N° de resolución']}
  ]);
});

test('agrupa por año y concurso y excluye cancelaciones del denominador', () => {
  const q = {...p, estado: 'Cancelado'};
  const filas = C.porConcurso([p, cerrado, q, {...q, anio: 2025}, {...cerrado, concurso: 'Alba'}]);
  igual(filas.map(f => [f.anio, f.concurso, f.total, f.avance]),
    [[2025, 'Brisa', 1, null], [2024, 'Alba', 1, 1], [2024, 'Brisa', 3, 0.5]]);
  igual(Object.keys(C.resumen([]).porEstado), C.ESTADOS);
  igual(filas[2].porEstado, {...C.resumen([]).porEstado, Cerrado: 1, Vigente: 1, Cancelado: 1});
});

test('atribuye comunicaciones y cierres al gestor y año correspondientes', () => {
  const ps = [p, cerrado, {...p, estado: 'En trámite de cierre'}, {...p, gestor: ''},
    {...cerrado, id: 'd', fechaCierre: '2025-01-01'}];
  const segs = [s, {...s, eliminado: true}, {...s, fecha: '2025-01-01'}];
  igual(C.porGestor(ps, segs, 2026), [
    {gestor: 'Sol', cerrados: 1, enTramite: 1, asignados: 2, comunicaciones: 0, ids: ['c']},
    {gestor: 'Ana', cerrados: 0, enTramite: 0, asignados: 0, comunicaciones: 1, ids: []}
  ]);
  igual(C.porGestor(ps, segs, null).map(f => [f.cerrados, f.comunicaciones]), [[2, 0], [0, 2]]);
});

test('combina palabras sin tildes y filtros exactos', () => {
  igual(C.filtrar([p, cerrado], {texto: 'RIO inés RAUL 034 luz IN-34 1072', anio: '2024',
    tipo: 'Tesis', gestor: 'Sol', concurso: 'Brisa', estado: ''}), [cerrado]);
  igual(C.filtrar([p], {texto: 'energía bosque'}), []);
  igual(C.filtrar([p], {estado: 'Cerrado'}), []);
  igual(C.filtrar([p]), [p]);
});

function respaldo(gestor, fecha = t) {
  const e = C.cambiar(vacio, 'p', {gestor}, gestor, fecha);
  return C.guardarSeguimiento(C.agregarProyecto(e, {...p, gestor}, fecha), {...s, gestor, t: fecha});
}

test('la fusión es conmutativa, asociativa e idempotente incluso con empates', () => {
  const [a, b, c] = ['Sol', 'Luz', 'Mar'].map(g => respaldo(g));
  const unir = C.fusionar;
  igual(unir(a, b), unir(b, a));
  igual(unir(a, unir(b, c)), unir(unir(a, b), c));
  igual(unir(a, a), a);
  const d = respaldo('Ana', despues);
  igual(unir(d, a), d);
  igual(unir(C.cambiar(a, 'p', {titulo: 'Sur'}, '', t), d).cambios.p.titulo.v, 'Sur');
});

test('valida estructuras, identificadores, estados y fechas del respaldo', () => {
  igual(C.validarRespaldo(respaldo('Sol')), {ok: true});
  igual(C.validarRespaldo(vacio), {ok: true});
  for (const modificar of [
    x => x.version++, x => x.cambios = [], x => x.nuevos.p.p.estado = 'Otro',
    x => x.cambios.p.estado = {v: 'Otro', t, por: ''}, x => x.nuevos.p.p.fechaCierre = 1,
    x => x.cambios.p.gestor.t = null, x => x.seguimientos.s.proximaFecha = false,
    x => x.seguimientos.s.adjuntos[0].id = 'a/b', x => x.seguimientos.s.proyectoId = '',
    x => x.cambios['x'.repeat(81)] = {}, x => x.seguimientos.s = null
  ]) {
    const x = structuredClone(respaldo('Sol'));
    modificar(x);
    const r = C.validarRespaldo(x);
    assert.ok(!r.ok && r.error);
  }
  igual(C.validarRespaldo(null).ok, false);
});

test('CSV protege fórmulas, conserva números y escapa comillas y saltos', () => {
  const datos = ['=1', '+2', '-3', '@a', '\t4', '\r5', -6, 'a;"b"\nc', null];
  igual(C.aCSV(datos.map(v => ({v})), [{k: 'v', t: 'Dato'}, {k: 'z', t: '=Z'}]),
    "\uFEFFDato;'=Z\r\n'=1;\r\n'+2;\r\n'-3;\r\n'@a;\r\n'\t4;\r\n\"'\r5\";\r\n-6;\r\n\"a;\"\"b\"\"\nc\";\r\n;");
});

test('un respaldo hostil no puede inyectar fechas, campos ni marcas futuras', () => {
  const con = f => { const x = structuredClone(conSegs(s)); f(x); return x; };
  const limite = '2026-02-10T00:00:00.000Z';
  igual(C.validarRespaldo(con(() => {}), limite), {ok: true});
  for (const f of [
    x => x.seguimientos.s.fecha = '<b>x</b>', x => x.seguimientos.s.proximaFecha = '<i>',
    x => x.seguimientos.s.t = '2099-01-01T00:00:00.000Z', x => x.seguimientos.s.t = 'zzz',
    x => x.cambios.p = {antecedentes: {v: 'texto', t, por: ''}},
    x => x.nuevos.p = {t, p: {...p, antecedentes: 'texto'}},
    x => x.nuevos.p = {t: [t], p}
  ]) assert.ok(!C.validarRespaldo(con(f), limite).ok, String(f));
});

test('los contactos se combinan por marca, conservan la eliminación y descartan basura', () => {
  const c = (t, extra) => ({rol: 'Tesista', nombre: 'Inés', tel: '900000001', dni: '00000001', dir: 'Calle 1', t, eliminado: false, ...extra});
  const a = {p: {t1: c(t)}}, b = {p: {t1: c(despues, {tel: '', eliminado: true}), as: c(t)}};
  igual(C.fusionarContactos(a, b), C.fusionarContactos(b, a));
  assert.ok(C.fusionarContactos(a, b).p.t1.eliminado);
  igual(C.limpiarContactos({p: {t1: c(t, {tel: '<b>', dni: 7, extra: 1}), x: c('2099-01-01T00:00:00.000Z'), 'a/b': c(t)}, q: [1]}, despues),
    {p: {t1: c(t, {tel: '', dni: ''})}});
});

test('adenda y ampliación solo admiten sus valores', () => {
  const con = (k, v) => C.validarRespaldo(C.cambiar(vacio, 'p', {[k]: v}, 'Ana', t)).ok;
  for (const v of ['', ...C.ADENDA]) assert.ok(con('adenda', v));
  for (const v of ['', ...C.AMPLIACION]) assert.ok(con('ampliacion', v));
  assert.ok(!con('adenda', 'Aprobada') && !con('ampliacion', '<b>') && !con('adenda', null));
});
