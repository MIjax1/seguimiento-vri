/* Sesión (descifrado de datos) y guardado local en IndexedDB. */
(() => {
  const dB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const aB64 = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s); };
  const SES = 'vri-sesion';

  async function abrir(cruda) {
    const D = window.DATOS;
    const llave = await crypto.subtle.importKey('raw', cruda, 'AES-GCM', false, ['decrypt']);
    const t = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dB64(D.iv) }, llave, dB64(D.cifrado));
    return JSON.parse(new TextDecoder().decode(t));
  }
  const Sesion = {
    // La contraseña no está en el código: solo es válida si descifra los datos.
    async entrar(usuario, clave) {
      const D = window.DATOS;
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(usuario.trim().toLowerCase() + '\n' + clave), 'PBKDF2', false, ['deriveBits']);
      const cruda = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: dB64(D.sal), iterations: D.iter }, base, 256);
      const datos = await abrir(cruda);
      sessionStorage.setItem(SES, aB64(cruda));
      return datos;
    },
    async retomar() {
      const s = sessionStorage.getItem(SES);
      if (!s) return null;
      try { return await abrir(dB64(s)); } catch { sessionStorage.removeItem(SES); return null; }
    },
    salir() { sessionStorage.removeItem(SES); }
  };

  const espera = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
  let bd;
  async function base() {
    if (bd) return bd;
    const r = indexedDB.open('seguimiento-vri', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('archivos', { keyPath: 'id' }); };
    return bd = await espera(r);
  }
  async function tx(almacen, modo, f) {
    const t = (await base()).transaction(almacen, modo), fin = new Promise((ok, mal) => { t.oncomplete = ok; t.onerror = t.onabort = () => mal(t.error); });
    fin.catch(() => {});
    let v;
    try { v = await f(typeof almacen === 'string' ? t.objectStore(almacen) : null, t); } catch (e) { try { t.abort(); } catch { /* ya terminó */ } throw e; }
    await fin; return v;
  }
  const Almacen = {
    leer: k => tx('kv', 'readonly', s => espera(s.get(k))),
    poner: (k, v) => tx('kv', 'readwrite', s => espera(s.put(v, k))),
    // Todo o nada: si algo falla, no queda una importación a medias.
    importar: (archivos, cambios) => tx(['kv', 'archivos'], 'readwrite', async (s, t) => {
      const kv = t.objectStore('kv'), ar = t.objectStore('archivos');
      for (const a of archivos) if (!await espera(ar.get(a.id))) await espera(ar.put(a));
      for (const [k, f] of Object.entries(cambios)) await espera(kv.put(f(await espera(kv.get(k))), k));
    }),
    // Lee, combina y guarda en una sola transacción: dos pestañas abiertas no se pisan.
    combinar: (k, v, f) => tx('kv', 'readwrite', async s => { const previo = await espera(s.get(k)), n = f(previo, v); await espera(s.put(n, k)); return n; }),
    ponerArchivo: a => tx('archivos', 'readwrite', s => espera(s.put(a))),
    leerArchivo: id => tx('archivos', 'readonly', s => espera(s.get(id))),
    archivos: () => tx('archivos', 'readonly', s => espera(s.getAll()))
  };
  Object.assign(window, { Sesion, Almacen, aB64, dB64 });
})();
