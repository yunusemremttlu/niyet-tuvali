// Kalıcılık ve yerel oturum. Her kullanıcının tuvali ayrı anahtar altında durur.
import { validateWidget, validDate } from './schema.js';
import { resolve } from './layout.js';

const P = 'niyet:v1:';
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(P + k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };

export const normalize = name => name.trim().toLocaleLowerCase('tr');
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
async function hash(password, salt) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 200_000 }, key, 256));
}

export async function register(name, password) {
  const id = normalize(name), users = read('users', {});
  if (id.length < 2 || id.length > 30) throw new Error('Kullanıcı adı 2–30 karakter olmalı.');
  if (password.length < 4) throw new Error('Parola en az 4 karakter olmalı.');
  if (Object.hasOwn(users, id)) throw new Error('Bu kullanıcı adı bu tarayıcıda zaten var. Giriş yapmayı dene.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  const user = { name: name.trim(), salt, hash: await hash(password, salt) };
  if (!write('users', { ...users, [id]: user })) throw new Error('Tarayıcı depolamasına yazılamadı. Gizli pencere ya da dolu depolama buna yol açabilir.');
  write('session', id);
  return { id, name: user.name };
}
export async function login(name, password) {
  const id = normalize(name), users = read('users', {});
  const user = Object.hasOwn(users, id) ? users[id] : null;
  if (!user || (await hash(password, user.salt)) !== user.hash) throw new Error('Kullanıcı adı ya da parola yanlış.');
  write('session', id);
  return { id, name: user.name };
}
export function session() {
  const id = read('session', null), users = read('users', {});
  return typeof id === 'string' && Object.hasOwn(users, id) ? { id, name: users[id].name } : null;
}
export const logout = () => { try { localStorage.removeItem(P + 'session'); } catch { /* yoksay */ } };

export function loadCanvas(userId) {
  const raw = read('canvas:' + userId, []);
  const out = [];
  for (const w of Array.isArray(raw) ? raw : []) {
    try {
      const spec = validateWidget(w.spec);
      if (typeof w.id !== 'string' || spec.x === undefined || spec.y === undefined) continue;
      out.push({ id: w.id, spec, history: Array.isArray(w.history) ? w.history : [] });
    } catch { /* bozuk kayıt atlanır, geri kalan tuval açılır */ }
  }
  return resolve(out);
}
export const saveCanvas = (userId, widgets) => write('canvas:' + userId, widgets);

export const getSettings = () => ({ engine: 'auto', provider: 'openrouter', key: '', model: '', ...read('settings', {}) });
export const setSettings = s => write('settings', s);

export const localNow = (d = new Date()) => {
  const p = n => String(n).padStart(2, '0');
  const s = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  return validDate(s) ? s : '';
};
export const hasUsers = () => Object.keys(read('users', {})).length > 0;
