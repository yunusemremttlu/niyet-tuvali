import { h } from './dom.js';
import { CATALOG, COLUMNS, LIMITS } from './schema.js';
import { findSpot, resolve } from './layout.js';
import { renderBody, forgetRuntime } from './widgets.js';
import { currentEngine, decide, detectProxy, explain } from './engine.js';
import { DEFAULT_MODELS, priceOf } from './llm.js';
import * as store from './store.js';

const $ = sel => document.querySelector(sel);
const state = { user: null, widgets: [], pending: null, focusId: null, previous: null, busy: false, last: null, usage: null };
let grid = null, cleanups = [], building = false, epoch = 0;

const isNarrow = () => innerWidth < 760;
const view = () => state.pending?.widgets ?? state.widgets;
const save = () => { if (!store.saveCanvas(state.user.id, state.widgets)) toast('Tarayıcı depolamasına yazılamadı. Son değişiklik yenileyince kaybolabilir.'); };

/* ---------- Tuval ---------- */

function draw() {
  building = true;
  cleanups.forEach(f => f()); cleanups = [];
  const narrow = isNarrow();
  if (grid) grid.destroy(false);
  const host = $('#grid');
  host.replaceChildren();
  host.className = 'grid-stack';
  host.removeAttribute('style');
  grid = window.GridStack.init({
    column: narrow ? 1 : COLUMNS, cellHeight: 92, margin: 7, float: !narrow, animate: false,
    handle: '.card-head', disableResize: narrow, disableDrag: narrow,
    resizable: { handles: 'se,e,s' }, draggable: { handle: '.card-head', cancel: 'button' }, alwaysShowResizeHandle: 'mobile',
  }, host);
  const items = [...view()].sort((a, b) => a.spec.y - b.spec.y || a.spec.x - b.spec.x);
  let y = 0;
  for (const w of items) {
    const { spec } = w;
    const el = h('div', { class: 'grid-stack-item', 'gs-id': w.id }, h('div', { class: 'grid-stack-item-content' }, card(w)));
    host.append(el);
    const pos = narrow ? { x: 0, y, w: 1, h: Math.max(spec.h, 2) } : { x: spec.x, y: spec.y, w: spec.w, h: spec.h };
    y += pos.h;
    grid.makeWidget(el, { id: w.id, ...pos, minW: narrow ? 1 : LIMITS.w[0], minH: LIMITS.h[0], maxH: LIMITS.h[1] });
  }
  grid.on('change', onLayout);
  building = false;
  document.body.classList.toggle('empty', state.widgets.length === 0 && !state.pending);
  drawDock();
}

function onLayout(_e, nodes) {
  if (building || isNarrow() || !nodes) return;
  for (const n of nodes) {
    const pos = { x: n.x, y: n.y, w: n.w, h: n.h };
    const target = view().find(w => w.id === n.id);
    if (target) Object.assign(target.spec, pos);
  }
  if (!state.pending) save();
}

function card(w) {
  const { spec, id } = w;
  const mark = state.pending?.id === id ? state.pending.kind : null;
  const btn = (label, text, fn) => h('button', { type: 'button', class: 'mini', 'aria-label': `${spec.title}: ${label}`, title: label, onclick: fn }, text);
  const onKey = e => {
    if (e.target !== e.currentTarget || state.pending || isNarrow()) return;
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const s = { ...spec };
    if (e.shiftKey) { s.w = Math.min(12 - s.x, Math.max(2, s.w + d[0])); s.h = Math.min(8, Math.max(1, s.h + d[1])); }
    else { s.x = Math.min(12 - s.w, Math.max(0, s.x + d[0])); s.y = Math.max(0, s.y + d[1]); }
    state.widgets = resolve(state.widgets.map(o => (o.id === id ? { ...o, spec: s } : o)), id);
    save(); draw();
    document.querySelector(`[data-id="${id}"]`)?.focus();
  };
  const el = h('article', {
    class: ['card', `c-${spec.color}`, mark && `is-${mark}`, state.focusId === id && 'is-focus', w.fresh && 'is-fresh'].filter(Boolean).join(' '),
    'data-id': id, 'data-type': spec.type, tabindex: 0, 'aria-label': `${CATALOG[spec.type].label}: ${spec.title}. Ok tuşlarıyla taşı, Shift ve ok tuşlarıyla boyutlandır.`, onkeydown: onKey,
  },
    h('header', { class: 'card-head' }, h('i', { class: 'pin' }), h('h2', {}, spec.title),
      !state.pending && h('div', { class: 'card-tools' },
        btn('Düzelt', 'Düzelt', () => setFocus(id)),
        btn('Nasıl oluştu?', 'Geçmiş', () => openHistory(id)),
        btn('Sil', 'Sil', () => remove(id)))),
    renderBody(spec, { id, cleanup: f => cleanups.push(f), change: (fn, o) => changeInside(id, fn, o) }));
  delete w.fresh;
  return el;
}

