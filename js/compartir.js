/* Carpeta compartida (OneDrive sincronizado en la PC).
   Cada equipo escribe SOLO su archivo seguimiento-<equipo>.json y lee los de todos: así nunca se pisan.
   Las evidencias van a la subcarpeta evidencias/ y no cambian una vez escritas. */
(() => {
  const EXT = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
  const RW = { mode: 'readwrite' };
  // fase: sin (no conectada) · permiso (falta autorizar) · bien · error
  const info = { fase: 'sin', carpeta: '', hora: null, equipos: 0, problemas: [], error: '' };
  let app, dir = null, equipo = '', escrito = '', vistos = new Map(), subidas = new Set(), reloj, pronto;

  const nombreEv = a => `${a.id}.${EXT[a.tipo]}`;
  async function escribir(d, nombre, contenido) {
    const w = await (await d.getFileHandle(nombre, { create: true })).createWritable();
    try { await w.write(contenido); } catch (e) { await w.abort().catch(() => {}); throw e; }
    await w.close();
  }

  function usar(d) { dir = d; escrito = ''; subidas = new Set(); vistos = new Map(); info.carpeta = d?.name || ''; }
  const enTurno = f => navigator.locks.request('vri-carpeta', f); // una sola pestaña a la vez

  async function ronda() {
    // Otra pestaña pudo desconectar o cambiar la carpeta.
    const vigente = await Almacen.leer('carpeta');
    if (!vigente) { usar(null); Object.assign(info, { fase: 'sin', problemas: [], error: '' }); return; }
    if (!await vigente.isSameEntry(dir)) usar(vigente);
    const nuevos = [], problemas = []; let equipos = 0;
    for await (const h of dir.values()) {
      if (h.kind !== 'file' || !/^(seguimiento-.*|contactos)\.json$/i.test(h.name)) continue;
      if (/^seg/i.test(h.name)) equipos++;
      try {
        const f = await h.getFile(), sello = f.lastModified + '-' + f.size;
        if (vistos.get(h.name) !== sello) nuevos.push({ nombre: h.name, sello, datos: JSON.parse(await f.text()) });
      } catch { problemas.push(`${h.name}: OneDrive aún lo está descargando o está dañado`); }
    }
    for (const r of await app.recibir(nuevos)) problemas.push(r);
    const malos = new Set(problemas.map(p => p.split(':')[0]));
    for (const n of nuevos) if (!malos.has(n.nombre)) vistos.set(n.nombre, n.sello);

    // Primero las evidencias y después el registro que las menciona.
    const { paquete, adjuntos } = await app.paquete(equipo);
    const faltan = adjuntos.filter(a => !subidas.has(a.id));
    if (faltan.length) {
      const ev = await dir.getDirectoryHandle('evidencias', { create: true });
      for (const a of faltan) {
        // El nombre no basta: una escritura interrumpida deja un archivo incompleto.
        const tam = await ev.getFileHandle(nombreEv(a)).then(h => h.getFile()).then(f => f.size, () => -1);
        const local = tam === a.tam ? null : await Almacen.leerArchivo(a.id);
        if (local) await escribir(ev, nombreEv(a), local.datos);
        if (local || tam === a.tam) subidas.add(a.id);
      }
    }
    const texto = JSON.stringify(paquete);
    if (texto !== escrito) { await escribir(dir, `seguimiento-${equipo}.json`, texto); escrito = texto; }
    Object.assign(info, { fase: 'bien', hora: new Date(), equipos: Math.max(1, equipos), problemas, error: '' });
  }

  async function sincronizar() {
    if (!dir || info.fase === 'permiso') return;
    try {
      await enTurno(ronda);
    } catch (e) {
      console.warn(e);
      if (e.name === 'NotAllowedError') info.fase = 'permiso';
      else Object.assign(info, { fase: 'error', error: e.name === 'NotFoundError' ? 'No se encuentra la carpeta. ¿Se movió o cambió de nombre?' : e.message });
    }
    app.cambio();
  }

  async function activar(pedir) {
    if (!dir) return;
    info.carpeta = dir.name;
    const ok = await dir.queryPermission(RW) === 'granted' || pedir && await dir.requestPermission(RW).catch(() => '') === 'granted';
    info.fase = ok ? 'bien' : 'permiso';
    if (ok) await sincronizar(); else app.cambio();
  }

  window.Compartir = {
    info, soportado: typeof showDirectoryPicker === 'function', sincronizar, activar,
    async iniciar(a, pedir) {
      app = a;
      equipo = await Almacen.combinar('equipo', null, e => e || crypto.randomUUID().slice(0, 13));
      dir = await Almacen.leer('carpeta') || null;
      clearInterval(reloj); reloj = setInterval(() => { if (!document.hidden) sincronizar(); }, 20000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
      await activar(pedir);
    },
    async elegir() {
      const d = await showDirectoryPicker({ id: 'vri', ...RW });
      await enTurno(async () => { await Almacen.poner('carpeta', d); usar(d); });
      await activar(true);
    },
    async desconectar() { await enTurno(async () => { await Almacen.poner('carpeta', null); usar(null); }); Object.assign(info, { fase: 'sin', problemas: [], error: '' }); app.cambio(); },
    avisar() { clearTimeout(pronto); pronto = setTimeout(sincronizar, 800); },
    async evidencia(a) {
      if (!dir || info.fase !== 'bien' || !EXT[a.tipo]) return null;
      try {
        const f = await (await (await dir.getDirectoryHandle('evidencias')).getFileHandle(nombreEv(a))).getFile();
        return f.size === a.tam ? await f.arrayBuffer() : null;
      } catch { return null; }
    }
  };
})();
