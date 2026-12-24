// Hazır bileşenler. Her biri doğrulanmış bir tanımı (spec) çizer.
// ctx.change(fn, {redraw}) kullanıcının kutu içindeki değişikliğini kaydeder.
import { h, s } from './dom.js';
import { DAYS } from './schema.js';

const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 });
const pad = n => String(n).padStart(2, '0');
const every = (ctx, ms, fn) => { fn(); const t = setInterval(fn, ms); ctx.cleanup(() => clearInterval(t)); };

const runtime = new Map(); // zamanlayıcıların bellekteki durumu
export const forgetRuntime = () => runtime.clear();

function note(spec, ctx) {
  return h('textarea', {
    class: 'note', 'aria-label': `${spec.title} metni`, placeholder: 'Buraya yaz', maxlength: 2000, value: spec.text,
    oninput: e => { const v = e.target.value; ctx.change(x => { x.text = v; }, { redraw: false }); },
  });
}

function todo(spec, ctx) {
  const input = h('input', { type: 'text', maxlength: 200, placeholder: 'Madde ekle', 'aria-label': `${spec.title} listesine madde ekle` });
  const left = spec.items.filter(i => !i.done).length;
  return [
    h('ul', { class: 'todo' }, spec.items.map((it, i) => h('li', {},
      h('label', {}, h('input', { type: 'checkbox', checked: it.done, onchange: e => { const v = e.target.checked; ctx.change(x => { x.items[i].done = v; }); } }), h('span', {}, it.text)),
      h('button', { type: 'button', class: 'mini', 'aria-label': `${it.text} maddesini sil`, onclick: () => ctx.change(x => { x.items.splice(i, 1); }) }, '×')))),
    h('form', { class: 'todo-add', onsubmit: e => {
      e.preventDefault();
      const text = input.value.trim();
      if (text && spec.items.length < 50) ctx.change(x => { x.items.push({ text, done: false }); }, { focus: '.todo-add input' });
    } }, input, spec.items.length > 0 && h('span', { class: 'hint' }, left ? `${left} kaldı` : 'Hepsi bitti')),
  ];
}

function countdown(spec, ctx) {
  const big = h('strong', { class: 'big' }), unit = h('span', { class: 'unit' }), rest = h('span', { class: 'sub' });
  const target = new Date(spec.target), start = new Date(spec.start ?? spec.target);
  const bar = h('div', { class: 'bar-fill' });
  every(ctx, 1000, () => {
    const ms = target - Date.now();
    if (ms <= 0) { big.textContent = 'Vakit geldi'; unit.textContent = ''; rest.textContent = ''; bar.style.width = '100%'; big.classList.add('words'); return; }
    const m = Math.floor(ms / 6e4), d = Math.floor(m / 1440), hr = Math.floor(m / 60) % 24;
    if (d) { big.textContent = d; unit.textContent = 'gün'; rest.textContent = `${hr} saat ${m % 60} dakika`; }
    else { big.textContent = `${pad(hr)}:${pad(m % 60)}`; unit.textContent = ''; rest.textContent = `${pad(Math.floor(ms / 1000) % 60)} saniye`; }
    const span = target - start;
    bar.style.width = `${span > 0 ? Math.max(1.5, Math.min(100, ((Date.now() - start) / span) * 100)) : 0}%`;
  });
  return [
    h('div', { class: 'reading' }, big, unit),
    h('div', { class: 'row' }, rest, h('span', { class: 'sub' }, target.toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))),
    spec.progress && h('div', { class: 'bar', role: 'img', 'aria-label': 'Geçen sürenin oranı' }, bar),
  ];
}

const link = spec => h('ul', { class: 'links' }, spec.links.map(l =>
  h('li', {}, h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.label), h('span', { class: 'sub' }, new URL(l.url).hostname))));

