/* Interfaz. La lógica está en core.js y el guardado en almacen.js. */
(() => {
  const $ = (q, r = document) => r.querySelector(q);
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const COLOR = { 'Cerrado': 'cerrado', 'Falta resolución': 'falta', 'En trámite de cierre': 'tramite', 'Para ampliación': 'ampliacion', 'Vigente': 'vigente', 'Pendiente de cierre': 'pendiente', 'Cancelado': 'cancelado' };
  const ORDEN = Object.keys(COLOR);
  const PLURAL = { 'Cerrado': 'Cerrados', 'Falta resolución': 'Falta resolución', 'En trámite de cierre': 'En trámite de cierre', 'Para ampliación': 'Para ampliación', 'Vigente': 'Vigentes', 'Pendiente de cierre': 'Pendientes de cierre', 'Cancelado': 'Cancelados' };
  const TIPOS_SEG = ['Llamada', 'WhatsApp', 'Correo', 'Carta o documento', 'Reunión', 'Visita', 'Otro'];
  const RESULTADOS = ['Contestó', 'No contestó', 'Se comprometió a entregar', 'Entregó documentos', 'Solicita ampliación', 'Número no vigente', 'Otro'];
  const TIPOS_PROY = ['Tesis', 'Semillero', 'Docente', 'Innovación estratégica', 'Investigación formativa'];
  const MIME = { 'application/pdf': 'PDF', 'image/png': 'imagen', 'image/jpeg': 'imagen', 'image/webp': 'imagen' };
  const MAX = 5 * 1024 * 1024;

  let base = [], estado = Core.crearEstado(), contactos = {}, gestores = [], quien = '', ultimoRespaldo = '';
  let filtro = {}, anioLogros = new Date().getFullYear();

  // Siempre posterior a lo ya visto: si el reloj de otra PC va adelantado, el cambio hecho después igual gana.
  function ahora() {
    const marcas = [...Object.values(estado.cambios), ...Object.values(contactos)].flatMap(x => Object.values(x)).concat(Object.values(estado.nuevos), Object.values(estado.seguimientos)).map(x => x.t);
    const n = new Date().toISOString(), m = marcas.reduce((a, b) => a > b ? a : b, '');
    return m >= n ? new Date(Date.parse(m) + 1).toISOString() : n;
  }
  const hoy = () => new Date().toLocaleDateString('sv');
  const nuevoId = pre => pre + crypto.randomUUID();
  const fechaES = f => /^\d{4}-\d\d-\d\d$/.test(f || '') ? f.split('-').reverse().join('/') : esc(f);
  const soles = n => n == null ? '' : 'S/ ' + n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const proyectos = () => Core.aplicar(base, estado);
  const segsVivos = () => Object.values(estado.seguimientos).filter(s => !s.eliminado);
  const unicos = l => [...new Set(l.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'es'));
  const listaGestores = () => unicos([...gestores, ...proyectos().map(p => p.gestor), ...segsVivos().map(s => s.gestor)]);
  const opciones = (l, v, vacio) => (vacio == null ? '' : `<option value="">${esc(vacio)}</option>`) + l.map(x => `<option${String(x) === String(v ?? '') ? ' selected' : ''}>${esc(x)}</option>`).join('');
  const chip = e => `<span class="est"><i class="pt" style="background:var(--${COLOR[e] || 'cancelado'})"></i>${esc(e)}</span>`;
  const leyenda = () => `<div class="ley">${ORDEN.map(chip).join('')}</div>`;
  const enlace = p => `<a href="#proyecto/${encodeURIComponent(p.id)}">${esc(p.titulo)}</a>`;
  const personas = p => p.tesistas || p.responsable || p.asesor || '';
  const abierto = p => !['Cerrado', 'Cancelado'].includes(p.estado);
  const vencido = p => abierto(p) && /^\d{4}-\d\d-\d\d$/.test(p.fin) && p.fin < hoy();
  const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

  // Lo que está en pantalla, para saber si hay algo nuevo que mostrar.
  let pintado = '';
  const foto = () => JSON.stringify([estado, contactos, gestores]);
  let tAviso;
  function avisar(t) { $('#aviso').textContent = t; clearTimeout(tAviso); tAviso = setTimeout(() => $('#aviso').textContent = '', 5000); }
  async function guardar(nuevo) { estado = await Almacen.combinar('estado', nuevo, (a, b) => a ? Core.fusionar(a, b) : b); Compartir.avisar(); }
  // Parte siempre de lo último guardado: otra pestaña pudo cambiarlo.
  async function guardarContacto(id, clave, c) { contactos = await Almacen.combinar('contactos', { [id]: { [clave]: { ...c, t: ahora() } } }, (a, b) => Core.fusionarContactos(a || {}, b)); Compartir.avisar(); }
  const contactosDe = id => Object.entries(contactos[id] || {}).filter(([, c]) => !c.eliminado).map(([clave, c]) => ({ clave, ...c }));
  const conContacto = () => Object.keys(contactos).filter(id => contactosDe(id).length).length;
  async function agregarGestores(l) { gestores = await Almacen.combinar('gestores', l, (a, b) => unicos([...(a || []), ...b])); Compartir.avisar(); }
  async function releer() {
    estado = await Almacen.leer('estado') || estado; contactos = Core.limpiarContactos(await Almacen.leer('contactos')); gestores = await Almacen.leer('gestores') || [];
  }
  function descargar(nombre, contenido, tipo) {
    const u = URL.createObjectURL(new Blob([contenido], { type: tipo })), a = document.createElement('a');
    a.href = u; a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000);
  }

  /* ---------- Vistas ---------- */
  function pila(por, total) {
    return `<div class="pila" role="img" aria-label="${esc(ORDEN.filter(e => por[e]).map(e => `${e}: ${por[e]}`).join(', '))}">${ORDEN.filter(e => por[e]).map(e =>
      `<i style="flex:${por[e]} 1 0;background:var(--${COLOR[e]})" data-tip="${esc(`${e}: ${por[e]} de ${total}`)}"></i>`).join('')}</div>`;
  }

  // Íconos de 24x24: el estado se reconoce por forma y texto, no solo por color.
  const ICONO = {
    'Vigente': '<path d="M8 5.5v13l10-6.5z"/>', 'Para ampliación': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    'Pendiente de cierre': '<path d="M3.5 6.5h6l2 2.5h9v9.5h-17z"/>', 'En trámite de cierre': '<path d="M4 9h14l-4-4M20 15H6l4 4"/>',
    'Falta resolución': '<path d="M6 3.5h8l4 4v13H6zM12 11v3.5M12 17.5v.01"/>', 'Cerrado': '<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'Cancelado': '<path d="M7 7l10 10M17 7L7 17"/>'
  };
  const icono = e => `<span class="ico" style="--c:var(--${COLOR[e]})"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONO[e]}</svg></span>`;
  const FLUJO = ['Vigente', 'Para ampliación', 'Pendiente de cierre', 'En trámite de cierre', 'Falta resolución', 'Cerrado', 'Cancelado'];
  const DENOM = { 'Tesis': 'Tesis', 'Semillero': 'Semilleros', 'Docente': 'Docentes', 'Innovación estratégica': 'Innovación estratégica', 'Investigación formativa': 'Investigación formativa' };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
  const medidor = (v, t) => `<div class="medidor" role="img" aria-label="${v} de ${t}"><i style="width:${t ? v / t * 100 : 0}%"></i></div>`;
  // Conteo por estado; cada uno lleva a la lista de esos proyectos.
  const conteos = (por, c) => `<div class="conteos">${ORDEN.filter(e => por[e]).map(e => `<a href="#proyectos" data-estado="${esc(e)}"${c ? ` data-concurso="${esc(c.concurso)}" data-anio="${c.anio}"` : ''}><i class="pt" style="background:var(--${COLOR[e]})"></i>${esc(por[e] === 1 ? e : PLURAL[e])} <b>${por[e]}</b></a>`).join('')}</div>`;

  function vPanel() {
    const ps = proyectos(), r = Core.resumen(ps), segs = segsVivos();
    const filas = Core.porGestor(ps, segs, anioLogros), max = Math.max(1, ...filas.map(f => f.cerrados));
    const cerrados = ps.filter(p => p.estado === 'Cerrado' && Core.anioCierre(p) === anioLogros);
    const verif = [...ps.filter(p => p.estado === 'Falta resolución').map(p => ({ id: p.id, falta: ['N° de resolución'] })), ...Core.cierresPorVerificar(ps)], ag = Core.agenda(ps, estado, hoy()), porId = Object.fromEntries(ps.map(p => [p.id, p]));
    const anios = unicos([new Date().getFullYear(), anioLogros, ...ps.filter(p => p.estado === 'Cerrado').map(Core.anioCierre)]).reverse();
    const cerrables = r.total - r.porEstado['Cancelado'], con = new Set(segs.map(s => s.proyectoId));
    const alertas = [['#proyectos', 'data-plazo="vencido"', ps.filter(vencido).length, 'con plazo vencido', 'Abiertos cuya fecha de fin ya pasó'],
      ['#agenda', '', ps.filter(p => abierto(p) && !con.has(p.id)).length, 'sin comunicación', 'Abiertos sin ninguna llamada ni carta registrada'],
      ['#agenda', '', ag.filter(a => a.vencida).length, 'acciones atrasadas', 'Seguimientos programados que ya pasaron de fecha'],
      ['#proyectos', 'data-estado="Falta resolución"', r.porEstado['Falta resolución'], 'sin resolución', 'Cierres a los que solo les falta el número']];
    return `<h1>Panel general</h1>
    <div class="kpis">${FLUJO.map(e => `<a class="kpi" href="#proyectos" data-estado="${esc(e)}" style="--c:var(--${COLOR[e]})">${icono(e)}<b>${r.porEstado[e]}</b><span>${PLURAL[e]}</span></a>`).join('')}</div>
    <section class="global"><div><h2>Avance de cierre</h2><p class="grande">${pct(r.porEstado['Cerrado'], cerrables)} %</p><p class="sub">${r.porEstado['Cerrado']} cerrados de ${cerrables} proyectos, sin contar los cancelados</p>${medidor(r.porEstado['Cerrado'], cerrables)}</div>
      <div><h2>${r.total} proyectos por estado</h2>${pila(r.porEstado, r.total)}${conteos(r.porEstado)}</div></section>
    <h2 class="titulo">Requiere atención</h2><div class="alertas">${alertas.map(([h, d, n, a, b]) => `<a class="alerta${n ? '' : ' cero'}" href="${h}" ${d}><b>${n}</b><span><strong>${a}</strong><small>${b}</small></span></a>`).join('')}</div>
    <div class="acc titulo"><h2>Logros por gestor en ${anioLogros}: ${plural(cerrados.length, 'proyecto cerrado', 'proyectos cerrados')}</h2><label class="casilla">Año <select id="anio-logros">${opciones(anios, anioLogros)}</select></label></div>
    <div class="gestores">${filas.map(f => { const nom = f.gestor.replace(/^\S+\.\s+/, ''); return `<a class="gestor" href="#proyectos" data-gestor="${esc(f.gestor)}"><div class="cab"><span class="inicial" aria-hidden="true">${esc(nom.split(/\s+/).slice(0, 2).map(x => x[0]).join(''))}</span><strong>${esc(f.gestor)}</strong></div>
      <p class="grande">${f.cerrados} <small>${f.cerrados === 1 ? 'cerrado' : 'cerrados'}</small></p><div class="medidor" data-tip="${esc(f.ids.map(i => porId[i].codigo).join(', ') || 'Sin cierres con resolución')}"><i style="width:${f.cerrados / max * 100}%"></i></div>
      <dl class="mini"><dt>Falta resolución</dt><dd>${verif.filter(v => porId[v.id].gestor === f.gestor).length}</dd><dt>En trámite</dt><dd>${f.enTramite}</dd><dt>Abiertos a cargo</dt><dd>${f.asignados}</dd><dt>Comunicaciones</dt><dd>${f.comunicaciones}</dd></dl></a>`; }).join('')}</div>
    <section><h2>Estado por denominación</h2>${leyenda()}<div class="denom">${TIPOS_PROY.map(tp => { const l = ps.filter(p => p.tipo === tp); if (!l.length) return ''; const x = Core.resumen(l);
      return `<a href="#concursos" data-denom="${esc(tp)}">${esc(DENOM[tp])}</a><span class="num">${x.total}</span>${pila(x.porEstado, x.total)}<span class="num">${x.porEstado['Cerrado']} ${x.porEstado['Cerrado'] === 1 ? 'cerrado' : 'cerrados'}</span>`; }).join('')}</div></section>
    <div class="dos"><section><h2>Próximas acciones</h2>${tablaAgenda(ag.slice(0, 6))}${ag.length > 6 ? `<p><a href="#agenda">Ver las ${ag.length}</a></p>` : ''}</section>
    <section><h2>Últimas comunicaciones</h2>${segs.length ? `<ul class="linea">${segs.sort((a, b) => a.t < b.t ? 1 : -1).slice(0, 5).map(s => porId[s.proyectoId] ? `<li><b>${esc(s.tipo)}</b> · ${fechaES(s.fecha)} · ${esc(s.resultado)}<br>${enlace(porId[s.proyectoId])}<br><small>${esc(s.gestor)}</small></li>` : '').join('')}</ul>` : '<p class="vacio">Todavía no se registran. Abra un proyecto y anote la primera llamada.</p>'}</section></div>
    ${verif.length ? `<section><h2>Falta resolución de cierre</h2><p class="sub">Se sumarán a los logros del año cuando registre el número de resolución y los pase a Cerrado.</p><div class="tabla"><table><thead><tr><th>Código</th><th>Proyecto</th><th>Gestor</th><th>Falta</th></tr></thead><tbody>
      ${verif.map(v => { const p = porId[v.id]; return `<tr><td class="nw">${esc(p.codigo)}</td><td class="tit">${enlace(p)}</td><td>${esc(p.gestor)}</td><td>${esc(v.falta.join(', '))}</td></tr>`; }).join('')}</tbody></table></div></section>` : ''}
    <section><h2>Cierres logrados en ${anioLogros}</h2>${cerrados.length ? `<div class="tabla"><table><thead><tr><th>Código</th><th>Proyecto</th><th>Gestor</th><th>Resolución de cierre</th></tr></thead><tbody>${cerrados.map(p =>
      `<tr><td class="nw">${esc(p.codigo)}</td><td class="tit">${enlace(p)}</td><td>${esc(p.gestor)}</td><td>${esc(p.resCierre)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="vacio">Sin cierres en este año.</p>'}<small>El año se toma de la fecha de cierre o, si falta, del número de resolución.</small></section>`;
  }

  /* Concursos: cada uno con todos sus proyectos y el seguimiento editable en la misma tabla. */
  const AVISOS = { 'Necesita adenda': p => p.adenda === 'Necesita', 'Adenda en trámite': p => p.adenda === 'En trámite', 'Necesita ampliación': p => p.ampliacion === 'Necesita', 'Ampliación solicitada': p => p.ampliacion === 'Solicitada',
    'Adenda o ampliación por definir': p => abierto(p) && (!p.adenda || !p.ampliacion) };
  let filtroCon = {}, desplegados = null; // null: todavía no se eligió cuáles abrir
  const llano = x => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  function vConcursos() {
    const ps = proyectos(), todos = Core.porConcurso(ps), tipos = TIPOS_PROY.filter(tp => ps.some(p => p.tipo === tp)), f = filtroCon;
    const radio = (v, txt) => `<label class="pestana"><input type="radio" name="tipo" value="${esc(v)}"${(f.tipo || '') === v ? ' checked' : ''}><span>${esc(txt)}</span></label>`;
    return `<h1>Seguimiento por concurso</h1><section><form id="f-con"><fieldset class="pestanas"><legend>Denominación</legend>${radio('', 'Todas')}${tipos.map(tp => radio(tp, DENOM[tp])).join('')}</fieldset>
      <div class="filtros"><label>Concurso <select name="clave"><option value="">Todos</option>${todos.map(c => `<option value="${esc(claveCon(c))}"${f.clave === claveCon(c) ? ' selected' : ''}>${esc(c.concurso)}</option>`).join('')}</select></label>
      <label>Estado <select name="estado">${opciones(FLUJO, f.estado, 'Todos')}</select></label>
      <label>Adenda y ampliación <select name="aviso">${opciones(Object.keys(AVISOS), f.aviso, 'Todos')}</select></label>
      <label>Buscar proyecto o persona <input type="search" name="texto" value="${esc(f.texto)}"></label>
      <button type="button" data-ac="limpiarCon">Limpiar filtros</button></div></form></section><div id="lista-con"></div>`;
  }
  // Selector que guarda al cambiar. El color lo da el valor; el texto siempre está presente.
  const rapido = (p, campo, lista, vacio, nombre) => `<select class="rap" data-rap="${campo}" data-id="${esc(p.id)}" data-v="${esc(p[campo] || '')}" aria-label="${nombre} de ${esc(p.codigo)}"${campo === 'estado' ? ` style="--c:var(--${COLOR[p.estado]})"` : ''}>${opciones(lista, p[campo], vacio)}</select>`;
  function tablaSeguimiento(ps) {
    const gs = listaGestores();
    return `<div class="tabla"><table class="seg"><thead><tr><th>Código</th><th>Proyecto</th><th>Estado</th><th>Adenda</th><th>Ampliación</th><th>Vence</th><th>Gestor de cierre</th><th>Última comunicación</th></tr></thead><tbody>${ps.map(p => {
      const s = Core.seguimientosDe(estado, p.id)[0];
      return `<tr><td class="nw">${esc(p.codigo)}</td><td class="tit">${enlace(p)}<small>${esc(personas(p))}</small></td>
      <td>${rapido(p, 'estado', FLUJO, null, 'Estado')}<small>${esc(p.estado === 'Cerrado' ? p.resCierre : p.detalleEstado)}</small></td><td>${rapido(p, 'adenda', Core.ADENDA, 'Por definir', 'Adenda')}</td><td>${rapido(p, 'ampliacion', Core.AMPLIACION, 'Por definir', 'Ampliación')}</td>
      <td class="nw ${vencido(p) ? 'venc' : ''}">${fechaES(p.fin)}${vencido(p) ? '<small class="venc">vencido</small>' : ''}</td><td>${rapido(p, 'gestor', gs, 'Sin asignar', 'Gestor')}</td>
      <td>${s ? `${fechaES(s.fecha)} · ${esc(s.tipo)}<small>${esc(s.resultado)}</small>` : ''}<a class="nw" href="#proyecto/${encodeURIComponent(p.id)}">${s ? 'Ver o agregar' : 'Registrar'}</a></td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  function pintarConcursos() {
    pintado = foto(); const f = filtroCon, todos = proyectos(), foco = document.activeElement?.dataset?.rap && { ...document.activeElement.dataset };
    const afina = f.estado || f.aviso || f.texto;
    const ve = p => (!f.estado || p.estado === f.estado) && (!f.aviso || AVISOS[f.aviso]?.(p));
    const ps = Core.filtrar(todos.filter(p => (!f.tipo || p.tipo === f.tipo) && (!f.clave || claveCon(p) === f.clave)), { texto: f.texto }).filter(ve);
    const grupos = Core.porConcurso(ps).map(g => { const k = claveCon(g), t = todos.filter(p => claveCon(p) === k); return { k, c: Core.porConcurso(t)[0], t, vis: ps.filter(p => claveCon(p) === k) }; });
    // La primera vez se abre el concurso con más proyectos por cerrar.
    if (!desplegados) desplegados = new Set(grupos.length ? [grupos.reduce((a, b) => b.t.filter(abierto).length > a.t.filter(abierto).length ? b : a).k] : []);
    const abrir = g => grupos.length <= 2 || desplegados.has(g.k);
    $('#lista-con').innerHTML = !grupos.length ? '<section><p class="vacio">Ningún proyecto coincide con los filtros.</p></section>' : `<div class="acc titulo"><h2>${plural(grupos.length, 'concurso', 'concursos')} · ${plural(ps.length, 'proyecto', 'proyectos')}</h2>${grupos.length > 2 ? '<div class="acc"><button data-ac="abrirCon">Abrir todos</button><button data-ac="cerrarCon">Cerrar todos</button></div>' : ''}</div>
    ${grupos.map(g => { const n = q => g.t.filter(q).length, a = n(AVISOS['Necesita adenda']), m = n(AVISOS['Necesita ampliación']) + n(AVISOS['Ampliación solicitada']); return `<details class="grupo" data-k="${esc(g.k)}"${abrir(g) ? ' open' : ''}><summary><span class="nom">${esc(g.c.concurso)}</span><span class="cab2">${plural(g.c.total, 'proyecto', 'proyectos')} · <b>${g.c.porEstado['Cerrado']}</b> ${g.c.porEstado['Cerrado'] === 1 ? 'cerrado' : 'cerrados'}${a ? ` · <mark>${a} ${a === 1 ? 'necesita' : 'necesitan'} adenda</mark>` : ''}${m ? ` · <mark>${m} por ampliar</mark>` : ''}</span>${pila(g.c.porEstado, g.c.total)}</summary>
      <div class="cuerpo">${conteosTexto(g.c.porEstado)}${afina ? `<p class="sub">Mostrando ${g.vis.length} de ${g.c.total} según los filtros.</p>` : ''}${tablaSeguimiento(g.vis)}</div></details>`; }).join('')}`;
    if (foco) [...document.querySelectorAll('#lista-con .rap')].find(e => e.dataset.id === foco.id && e.dataset.rap === foco.rap)?.focus({ preventScroll: true });
  }
  const conteosTexto = por => `<div class="ley">${ORDEN.filter(e => por[e]).map(e => `<span>${chip(e)} <b>${por[e]}</b></span>`).join('')}</div>`;

  // Cambio hecho desde la tabla. Devuelve false si no se guardó.
  async function cambioRapido(sel) {
    const { id, rap } = sel.dataset, v = sel.value;
    await releer(); const p = proyectos().find(x => x.id === id), c = { [rap]: v };
    if (!quien) { avisar('Primero elija su nombre en «Registro como», arriba.'); $('#quien').focus(); return false; }
    if (rap === 'estado') {
      if (v === 'Cerrado' && !/\d/.test(p.resCierre)) {
        const n = prompt('N° de resolución de cierre (si aún no sale, cancele y elija «Falta resolución»):', '');
        if (!n || !/\d/.test(n)) { avisar('No se cerró: falta el número de resolución.'); return false; }
        c.resCierre = n.trim().slice(0, 300);
      }
      if (v === 'Cerrado' && !p.gestor) c.gestor = quien;
      if (p.detalleEstado) c.detalleEstado = ''; // el detalle era del estado anterior
    }
    await guardar(Core.cambiar(estado, id, c, quien, ahora()));
    avisar(`${p.codigo} guardado${c.gestor && rap === 'estado' ? '. Gestor de cierre: ' + c.gestor : ''}`);
    return true;
  }

  const claveCon = p => `${p.anio} ${p.concurso}`;
  function vConcurso(clave) {
    const ps = proyectos().filter(p => claveCon(p) === clave), nombre = ps[0]?.concurso;
    if (!ps.length) return noExiste();
    const c = Core.porConcurso(ps)[0], monto = ps.reduce((a, p) => a + (p.presAprobado || 0), 0);
    return `<p><a href="#concursos">← Concursos</a></p><h1>${esc(nombre)}</h1><p class="sub">${plural(c.total, 'proyecto', 'proyectos')}${monto ? ` · ${soles(monto)} aprobados` : ''}${c.avance == null ? '' : ` · avance de cierre ${Math.round(c.avance * 100)} %`}</p>
    <section>${pila(c.porEstado, c.total)}${conteos(c.porEstado, c)}</section><section>${tablaSeguimiento(ps)}</section>`;
  }

  function tablaProyectos(ps) {
    if (!ps.length) return '<p class="vacio">Ningún proyecto coincide con los filtros.</p>';
    return `<div class="tabla"><table><thead><tr><th>Código</th><th>Proyecto</th><th>Estado</th><th>Gestor</th><th>Vence</th><th>Última comunicación</th></tr></thead><tbody>${ps.map(p => {
      const s = Core.seguimientosDe(estado, p.id)[0];
      return `<tr><td class="nw">${esc(p.codigo)}</td><td class="tit">${enlace(p)}<small>${esc(personas(p))}</small></td><td>${chip(p.estado)}<br><small>${esc(p.detalleEstado)}</small></td><td>${esc(p.gestor)}</td>
      <td class="nw ${vencido(p) ? 'venc' : ''}">${fechaES(p.fin)}${vencido(p) ? '<br><small class="venc">vencido</small>' : ''}</td><td>${s ? `${fechaES(s.fecha)} · ${esc(s.tipo)}<br><small>${esc(s.resultado)}</small>` : '<small>Ninguna</small>'}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }

  function vProyectos() {
    const ps = proyectos();
    return `<div class="acc" style="justify-content:space-between"><h1>Proyectos</h1><div class="acc"><button data-ac="csv">Descargar para Excel</button><a class="boton" href="#nuevo">Agregar proyecto</a></div></div>
    <section><form class="filtros" id="f-filtro"><label>Buscar <input type="search" name="texto" value="${esc(filtro.texto)}" placeholder="Código, título, persona o resolución"></label>
    <label>Concurso <select name="concurso">${opciones([...new Set(Core.porConcurso(ps).map(c => c.concurso))], filtro.concurso, 'Todos')}</select></label>
    <label>Estado <select name="estado">${opciones(ORDEN, filtro.estado, 'Todos')}</select></label>
    <label>Gestor <select name="gestor">${opciones(listaGestores(), filtro.gestor, 'Todos')}</select></label>
    <label>Tipo <select name="tipo">${opciones(unicos(ps.map(p => p.tipo)), filtro.tipo, 'Todos')}</select></label>
    <label>Año <select name="anio">${opciones(unicos(ps.map(p => p.anio)).reverse(), filtro.anio, 'Todos')}</select></label>
    <label>Plazo <select name="plazo"><option value="">Todos</option><option value="vencido"${filtro.plazo ? ' selected' : ''}>Vencido</option></select></label>
    <button type="button" data-ac="limpiar">Limpiar filtros</button></form></section><section id="lista"></section>`;
  }
  const filtrados = () => Core.filtrar(proyectos(), { ...filtro, anio: filtro.anio ? Number(filtro.anio) : '' }).filter(p => filtro.plazo !== 'vencido' || vencido(p));
  function pintarLista() { pintado = foto(); const l = filtrados(); if ($('#lista')) $('#lista').innerHTML = `<h2>${plural(l.length, 'proyecto', 'proyectos')}</h2>${tablaProyectos(l)}`; }

  function vProyecto(id) {
    const p = proyectos().find(x => x.id === id);
    if (!p) return noExiste();
    const segs = Core.seguimientosDe(estado, id), tels = contactosDe(id);
    const dato = (t, v) => v ? `<dt>${t}</dt><dd>${esc(v)}</dd>` : '';
    const cambios = Object.entries(estado.cambios[id] || {}).sort((a, b) => a[1].t < b[1].t ? 1 : -1);
    const NOM = { adenda: 'Adenda', ampliacion: 'Ampliación', estado: 'Estado', detalleEstado: 'Detalle', gestor: 'Gestor', resCierre: 'Resolución de cierre', fechaCierre: 'Fecha de cierre', fin: 'Vencimiento', observaciones: 'Observaciones', presEjecutado: 'Presupuesto ejecutado' };
    return `<p><a href="#concurso/${encodeURIComponent(claveCon(p))}">← ${esc(p.concurso)}</a></p><h1>${esc(p.titulo)}</h1>
    <p class="sub">${esc(p.codigo)} · ${chip(p.estado)}${p.detalleEstado ? ' · ' + esc(p.detalleEstado) : ''}</p>
    <div class="ficha"><div>
      <section><h2>Registrar comunicación</h2><form id="f-seg" class="form" data-id="${esc(id)}">
        <label>Medio <select name="tipo">${opciones(TIPOS_SEG)}</select></label><label>Fecha <input type="date" name="fecha" value="${hoy()}" max="${hoy()}" required></label>
        <label>Resultado <select name="resultado">${opciones(RESULTADOS)}</select></label>
        <label class="ancho">Qué se conversó <textarea name="detalle" maxlength="4000" required></textarea></label>
        <label>Próxima acción <input name="proximaAccion" maxlength="200" placeholder="Ej.: volver a llamar"></label><label>Para el <input type="date" name="proximaFecha"></label>
        <label class="ancho">Evidencia: captura, foto o PDF, hasta 5 MB cada uno <input type="file" name="archivos" multiple accept="${Object.keys(MIME).join(',')}"></label>
        <div class="ancho"><p class="error" role="alert"></p><button class="pri">Guardar comunicación</button></div></form></section>
      <section><h2>Historial de comunicaciones</h2>${segs.length ? `<ul class="linea">${segs.map(s => `<li><b>${esc(s.tipo)}</b> · ${fechaES(s.fecha)} · ${esc(s.resultado)}<p>${esc(s.detalle)}</p>
        ${s.proximaAccion || s.proximaFecha ? `<p><small>Próximo: ${esc(s.proximaAccion || 'seguimiento')} ${s.proximaFecha ? '· ' + fechaES(s.proximaFecha) : ''}</small></p>` : ''}
        <div class="acc">${s.adjuntos.map(a => `<button data-ac="archivo" data-id="${esc(a.id)}">${esc(a.nombre)}</button>`).join('')}<small>${esc(s.gestor)}</small><button class="lig peligro" data-ac="borrar-seg" data-id="${esc(s.id)}">Eliminar</button></div></li>`).join('')}</ul>` : '<p class="vacio">Sin comunicaciones registradas.</p>'}</section>
    </div><div>
      <section><h2>Contacto</h2>${tels.length ? `<ul class="linea">${tels.map(c => `<li><b>${esc(c.nombre || c.rol)}</b> <small>${esc(c.rol)}</small>${c.dni || c.dir ? `<div class="datos">${esc([c.dni && 'DNI ' + c.dni, c.dir].filter(Boolean).join(' · '))}</div>` : ''}<div class="acc">${c.tel ? `<a href="tel:+51${esc(c.tel)}">${esc(c.tel)}</a><a href="https://wa.me/51${esc(c.tel)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>` : '<small>Sin celular</small>'}<button class="lig peligro" data-ac="borrar-tel" data-clave="${esc(c.clave)}" data-id="${esc(id)}">Quitar</button></div></li>`).join('')}</ul>` : `<p class="vacio">${conContacto() ? 'Este proyecto no tiene datos de contacto.' : 'Los datos de contacto no se publican. Conecte la carpeta de OneDrive en <a href="#respaldo">Compartir</a>.'}</p>`}
        <details style="margin-top:.75rem"><summary>Agregar contacto</summary><form id="f-tel" class="form" data-id="${esc(id)}" style="margin-top:.6rem"><label>Nombre <input name="nombre" maxlength="120" required></label><label>Rol <select name="rol">${opciones(['Tesista', 'Asesor(a)', 'Responsable'])}</select></label><label>Celular <input name="tel" inputmode="numeric" pattern="9[0-9]{8}" title="9 dígitos, empieza con 9" required></label><label>DNI <input name="dni" inputmode="numeric" pattern="[0-9]{8}" title="8 dígitos"></label><label class="ancho">Domicilio <input name="dir" maxlength="200"></label><div class="ancho"><button>Agregar</button></div></form></details></section>
      <section><h2>Actualizar estado</h2><form id="f-estado" class="form" data-id="${esc(id)}">
        <label>Estado <select name="estado">${opciones(ORDEN, p.estado)}</select></label><label>Gestor de cierre <select name="gestor">${opciones(listaGestores(), p.gestor, 'Sin asignar')}</select></label>
        <label>Adenda <select name="adenda">${opciones(Core.ADENDA, p.adenda, 'Por definir')}</select></label><label>Ampliación <select name="ampliacion">${opciones(Core.AMPLIACION, p.ampliacion, 'Por definir')}</select></label>
        <label class="ancho">Detalle del estado <input name="detalleEstado" maxlength="300" value="${esc(p.detalleEstado)}"></label>
        <label class="ancho">N° de resolución de cierre <input name="resCierre" maxlength="300" value="${esc(p.resCierre)}" placeholder="Resolución de Consejo Universitario N° 000-2026-CU-UNAJ"></label>
        <label>Fecha de cierre <input type="date" name="fechaCierre" value="${esc(p.fechaCierre)}"></label><label>Vencimiento <input type="date" name="fin" value="${/^\d{4}-\d\d-\d\d$/.test(p.fin) ? esc(p.fin) : ''}"></label>
        <label>Presupuesto ejecutado (S/) <input type="number" name="presEjecutado" min="0" step="0.01" value="${esc(p.presEjecutado)}"></label>
        <label class="ancho">Observaciones <textarea name="observaciones" maxlength="6000">${esc(p.observaciones)}</textarea></label>
        <div class="ancho"><p class="error" role="alert"></p><button class="pri">Guardar cambios</button></div></form></section>
      <section><h2>Datos del proyecto</h2><dl>${dato('Concurso', p.concurso)}${dato('Tipo', p.tipo)}${dato('Escuela', p.escuela)}${dato('Línea', p.linea)}${dato('Tesistas', p.tesistas)}${dato('Asesor(a)', p.asesor)}${dato('Responsable', p.responsable)}${dato('Resolución de ganadores', p.resGanadores)}${dato('Contrato', p.contrato)}${dato('Inicio', p.inicio.length === 10 ? fechaES(p.inicio) : p.inicio)}${dato('Fin', p.fin.length === 10 ? fechaES(p.fin) : p.fin)}${dato('Aprobado', soles(p.presAprobado))}${dato('Ejecutado', soles(p.presEjecutado))}${dato('PILAR', p.pilar)}${dato('Repositorio', p.repositorio)}${dato('SGI', p.sgi)}${dato('Informe para cierre', p.informeCierre)}${dato('Fuente', p.fuente)}</dl></section>
      ${(p.antecedentes || []).length ? `<section><details><summary><b>Antecedentes documentales</b> (${p.antecedentes.length})</summary><dl style="margin-top:.8rem">${p.antecedentes.map(a => dato(esc(a[0]), a[1])).join('')}</dl></details></section>` : ''}
      ${cambios.length ? `<section><details><summary><b>Últimos cambios</b></summary><ul class="linea" style="margin-top:.8rem">${cambios.map(([k, c]) => `<li><b>${esc(NOM[k] || k)}</b>: ${esc(c.v === '' || c.v == null ? 'vacío' : c.v)}<br><small>${esc(c.por)} · ${esc(new Date(c.t).toLocaleString('es-PE'))}</small></li>`).join('')}</ul></details></section>` : ''}
    </div></div>`;
  }

  function tablaAgenda(ag) {
    return ag.length ? `<div class="tabla"><table><thead><tr><th>Fecha</th><th>Acción</th><th>Proyecto</th></tr></thead><tbody>${ag.map(a => `<tr><td class="nw ${a.vencida ? 'venc' : ''}">${fechaES(a.seg.proximaFecha)}${a.vencida ? '<br><small class="venc">atrasada</small>' : ''}</td><td>${esc(a.seg.proximaAccion || 'Seguimiento')}<br><small>${esc(a.seg.gestor)}</small></td><td class="tit">${enlace(a.proyecto)}</td></tr>`).join('')}</tbody></table></div>`
      : '<p class="vacio">No hay acciones programadas. Se crean al registrar una comunicación con próxima fecha.</p>';
  }
  function vAgenda() {
    const ps = proyectos(), con = new Set(segsVivos().map(s => s.proyectoId)), sin = ps.filter(p => abierto(p) && !con.has(p.id)).sort((a, b) => vencido(b) - vencido(a) || b.anio - a.anio);
    return `<h1>Agenda</h1><section><h2>Próximas acciones</h2>${tablaAgenda(Core.agenda(ps, estado, hoy()))}</section><section><h2>${plural(sin.length, 'proyecto abierto', 'proyectos abiertos')} sin ninguna comunicación</h2>${tablaProyectos(sin)}</section>`;
  }

  function vNuevo() {
    return `<p><a href="#proyectos">← Proyectos</a></p><h1>Agregar proyecto</h1><section><form id="f-nuevo" class="form">
    <label>Código <input name="codigo" maxlength="30" required></label><label>Concurso <input name="concurso" list="l-con" maxlength="120" required></label><datalist id="l-con">${Core.porConcurso(proyectos()).map(c => `<option value="${esc(c.concurso)}">`).join('')}</datalist>
    <label>Año <input name="anio" type="number" min="2013" max="2100" value="${new Date().getFullYear()}" required></label><label>Tipo <select name="tipo">${opciones(TIPOS_PROY)}</select></label>
    <label class="ancho">Título <textarea name="titulo" maxlength="600" required></textarea></label><label>Tesistas <input name="tesistas" maxlength="300"></label><label>Asesor(a) <input name="asesor" maxlength="200"></label>
    <label>Estado <select name="estado">${opciones(ORDEN, 'Vigente')}</select></label><label>Gestor de cierre <select name="gestor">${opciones(listaGestores(), '', 'Sin asignar')}</select></label><label>Vencimiento <input type="date" name="fin"></label>
    <label>Presupuesto aprobado (S/) <input type="number" name="presAprobado" min="0" step="0.01"></label><label class="ancho">Resolución de ganadores <input name="resGanadores" maxlength="300"></label>
    <div class="ancho"><button class="pri">Agregar proyecto</button></div></form></section>`;
  }

  function panelNube() {
    const n = Compartir.info, pasos = '<ol class="sub"><li>Entre a OneDrive en esta computadora con la cuenta compartida.</li><li>Pulse el botón y elija la carpeta del VRI dentro de OneDrive. Todos deben elegir la misma.</li><li>Si el navegador pregunta, permita guardar cambios.</li></ol>';
    if (!Compartir.soportado) return '<p class="nota">Este navegador no puede conectarse a la carpeta de OneDrive (Brave, Firefox y los celulares no lo permiten). Abra esta misma página en <b>Edge o Chrome, en una computadora</b>. Mientras tanto, lo que registre queda solo aquí: comparta con el respaldo de abajo.</p>';
    if (n.fase === 'sin') return `<section><h2>Carpeta compartida de OneDrive</h2><p class="sub">Sin conectar, lo que registre queda <b>solo en este navegador</b>.</p>${pasos}<button class="pri" data-ac="carpeta">Elegir carpeta</button></section>`;
    return `<section><h2>Carpeta compartida: ${esc(n.carpeta)}</h2><p class="sub">${n.fase === 'bien' ? `Al día${n.hora ? ' · ' + esc(n.hora.toLocaleTimeString('es-PE')) : ''} · ${plural(n.equipos, 'equipo comparte', 'equipos comparten')} esta carpeta. Los cambios de los demás aparecen solos, en cuanto OneDrive los sincroniza.` : n.fase === 'permiso' ? 'El navegador necesita su permiso para volver a usar la carpeta.' : esc(n.error)}</p>
    ${n.problemas.length ? `<p class="error">Archivos sin leer: ${esc(n.problemas.join('; '))}.</p>` : ''}<div class="acc">${n.fase === 'permiso' ? '<button class="pri" data-ac="reconectar">Reconectar</button>' : '<button data-ac="sincronizar">Actualizar ahora</button>'}<button class="lig" data-ac="carpeta">Cambiar carpeta</button><button class="lig peligro" data-ac="desconectar">Desconectar</button></div></section>`;
  }
  const NUBE = { sin: 'Conectar OneDrive', permiso: 'Reconectar OneDrive', bien: 'OneDrive al día', error: 'OneDrive: revisar' };
  function pintarNube() {
    const b = $('#nube'), n = Compartir.info; b.hidden = false;
    if (!Compartir.soportado) { b.dataset.fase = 'error'; b.textContent = 'OneDrive: abra en Edge o Chrome'; return; }
    b.dataset.fase = n.fase === 'bien' && n.problemas.length ? 'error' : n.fase;
    b.textContent = NUBE[b.dataset.fase]; b.title = n.hora ? 'Última revisión: ' + n.hora.toLocaleTimeString('es-PE') : '';
  }
  function vRespaldo() {
    return `<h1>Compartir</h1>${panelNube()}
    <div class="dos"><section><h2>Descargar respaldo</h2><p class="sub">${ultimoRespaldo ? 'Último respaldo: ' + esc(new Date(ultimoRespaldo).toLocaleString('es-PE')) : 'Aún no se ha descargado ninguno en este equipo.'}</p><label class="casilla"><input type="checkbox" id="con-tel"> Incluir datos personales (celular, DNI, domicilio)</label><p style="margin-top:.8rem"><button class="pri" data-ac="respaldar">Descargar respaldo</button></p></section>
    <section><h2>Importar</h2><p class="sub">Acepta un respaldo o el archivo contactos.json. Si la carpeta está conectada, pasa a todos los equipos. Se combina con lo que ya hay: queda el dato más reciente y no se duplica.</p><label>Archivo <input type="file" id="importar" accept=".json,application/json"></label><p class="error" role="alert" id="e-importar"></p></section>
    <section><h2>Gestores</h2><p class="sub">${esc(listaGestores().join(' · '))}</p><form id="f-gestor" class="acc"><input name="nombre" placeholder="Nombre completo" aria-label="Nombre del gestor" maxlength="120" required style="flex:1"><button>Agregar gestor</button></form></section>
    <section><h2>Este equipo</h2><p class="sub">${plural(segsVivos().length, 'comunicación', 'comunicaciones')} · ${plural(Object.keys(estado.cambios).length, 'proyecto con cambios', 'proyectos con cambios')} · ${plural(conContacto(), 'proyecto con contacto', 'proyectos con contacto')}</p></section></div>`;
  }
  const noExiste = () => '<h1>No encontrado</h1><p><a href="#panel">Volver al panel</a></p>';

  /* ---------- Navegación ---------- */
  const NAV = [['panel', 'Panel', vPanel], ['concursos', 'Concursos', vConcursos], ['proyectos', 'Proyectos', vProyectos], ['agenda', 'Agenda', vAgenda], ['respaldo', 'Compartir', vRespaldo]];
  const PADRE = { concurso: 'concursos', proyecto: 'proyectos', nuevo: 'proyectos' };
  // ¿El usuario cambió este campo desde que se mostró?
  function tocado(e) {
    if (e.type === 'file') return e.files.length > 0;
    if (e.tagName === 'SELECT') return e.value !== ([...e.options].find(o => o.defaultSelected) || e.options[0])?.value;
    return 'defaultValue' in e && e.value !== e.defaultValue;
  }
  // Llegaron cambios de otro equipo: se muestran sin perder lo que se está escribiendo.
  function refrescar() {
    const r = location.hash.slice(1).split('/')[0];
    if (r === 'nuevo') return;
    if (r === 'proyectos') pintarLista(); else if (r === 'concursos') pintarConcursos(); else pintar(true);
  }
  // `enviado`: formulario ya guardado. Los demás conservan lo que se estaba escribiendo.
  function pintar(conservar, enviado) {
    pintado = foto();
    const previos = conservar ? ['f-seg', 'f-estado', 'f-tel', 'f-gestor'].filter(i => i !== enviado).map(i => $('#' + i)).filter(f => f && [...f.elements].some(tocado)) : [];
    const activo = document.activeElement;
    const [r, resto = ''] = location.hash.slice(1).split(/\/(.*)/s); let arg = '';
    try { arg = decodeURIComponent(resto); } catch { /* dirección mal escrita */ }
    const vistas = { ...Object.fromEntries(NAV.map(n => [n[0], n[2]])), concurso: vConcurso, proyecto: vProyecto, nuevo: vNuevo };
    const ruta = Object.hasOwn(vistas, r) ? r : 'panel', y = scrollY;
    $('nav').innerHTML = NAV.map(([k, t]) => `<a href="#${k}"${(PADRE[ruta] || ruta) === k ? ' aria-current="page"' : ''}>${t}</a>`).join('');
    $('#quien').innerHTML = opciones(listaGestores(), quien, 'Elija su nombre');
    $('#vista').innerHTML = vistas[ruta](arg); $('#tip').hidden = true;
    for (const f of previos) { const n = $('#' + f.id); if (n?.dataset.id === f.dataset.id) { n.replaceWith(f); const d = f.closest('details'); if (d) d.open = true; } }
    if (previos.some(f => f.contains(activo))) activo.focus({ preventScroll: true });
    if (ruta === 'proyectos') pintarLista();
    if (ruta === 'concursos') pintarConcursos();
    if (conservar) scrollTo(0, y); else { scrollTo(0, 0); $('#vista').focus({ preventScroll: true }); }
  }
  const exigirQuien = f => { if (quien) return true; $('.error', f).textContent = 'Primero elija su nombre en «Registro como», arriba.'; $('#quien').focus(); return false; };

  /* ---------- Acciones ---------- */
  const valores = f => Object.fromEntries([...new FormData(f)].filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, v.trim()]));
  const ENVIOS = {
    async 'f-seg'(f) {
      if (!exigirQuien(f)) return;
      const arch = [...f.archivos.files], mala = arch.find(a => !MIME[a.type] || a.size > MAX);
      if (mala) return void ($('.error', f).textContent = `«${mala.name}» no se puede adjuntar: solo PDF, PNG, JPG o WebP de hasta 5 MB.`);
      const adjuntos = [];
      for (const a of arch) { const id = nuevoId('a-'); await Almacen.ponerArchivo({ id, nombre: a.name, tipo: a.type, datos: await a.arrayBuffer() }); adjuntos.push({ id, nombre: a.name, tipo: a.type, tam: a.size }); }
      const { archivos, ...v } = valores(f);
      await guardar(Core.guardarSeguimiento(estado, { id: nuevoId('s-'), proyectoId: f.dataset.id, ...v, gestor: quien, adjuntos, t: ahora(), eliminado: false }));
      pintar(true, f.id); avisar('Comunicación guardada');
    },
    async 'f-estado'(f) {
      if (!exigirQuien(f)) return;
      const p = proyectos().find(x => x.id === f.dataset.id), v = valores(f), c = {};
      v.presEjecutado = v.presEjecutado === '' ? null : Number(v.presEjecutado);
      // Solo lo que cambió esta persona: lo demás pudo actualizarlo otro gestor entretanto.
      for (const k in v) if (!tocado(f.elements[k])) v[k] = p[k] ?? (k === 'presEjecutado' ? null : '');
      if (v.estado === 'Cerrado' && (!/\d/.test(v.resCierre) || !v.gestor)) return void ($('.error', f).textContent = 'Para cerrar indique el número de resolución y el gestor. Si aún no sale la resolución, elija «Falta resolución».');
      // El detalle era del estado anterior; se limpia salvo que alguien lo haya escrito o cambiado entretanto.
      const det = f.elements.detalleEstado;
      if (v.estado !== p.estado && !tocado(det) && det.defaultValue === p.detalleEstado) v.detalleEstado = '';
      for (const k in v) if (v[k] !== (p[k] ?? '') && !(v[k] == null && p[k] == null)) c[k] = v[k];
      if (!Object.keys(c).length) return avisar('No hay cambios que guardar');
      await guardar(Core.cambiar(estado, p.id, c, quien, ahora())); pintar(true, f.id); avisar('Cambios guardados');
    },
    async 'f-tel'(f) { await guardarContacto(f.dataset.id, nuevoId('c-'), { ...valores(f), eliminado: false }); pintar(true, f.id); avisar('Contacto agregado'); },
    async 'f-nuevo'(f) {
      const v = valores(f), id = nuevoId('n-');
      await guardar(Core.agregarProyecto(estado, { id, escuela: '', linea: '', responsable: '', detalleEstado: '', contrato: '', resCierre: '', fechaCierre: '', informeCierre: '', inicio: '', pilar: '', repositorio: '', sgi: '', observaciones: '', antecedentes: [], fuente: 'Registrado en el sistema', presEjecutado: null, ...v, anio: Number(v.anio), presAprobado: v.presAprobado === '' ? null : Number(v.presAprobado) }, ahora()));
      location.hash = 'proyecto/' + id; avisar('Proyecto agregado');
    },
    async 'f-gestor'(f) { await agregarGestores([valores(f).nombre]); pintar(true); avisar('Gestor agregado'); }
  };
  const ACCIONES = {
    async carpeta() {
      avisar('Elija la carpeta en la ventana que se abrió. Si no la ve, búsquela detrás del navegador.');
      try { await Compartir.elegir(); avisar(Compartir.info.fase === 'bien' ? 'Carpeta conectada: ' + Compartir.info.carpeta : 'Falta permitir el acceso: pulse «Reconectar OneDrive».'); }
      catch (e) { if (e.name !== 'AbortError') throw e; avisar('No se conectó ninguna carpeta. Pulse otra vez «Conectar OneDrive» para intentarlo.'); }
    },
    reconectar: () => Compartir.activar(true), sincronizar: () => Compartir.sincronizar(),
    async desconectar() { if (confirm('¿Dejar de usar la carpeta compartida en este equipo? No se borra nada.')) await Compartir.desconectar(); },
    limpiarCon() { filtroCon = {}; pintar(true); },
    abrirCon() { desplegados = new Set(proyectos().map(claveCon)); pintarConcursos(); }, cerrarCon() { desplegados = new Set(); pintarConcursos(); },
    limpiar() { filtro = {}; pintar(true); },
    csv() {
      const cols = [['codigo', 'Código'], ['concurso', 'Concurso'], ['anio', 'Año'], ['tipo', 'Tipo'], ['titulo', 'Proyecto'], ['tesistas', 'Tesistas'], ['asesor', 'Asesor'], ['responsable', 'Responsable'], ['estado', 'Estado'], ['detalleEstado', 'Detalle'], ['adenda', 'Adenda'], ['ampliacion', 'Ampliación'], ['gestor', 'Gestor de cierre'], ['resCierre', 'Resolución de cierre'], ['fechaCierre', 'Fecha de cierre'], ['fin', 'Vencimiento'], ['presAprobado', 'Aprobado S/'], ['presEjecutado', 'Ejecutado S/'], ['nSeg', 'Comunicaciones'], ['ultima', 'Última comunicación']].map(([k, t]) => ({ k, t }));
      descargar(`proyectos-${hoy()}.csv`, Core.aCSV(filtrados().map(p => { const s = Core.seguimientosDe(estado, p.id); return { ...p, nSeg: s.length, ultima: s[0] ? `${s[0].fecha} ${s[0].tipo}: ${s[0].detalle}` : '' }; }), cols), 'text/csv;charset=utf-8');
    },
    async archivo(b) {
      let a = await Almacen.leerArchivo(b.dataset.id);
      const ref = segsVivos().flatMap(s => s.adjuntos).find(x => x.id === b.dataset.id);
      if (!a && ref) { const datos = await Compartir.evidencia(ref); if (datos && datos.byteLength <= MAX) a = { nombre: ref.nombre, tipo: ref.tipo, datos }; }
      if (!a || !Object.hasOwn(MIME, a.tipo)) return avisar('La evidencia todavía no llega a este equipo. Espere a que OneDrive termine de sincronizar.');
      descargar(a.nombre, a.datos, a.tipo);
    },
    async 'borrar-seg'(b) { if (!confirm('¿Eliminar esta comunicación del historial?')) return; await guardar(Core.eliminarSeguimiento(estado, b.dataset.id, ahora())); pintar(true); avisar('Comunicación eliminada'); },
    async 'borrar-tel'(b) { if (!confirm('¿Quitar este contacto?')) return; const { id, clave } = b.dataset; await guardarContacto(id, clave, { rol: '', nombre: '', tel: '', dni: '', dir: '', eliminado: true }); pintar(true); },
    async respaldar() {
      const archivos = []; let faltan = 0;
      for (const { id, nombre, tipo, tam } of segsVivos().flatMap(s => s.adjuntos)) {
        const datos = (await Almacen.leerArchivo(id))?.datos || await Compartir.evidencia({ id, tipo, tam });
        if (datos) archivos.push({ id, nombre, tipo, b64: aB64(datos) }); else faltan++;
      }
      const r = { app: 'seguimiento-vri', clase: 'respaldo', fecha: ahora(), estado, gestores, archivos };
      if ($('#con-tel').checked) r.contactos = contactos;
      descargar(`respaldo-vri-${hoy()}.json`, JSON.stringify(r), 'application/json');
      ultimoRespaldo = r.fecha; await Almacen.poner('ultimoRespaldo', ultimoRespaldo); pintar(true);
      if (faltan) avisar(`Respaldo descargado, pero sin ${plural(faltan, 'evidencia que todavía no llega', 'evidencias que todavía no llegan')} a este equipo.`);
    }
  };

  const ID = /^[A-Za-z0-9_-]{1,80}$/;
  const limite = () => new Date(Date.now() + 864e5).toISOString();
  function revisar(x) {
    if (x?.app !== 'seguimiento-vri') throw Error('No es un archivo de este sistema.');
    if (!['respaldo', 'contactos'].includes(x.clase)) throw Error('Tipo de archivo no reconocido.');
    // Primero se revisa todo; recién después se guarda, en una sola transacción.
    const archivos = [], cambios = {};
    if (x.clase === 'respaldo') {
      const v = Core.validarRespaldo(x.estado, limite());
      if (!v.ok) throw Error(v.error + '.');
      for (const a of Array.isArray(x.archivos) ? x.archivos : []) {
        let datos; try { datos = dB64(a.b64).buffer; } catch { throw Error('Una evidencia está dañada.'); }
        if (!ID.test(a.id) || !Object.hasOwn(MIME, a.tipo) || datos.byteLength > MAX) throw Error('Una evidencia no es válida.');
        archivos.push({ id: a.id, nombre: String(a.nombre).slice(0, 200), tipo: a.tipo, datos });
      }
      cambios.estado = previo => Core.fusionar(previo || estado, x.estado);
      const gs = (Array.isArray(x.gestores) ? x.gestores : []).filter(g => typeof g === 'string').map(g => g.slice(0, 120));
      cambios.gestores = previo => unicos([...(previo || []), ...gs]);
    }
    if (x.contactos) {
      const l = Core.limpiarContactos(x.contactos, limite());
      cambios.contactos = previo => Core.fusionarContactos(Core.limpiarContactos(previo), l);
    }
    return { archivos, cambios };
  }
  async function importar(archivo) {
    const { archivos, cambios } = revisar(JSON.parse(await archivo.text()));
    await Almacen.importar(archivos, cambios); await releer(); Compartir.avisar();
  }
  // Lo que la carpeta compartida necesita de la aplicación.
  const puente = {
    async recibir(lista) {
      const problemas = [];
      for (const { nombre, datos } of lista) try {
        const { archivos, cambios } = revisar(datos); await Almacen.importar(archivos, cambios);
      } catch (e) { problemas.push(`${nombre}: ${e.message}`); }
      await releer(); if (foto() !== pintado) refrescar();
      return problemas;
    },
    async paquete(equipo) {
      await releer();
      return { paquete: { app: 'seguimiento-vri', clase: 'respaldo', equipo, estado, gestores, contactos }, adjuntos: segsVivos().flatMap(s => s.adjuntos).filter(a => ID.test(a.id) && Object.hasOwn(MIME, a.tipo)) };
    },
    cambio() { pintarNube(); if (location.hash === '#respaldo') { const m = $('#con-tel')?.checked; pintar(true); $('#con-tel').checked = !!m; } }
  };

  /* ---------- Eventos ---------- */
  const fallo = e => { console.error(e); avisar(e?.name === 'QuotaExceededError' ? 'No queda espacio en este navegador. Descargue un respaldo.' : 'No se pudo completar: ' + (e?.message || e)); };
  document.addEventListener('submit', async e => {
    e.preventDefault(); const f = e.target, h = ENVIOS[f.id]; if (!h) return;
    const b = $('button:not([type=button])', f), err = $('.error', f); if (err) err.textContent = ''; b.disabled = true;
    try { if (f.id !== 'f-acceso') await releer(); await h(f); } catch (x) { fallo(x); } finally { b.disabled = false; }
  });
  document.addEventListener('click', async e => {
    const k = e.target.closest('[data-estado],[data-gestor],[data-plazo],[data-denom]');
    if (k) {
      if (k.dataset.denom) { filtroCon = { tipo: k.dataset.denom }; return; }
      filtro = { ...k.dataset }; if (location.hash === '#proyectos') pintar(); return; }
    const b = e.target.closest('[data-ac]'); if (b) try { await releer(); await ACCIONES[b.dataset.ac](b); } catch (x) { fallo(x); }
  });
  const filtrar = e => { const f = e.target.closest('#f-filtro'); if (f) { filtro = valores(f); pintarLista(); }
    const c = e.target.closest('#f-con'); if (c) { filtroCon = valores(c); pintarConcursos(); } };
  document.addEventListener('input', filtrar);
  document.addEventListener('change', async e => {
    if (e.target.dataset.rap) { const s = e.target; try { if (await cambioRapido(s)) { if (location.hash === '#concursos') pintarConcursos(); else pintar(true); } else s.value = s.dataset.v; } catch (x) { s.value = s.dataset.v; fallo(x); } }
    if (e.target.id === 'anio-logros') { anioLogros = Number(e.target.value); pintar(true); }
    if (e.target.id === 'quien') { quien = e.target.value; await Almacen.poner('quien', quien); }
    if (e.target.id === 'importar' && e.target.files[0]) try { await importar(e.target.files[0]); pintar(true); avisar('Importado correctamente'); } catch (x) { $('#e-importar').textContent = 'No se importó: ' + x.message; }
  });
  document.addEventListener('toggle', e => { const d = e.target; if (!d.matches?.('.grupo') || !d.isConnected || !desplegados) return; if (d.open) desplegados.add(d.dataset.k); else desplegados.delete(d.dataset.k); }, true);
  document.addEventListener('pointermove', e => {
    const m = e.target.closest?.('[data-tip]'), t = $('#tip'); t.hidden = !m; if (!m) return;
    t.textContent = m.dataset.tip; t.style.left = Math.max(4, Math.min(e.clientX + 12, innerWidth - t.offsetWidth - 8)) + 'px'; t.style.top = Math.max(4, e.clientY - t.offsetHeight - 10) + 'px';
  });
  addEventListener('hashchange', () => { if (!$('#app').hidden) pintar(); });
  $('#nube').addEventListener('click', () => {
    const { fase } = Compartir.info;
    if (Compartir.soportado && fase === 'sin') ACCIONES.carpeta().catch(fallo);
    else if (fase === 'permiso') Compartir.activar(true).catch(fallo);
    location.hash = 'respaldo';
  });
  $('#salir').addEventListener('click', () => { Sesion.salir(); location.reload(); });

  /* ---------- Inicio ---------- */
  async function iniciar(datos, pedir) {
    base = datos;
    await releer();
    quien = await Almacen.leer('quien') || ''; ultimoRespaldo = await Almacen.leer('ultimoRespaldo') || '';
    navigator.storage?.persist?.();
    $('#acceso').hidden = true; $('#app').hidden = false; pintar(); pintarNube();
    if (Compartir.soportado) await Compartir.iniciar(puente, pedir);
  }
  ENVIOS['f-acceso'] = async f => {
    let d; try { d = await Sesion.entrar(f.usuario.value, f.clave.value); } catch { return void ($('.error', f).textContent = 'Usuario o contraseña incorrectos.'); }
    f.reset(); await iniciar(d, true);
  };
  (async () => { const d = await Sesion.retomar(); if (d) await iniciar(d); else { $('#acceso').hidden = false; $('#f-acceso [name=usuario]').focus(); } })().catch(fallo);
})();