// Kutunun içindeki etkileşim (madde işaretleme, sayaç, not) doğrudan kaydedilir.
function changeInside(id, fn, { redraw = true, focus } = {}) {
  const targets = new Set([state.widgets.find(w => w.id === id), state.pending?.widgets.find(w => w.id === id)]);
  if (state.pending?.id === id && state.pending.kind !== 'create') targets.delete(state.widgets.find(w => w.id === id));
  for (const t of targets) if (t) fn(t.spec);
  save();
  if (!redraw) return;
  const old = document.querySelector(`[data-id="${id}"] .body`), w = view().find(x => x.id === id);
  const scroll = old.querySelector('.todo')?.scrollTop ?? 0;
  old.replaceWith(renderBody(w.spec, { id, cleanup: f => cleanups.push(f), change: (f, o) => changeInside(id, f, o) }));
  const list = document.querySelector(`[data-id="${id}"] .todo`);
  if (list) list.scrollTop = focus ? list.scrollHeight : scroll;
  if (focus) document.querySelector(`[data-id="${id}"] ${focus}`)?.focus();
}

function remove(id) {
  const before = state.widgets;
  const gone = before.find(w => w.id === id);
  state.widgets = before.filter(w => w.id !== id);
  if (state.focusId === id) state.focusId = null;
  save(); draw();
  toast(`"${gone.spec.title}" silindi.`, 'Geri al', () => {
    if (state.widgets.some(w => w.id === id)) return;
    state.pending = null;
    state.widgets = resolve([...state.widgets, gone], id); save(); draw();
  });
}

/* ---------- Niyet akışı ---------- */

const YES = /^(evet|e|olur|tamam|sakla|kaydet|yes|ok)[.!]?$/, NO = /^(hayır|h|yok|istemem|vazgeç|iptal|no)[.!]?$/;

async function submit(textIn, opts = {}) {
  const intent = textIn.trim();
  if (!intent || state.busy) return;
  const t = intent.toLocaleLowerCase('tr');
  if (state.pending && YES.test(t)) return accept();
  if (state.pending && NO.test(t)) return reject();

  // Önizleme açıkken yazılan yeni cümle o önizlemeyi düzeltir.
  const refining = state.pending && state.pending.kind !== 'delete' ? state.pending : null;
  if (state.pending && !refining) state.pending = null;
  const base = view();
  if (!refining && base.length >= LIMITS.widgets) return say('error', `Tuvalde en fazla ${LIMITS.widgets} kutu olabilir. Önce birini sil.`);

  const focusId = refining ? refining.id : state.focusId;
  const payload = {
    intent, focusId, previous: state.previous, now: store.localNow(),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    widgets: base.map(({ id, spec }) => ({ id, spec })),
  };
  state.busy = true; state.last = intent; state.message = null;
  const mine = ++epoch;
  drawDock();
  try {
    const { decision, usage, model } = await decide(payload, opts);
    if (mine !== epoch) return;
    if (usage) state.usage = { ...usage, model };
    state.busy = false;
    input().value = '';
    apply(decision, intent, refining);
  } catch (e) {
    if (mine !== epoch) return;
    console.warn('Niyet işlenemedi:', e.name, e.code ?? '', e.message);
    state.busy = false;
    say('error', explain(e), { retry: true });
  }
}

