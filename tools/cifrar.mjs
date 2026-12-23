// Cifra privado/proyectos.json -> datos/proyectos.js (lo único que se publica).
// Uso:  node tools/cifrar.mjs     (pide usuario y contraseña; también acepta VRI_USUARIO y VRI_CLAVE)
import { readFile, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { webcrypto as c } from 'node:crypto';

const raiz = new URL('../', import.meta.url);
let { VRI_USUARIO: u, VRI_CLAVE: k } = process.env;
if (!u || !k) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  u = await rl.question('Usuario: '); k = await rl.question('Contraseña: '); rl.close();
}
const texto = JSON.stringify(JSON.parse(await readFile(new URL('privado/proyectos.json', raiz), 'utf8')));
const iter = 600000, sal = c.getRandomValues(new Uint8Array(16)), iv = c.getRandomValues(new Uint8Array(12));
const base = await c.subtle.importKey('raw', new TextEncoder().encode(u.trim().toLowerCase() + '\n' + k), 'PBKDF2', false, ['deriveKey']);
const llave = await c.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: sal, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
const cif = await c.subtle.encrypt({ name: 'AES-GCM', iv }, llave, new TextEncoder().encode(texto));
const b = x => Buffer.from(x).toString('base64');
await writeFile(new URL('datos/proyectos.js', raiz), `window.DATOS=${JSON.stringify({ iter, sal: b(sal), iv: b(iv), cifrado: b(cif), generado: new Date().toISOString().slice(0, 10) })};\n`);
console.log('Listo: datos/proyectos.js');