function clock(spec, ctx) {
  const time = h('strong', { class: 'big' }), date = h('span', { class: 'sub' });
  every(ctx, 1000, () => {
    const now = new Date();
    time.textContent = now.toLocaleTimeString('tr-TR', { timeZone: spec.timezone, hour: '2-digit', minute: '2-digit' });
    date.textContent = now.toLocaleDateString('tr-TR', { timeZone: spec.timezone, weekday: 'long', day: 'numeric', month: 'long' });
  });
  return [h('div', { class: 'reading' }, time), date];
}

const WMO = c => c === 0 ? 'Açık' : c <= 2 ? 'Az bulutlu' : c === 3 ? 'Kapalı' : c <= 48 ? 'Sisli' : c <= 57 ? 'Çiseleme' : c <= 67 ? 'Yağmurlu' : c <= 77 ? 'Karlı' : c <= 82 ? 'Sağanak' : c <= 86 ? 'Kar sağanağı' : 'Fırtınalı';
const wCache = new Map();
async function fetchWeather(city) {
  const hit = wCache.get(city);
  if (hit && Date.now() - hit.at < 9e5) return hit.data;
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(10_000) }); if (!r.ok) throw new Error('http'); return r.json(); };
  const g = await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const p = g.results?.[0];
  if (!p) return null;
  const f = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=5`);
  const data = { name: p.name, now: f.current, daily: f.daily };
  wCache.set(city, { at: Date.now(), data });
  return data;
}
function weather(spec, ctx) {
  const box = h('div', { class: 'weather' });
  const load = async () => {
    box.replaceChildren(h('span', { class: 'sub' }, 'Hava durumu alınıyor…'));
    try {
      const d = await fetchWeather(spec.city);
      if (!d) { box.replaceChildren(h('span', {}, `"${spec.city}" adında bir şehir bulunamadı.`)); return; }
      const r = Math.round;
      box.replaceChildren(
        h('div', { class: 'reading' }, h('strong', { class: 'big' }, `${r(d.now.temperature_2m)}°`), h('span', { class: 'unit' }, WMO(d.now.weather_code))),
        h('div', { class: 'row' },
          h('span', { class: 'sub' }, `En yüksek ${r(d.daily.temperature_2m_max[0])}°, en düşük ${r(d.daily.temperature_2m_min[0])}°`),
          h('a', { class: 'sub', href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener noreferrer' }, 'Open-Meteo')),
        ...(spec.forecast ? [h('ol', { class: 'forecast' }, d.daily.time.slice(1).map((t, i) => h('li', {},
          h('span', { class: 'sub' }, new Date(t + 'T12:00').toLocaleDateString('tr-TR', { weekday: 'short' })),
          h('b', {}, `${r(d.daily.temperature_2m_max[i + 1])}°`), h('span', { class: 'sub' }, `${r(d.daily.temperature_2m_min[i + 1])}°`))))] : []));
    } catch {
      box.replaceChildren(h('span', {}, 'Hava durumu alınamadı.'), h('button', { type: 'button', class: 'pill', onclick: load }, 'Yeniden dene'));
    }
  };
  load();
  return box;
}

function chart(spec) {
  const vals = spec.points.map(p => p.value), top = Math.max(0, ...vals), low = Math.min(0, ...vals), span = top - low || 1;
  const show = v => nf.format(v) + (spec.unit ? ` ${spec.unit}` : '');
  const at = v => ((top - v) / span) * 100;
  const alt = `${spec.title}: ` + spec.points.map(p => `${p.label} ${show(p.value)}`).join(', ');
  const n = spec.points.length, mid = i => ((i + 0.5) / n) * 100;
  return h('div', { class: 'chart', role: 'img', 'aria-label': alt, style: { '--n': n } },
    h('div', { class: 'plot' },
      h('i', { class: 'zero', style: { top: `${at(0)}%` } }),
      spec.chartType === 'line' && s('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' },
        s('polyline', { points: vals.map((v, i) => `${mid(i)},${at(v)}`).join(' '), 'vector-effect': 'non-scaling-stroke' })),
      spec.points.map((p, i) => [
        spec.chartType === 'line'
          ? h('i', { class: 'dot', title: `${p.label}: ${show(p.value)}`, style: { left: `${mid(i)}%`, top: `${at(p.value)}%` } })
          : h('i', { class: 'col', title: `${p.label}: ${show(p.value)}`, style: { left: `${mid(i)}%`, top: `${at(Math.max(0, p.value))}%`, height: `${(Math.abs(p.value) / span) * 100}%`, width: `${Math.min(14, 62 / n)}%` } }),
        n <= 12 && h('span', { class: 'val', style: { left: `${mid(i)}%`, top: `${at(Math.max(p.value, spec.chartType === 'line' ? p.value : 0))}%` } }, nf.format(p.value)),
      ])),
    h('div', { class: 'axis' }, spec.points.map((p, i) => h('span', {}, n <= 12 || i % Math.ceil(n / 8) === 0 ? p.label : ''))),
    spec.unit && h('span', { class: 'sub' }, `Birim: ${spec.unit}`));
}

function counter(spec, ctx) {
  const move = (d, cls) => ctx.change(x => { x.value = Math.min(1e6, Math.max(0, x.value + d)); }, { focus: cls });
  return [
    h('div', { class: 'row' },
      h('div', { class: 'reading' }, h('strong', { class: 'big' }, nf.format(spec.value)), h('span', { class: 'unit' }, [spec.goal && `/ ${nf.format(spec.goal)}`, spec.unit].filter(Boolean).join(' '))),
      h('div', { class: 'steps' },
        h('button', { type: 'button', class: 'pill minus', 'aria-label': `${spec.title} azalt`, onclick: () => move(-spec.step, '.minus') }, '−'),
        h('button', { type: 'button', class: 'pill plus', 'aria-label': `${spec.title} artır`, onclick: () => move(spec.step, '.plus') }, '+'))),
    spec.goal && h('div', { class: 'bar', role: 'img', 'aria-label': 'Hedefe ilerleme' }, h('div', { class: 'bar-fill', style: { width: `${Math.min(100, (spec.value / spec.goal) * 100)}%` } })),
  ];
}

function timer(spec, ctx) {
  const total = Math.round(spec.minutes * 60);
  let st = runtime.get(ctx.id);
  if (!st || st.total !== total) runtime.set(ctx.id, st = { total, left: total, end: null });
  const big = h('strong', { class: 'big', role: 'timer' }), btn = h('button', { type: 'button', class: 'pill' });
  const tick = () => {
    if (st.end) { st.left = Math.max(0, Math.round((st.end - Date.now()) / 1000)); if (!st.left) st.end = null; }
    big.textContent = `${pad(Math.floor(st.left / 60))}:${pad(st.left % 60)}`;
    btn.textContent = st.end ? 'Duraklat' : st.left === 0 ? 'Yeniden' : 'Başlat';
  };
  btn.addEventListener('click', () => {
    if (st.end) { tick(); st.end = null; } else { if (!st.left) st.left = total; st.end = Date.now() + st.left * 1000; }
    tick();
  });
  every(ctx, 500, tick);
  return [h('div', { class: 'reading' }, big), h('div', { class: 'steps' }, btn,
    h('button', { type: 'button', class: 'pill', onclick: () => { st.end = null; st.left = total; tick(); } }, 'Sıfırla'))];
}

const schedule = spec => h('dl', { class: 'schedule' }, DAYS.filter(d => spec.rows.some(r => r.day === d)).map(d => [
  h('dt', {}, d),
  spec.rows.filter(r => r.day === d).sort((a, b) => a.time.localeCompare(b.time)).map(r => h('dd', {}, h('b', {}, r.time), r.label)),
]));

const RENDER = { note, todo, countdown, link, clock, weather, chart, counter, timer, schedule };

export function renderBody(spec, ctx) {
  const body = h('div', { class: `body body-${spec.type}` });
  try { body.append(...[RENDER[spec.type](spec, ctx)].flat(3).filter(Boolean)); }
  catch (e) { console.error(e); body.replaceChildren(h('span', {}, 'Bu kutu çizilemedi. Düzeltmeyi ya da silmeyi deneyebilirsin.')); }
  return body;
}