function apply(d, intent, refining) {
  if (d.action === 'clarify') {
    state.previous = { intent: state.previous ? `${state.previous.intent} ${intent}` : intent, message: d.message };
    return say('ask', d.message);
  }
  const chain = state.previous ? `${state.previous.intent} → ${intent}` : intent;
  state.previous = null; state.message = null;
  const at = store.localNow();
  const base = structuredClone(view());

  if (d.action === 'delete') {
    if (refining?.id === d.targetId) return reject();
    state.pending = { kind: 'delete', id: d.targetId, widgets: structuredClone(state.widgets), text: `"${base.find(w => w.id === d.targetId).spec.title}" silinsin mi?` };
  } else if (d.action === 'create' && !refining) {
    const spec = d.widget;
    if (spec.x === undefined || spec.y === undefined) Object.assign(spec, findSpot(base.map(w => w.spec), spec.w, spec.h));
    if (spec.type === 'countdown') spec.start ??= at;
    const id = crypto.randomUUID();
    state.pending = { kind: 'create', id, text: d.message, widgets: resolve([...base, { id, spec, history: [{ intent: chain, at, spec: structuredClone(spec) }] }], id) };
  } else {
    // Güncelleme; önizleme sırasında gelen "create" de önizlenen kutunun yerine geçer.
    const id = d.action === 'create' ? refining.id : d.targetId;
    const old = base.find(w => w.id === id);
    const spec = { x: old.spec.x, y: old.spec.y, ...d.widget };
    spec.x = Math.min(spec.x, COLUMNS - spec.w);
    if (spec.type === 'countdown') spec.start ??= at;
    const history = [...old.history, { intent: chain, at, spec: structuredClone(spec) }].slice(-20);
    const kind = refining && refining.id === id ? refining.kind : 'update';
    state.pending = { kind, id, text: d.message, widgets: resolve(base.map(w => (w.id === id ? { ...w, spec, history } : w)), id) };
    // Önizleme sürerken başka bir kutuya geçildiyse ilk önizleme onaysız kalır, tuvale yazılmaz.
    if (refining && refining.id !== id) {
      const saved = structuredClone(state.widgets), was = saved.find(w => w.id === id);
      if (!was) return reject();
      state.pending.widgets = resolve(saved.map(w => (w.id === id ? { ...w, spec, history } : w)), id);
    }
  }
  state.focusId = null;
  draw();
  document.querySelector(`[data-id="${state.pending.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  $('#yes')?.focus({ preventScroll: true });
}

function accept() {
  const p = state.pending;
  if (!p) return;
  state.widgets = p.kind === 'delete' ? p.widgets.filter(w => w.id !== p.id) : p.widgets;
  state.pending = null; state.previous = null; state.message = null; input().value = '';
  const w = state.widgets.find(x => x.id === p.id);
  save();
  if (w) w.fresh = true;
  draw(); input().focus({ preventScroll: true });
}
function reject() {
  state.pending = null; state.previous = null; state.message = null; input().value = '';
  draw(); input().focus({ preventScroll: true });
}
function setFocus(id) { state.focusId = id; state.previous = null; draw(); input().focus({ preventScroll: true }); }

/* ---------- Alt çubuk ---------- */

const input = () => $('#intent');
function say(kind, text, { retry = false } = {}) { state.message = { kind, text, retry }; drawDock(); input().focus({ preventScroll: true }); }

function drawDock() {
  const slot = $('#status'), p = state.pending;
  const kids = [];
  if (state.busy) kids.push(h('div', { class: 'strip' }, h('span', { class: 'think' }, 'Niyetini kutuya çeviriyorum…'),
    h('button', { type: 'button', class: 'btn quiet', onclick: () => { epoch++; state.busy = false; drawDock(); } }, 'Vazgeç')));
  else {
    if (state.message) {
      const m = state.message;
      kids.push(h('div', { class: `strip ${m.kind}`, role: m.kind === 'error' ? 'alert' : null }, h('span', {}, m.text),
        m.retry && h('button', { type: 'button', class: 'btn', onclick: () => submit(state.last) }, 'Yeniden dene'),
        m.retry && h('button', { type: 'button', class: 'btn', onclick: () => submit(state.last, { forceLocal: true }) }, 'Yerel kurallarla dene'),
        m.kind === 'ask' && h('button', { type: 'button', class: 'btn quiet', onclick: () => { state.previous = null; state.message = null; drawDock(); } }, 'Vazgeç')));
    }
    if (p) kids.push(h('div', { class: 'strip question' },
      h('span', {}, p.text && h('span', { class: 'why' }, p.text + ' '), h('strong', {}, p.kind === 'delete' ? 'Sileyim mi?' : 'Saklayayım mı?')),
      h('button', { type: 'button', id: 'yes', class: 'btn primary', onclick: accept }, p.kind === 'delete' ? 'Evet, sil' : 'Evet, sakla'),
      h('button', { type: 'button', id: 'no', class: 'btn', onclick: reject }, 'Hayır')));
  }
  slot.replaceChildren(...kids);

  const f = state.widgets.find(w => w.id === state.focusId);
  $('#focus').replaceChildren(...(f ? [h('button', { type: 'button', class: 'chip', 'aria-label': `${f.spec.title} seçimini kaldır`, onclick: () => { state.focusId = null; draw(); } }, `${f.spec.title} ×`)] : []));
  input().placeholder = p ? (p.kind === 'delete' ? 'evet ya da hayır' : 'evet, hayır ya da "biraz daha büyük olsun"') : f ? 'Bu kutuda ne değişsin?' : state.widgets.length ? 'Sırada ne olsun?' : 'Burada ne olsun?';
  $('#send').disabled = state.busy;
  const e = currentEngine();
  $('#engine').textContent = e.label;
  $('#engine').classList.toggle('is-local', e.kind === 'local');
}

let toastTimer;
function toast(text, action, fn) {
  clearTimeout(toastTimer);
  const hide = () => $('#toast').replaceChildren();
  $('#toast').replaceChildren(h('div', { class: 'toast' }, h('span', {}, text), action && h('button', { type: 'button', class: 'btn', onclick: () => { hide(); fn(); } }, action)));
  toastTimer = setTimeout(hide, 8000);
}

/* ---------- Geçmiş ve ayarlar ---------- */

function openHistory(id) {
  const w = state.widgets.find(x => x.id === id), dlg = $('#dialog');
  dlg.replaceChildren(
    h('h2', {}, `"${w.spec.title}" nasıl oluştu?`),
    h('p', {}, 'Bu kutuyu şekillendiren cümlelerin. İstediğin hâle dönebilirsin.'),
    h('ol', { class: 'history' }, w.history.map((e, i) => h('li', {},
      h('div', {}, h('q', {}, e.intent), h('time', { class: 'sub' }, new Date(e.at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))),
      i < w.history.length - 1 ? h('button', { type: 'button', class: 'btn', onclick: () => {
        const spec = { ...structuredClone(e.spec), x: w.spec.x, y: w.spec.y };
        spec.x = Math.min(spec.x, COLUMNS - spec.w);
        const next = { ...w, spec, history: w.history.slice(0, i + 1) };
        state.widgets = resolve(state.widgets.map(o => (o.id === id ? next : o)), id);
        save(); dlg.close(); draw();
      } }, 'Bu hâle dön') : h('span', { class: 'sub' }, 'Şimdiki')))),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: () => dlg.close() }, 'Kapat')));
  dlg.showModal();
}

function openSettings() {
  const s = store.getSettings(), dlg = $('#dialog');
  const field = (label, el, hint) => h('label', { class: 'field' }, h('span', {}, label), el, hint && h('small', {}, hint));
  const select = (value, options) => { const el = h('select', {}, options.map(([v, t]) => h('option', { value: v }, t))); el.value = value; return el; };
  const engine = select(s.engine, [['auto', 'Yapay zekâ (varsa)'], ['local', 'Yalnızca yerel kurallar']]);
  const provider = select(s.provider, [['openrouter', 'OpenRouter'], ['gemini', 'Google Gemini']]);
  const key = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false', value: s.key });
  const model = h('input', { type: 'text', spellcheck: 'false', value: s.model, placeholder: DEFAULT_MODELS[s.provider] });
  provider.addEventListener('change', () => { model.placeholder = DEFAULT_MODELS[provider.value]; });
  const err = h('p', { class: 'form-error', role: 'alert' });
  const u = state.usage, price = u && priceOf(u.model);
  dlg.replaceChildren(h('form', { onsubmit: e => {
    e.preventDefault();
    const ok = store.setSettings({ engine: engine.value, provider: provider.value, key: key.value.trim(), model: model.value.trim() });
    if (!ok) { err.textContent = 'Ayarlar bu tarayıcıya yazılamadı.'; return; }
    state.message = null; dlg.close(); drawDock();
  } },
    h('h2', {}, 'Ayarlar'),
    field('Motor', engine, 'Yerel kurallar yapay zekâ değildir; anahtar yokken sayfa çalışsın diye basit kalıpları tanır.'),
    field('Sağlayıcı', provider),
    field('Kendi API anahtarın', key, 'Yalnızca bu tarayıcıda saklanır ve doğrudan sağlayıcıya gider. Boş bırakırsan sitenin kendi bağlantısı kullanılır.'),
    field('Model', model),
    u && h('p', { class: 'sub' }, `Son istek: ${u.input} giriş, ${u.output} çıkış token` + (price ? (price.input ? `, ücretli katmanda yaklaşık $${((u.input * price.input + u.output * price.output) / 1e6).toFixed(5)}` : ', ücretsiz model') : '')),
    err,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, 'Vazgeç'), h('button', { class: 'btn primary' }, 'Kaydet'))));
  dlg.showModal();
}

/* ---------- Oturum ---------- */

function openCanvas(user) {
  Object.assign(state, { user, widgets: store.loadCanvas(user.id), pending: null, focusId: null, previous: null, message: null, busy: false, usage: null });
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = user.name;
  draw(); input().focus({ preventScroll: true });
}
function closeCanvas() {
  epoch++; store.logout(); forgetRuntime(); cleanups.forEach(f => f()); cleanups = [];
  Object.assign(state, { user: null, widgets: [], pending: null });
  $('#toast').replaceChildren(); $('#grid').replaceChildren(); input().value = '';
  $('#app').hidden = true; $('#login').hidden = false; document.body.classList.remove('empty');
  $('#login-form').reset(); setMode('login'); $('#name').focus();
}

let mode = 'login';
function setMode(m) {
  mode = m;
  $('#login-title').textContent = m === 'login' ? 'Tuvaline dön' : 'Boş bir tuval aç';
  $('#login-submit').textContent = m === 'login' ? 'Giriş yap' : 'Hesap oluştur';
  $('#login-switch').textContent = m === 'login' ? 'İlk kez mi geldin? Hesap oluştur' : 'Hesabın var mı? Giriş yap';
  $('#password').autocomplete = m === 'login' ? 'current-password' : 'new-password';
  $('#login-error').textContent = '';
}

function initLogin() {
  $('#login-switch').addEventListener('click', () => { setMode(mode === 'login' ? 'register' : 'login'); $('#name').focus(); });
  $('#login-form').addEventListener('submit', async e => {
    e.preventDefault();
    $('#login-submit').disabled = true; $('#login-error').textContent = '';
    try { openCanvas(await store[mode]($('#name').value, $('#password').value)); }
    catch (err) { $('#login-error').textContent = err.message; }
    finally { $('#login-submit').disabled = false; }
  });
  setMode(store.hasUsers() ? 'login' : 'register');
}

function initVoice() {
  const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition, btn = $('#voice');
  if (!SR) return;
  btn.hidden = false;
  let rec = null;
  btn.addEventListener('click', () => {
    if (rec) return rec.stop();
    rec = new SR(); rec.lang = 'tr-TR'; rec.interimResults = true;
    let final = '';
    rec.onresult = e => { const t = [...e.results].map(r => r[0].transcript).join(''); input().value = t; if (e.results[e.results.length - 1].isFinal) final = t; };
    rec.onerror = e => { if (e.error !== 'aborted' && e.error !== 'no-speech') say('error', 'Ses alınamadı. Mikrofon iznini denetle ya da yazarak devam et.'); };
    rec.onend = () => { rec = null; btn.setAttribute('aria-pressed', 'false'); if (final) submit(final); };
    btn.setAttribute('aria-pressed', 'true');
    try { rec.start(); } catch { rec = null; btn.setAttribute('aria-pressed', 'false'); }
  });
}

$('#ask').addEventListener('submit', e => { e.preventDefault(); submit(input().value); });
$('#examples').addEventListener('click', e => { const b = e.target.closest('button'); if (b) submit(b.textContent); });
$('#engine').addEventListener('click', openSettings);
$('#logout').addEventListener('click', closeCanvas);
let wasNarrow = isNarrow();
addEventListener('resize', () => { if (isNarrow() !== wasNarrow) { wasNarrow = isNarrow(); if (state.user) draw(); } });
// Aynı hesap iki sekmede açıksa eski sekme yenisinin üzerine yazmasın.
addEventListener('storage', e => { if (state.user && !state.pending && e.key === `niyet:v1:canvas:${state.user.id}`) { state.widgets = store.loadCanvas(state.user.id); draw(); } });
addEventListener('unhandledrejection', e => { console.error(e.reason); if (state.user) toast('Beklenmeyen bir hata oldu. Tuvalin kayıtlı.'); });

initLogin(); initVoice();
const user = store.session();
if (user) openCanvas(user);
detectProxy().then(() => { if (state.user) drawDock(); });
