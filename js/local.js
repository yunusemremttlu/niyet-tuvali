// Yerel kural motoru: API anahtarı yokken sayfa yine çalışsın diye. Yapay zekâ değildir ve arayüzde öyle etiketlenir.
// Çıktısı LLM ile aynı karar biçimindedir ve aynı doğrulamadan geçer.
import { DAYS } from './schema.js';

const low = s => s.toLocaleLowerCase('tr');
const cap = s => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);
const pad = n => String(n).padStart(2, '0');
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const COLOR_WORDS = { beyaz: 'white', lacivert: 'navy', mavi: 'blue', sarı: 'lime', limon: 'lime', yeşil: 'mint', nane: 'mint', kırmızı: 'coral', mercan: 'coral', turuncu: 'coral', mor: 'lilac', lila: 'lilac' };
const ZONES = { istanbul: 'Europe/Istanbul', londra: 'Europe/London', paris: 'Europe/Paris', berlin: 'Europe/Berlin', tokyo: 'Asia/Tokyo', 'new york': 'America/New_York', 'san francisco': 'America/Los_Angeles', dubai: 'Asia/Dubai', dublin: 'Europe/Dublin', bakü: 'Asia/Baku' };
const KEYWORDS = {
  countdown: /geri say[ıi]m|kaç gün/, todo: /yapılacak|yapacak|görev|to-?do|alışveriş listesi/, weather: /hava/,
  chart: /grafi[kğ]/, schedule: /program/, timer: /pomodoro|zamanlayıcı|kronometre/, counter: /sayaç|sayac|hedef|say(?:mak|ayım)/,
  clock: /saat/, link: /https?:\/\/|bağlantı|link/, note: /not(?:u|um|umu|lar)?(?![a-zçğıöşü])/,
};

function parseDate(t, nowStr) {
  const now = new Date(nowStr);
  const clock = /(?:^|\s)([01]?\d|2[0-3])[:.]([0-5]\d)(?![.\d])/.exec(t);
  let d = null, midnight = false, m;
  if ((m = /(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(t))) d = new Date(+m[3], m[2] - 1, +m[1]);
  else if ((m = new RegExp(`(\\d{1,2})\\s+(${MONTHS.join('|')})(?:\\S*)(?:\\s+(\\d{4}))?`).exec(t))) {
    const mo = MONTHS.indexOf(m[2]);
    d = new Date(m[3] ? +m[3] : now.getFullYear(), mo, +m[1]);
    if (!m[3] && d < new Date(now.getFullYear(), now.getMonth(), now.getDate())) d.setFullYear(d.getFullYear() + 1);
  } else if (/yılbaşı|yeni yıl/.test(t)) { d = new Date(now.getFullYear() + 1, 0, 1); midnight = true; }
  else if ((m = /(\d+)\s*(gün|hafta)\s*(?:sonra|kaldı)/.exec(t))) d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + m[1] * (m[2] === 'hafta' ? 7 : 1));
  else if (/yarın/.test(t)) d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (!d) return null;
  const time = clock ? `${pad(clock[1])}:${clock[2]}` : midnight ? '00:00' : '09:00';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${time}`;
}

const afterColon = s => { const i = s.search(/:(?!\/\/|\d)/); return i < 0 ? '' : s.slice(i + 1).trim(); };
const splitItems = s => s.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
const ask = message => ({ action: 'clarify', message });
const make = (widget, message) => ({ action: 'create', message, widget });

function findTarget(t, widgets, focusId) {
  const focused = widgets.find(w => w.id === focusId);
  if (focused) return focused;
  const stem = w => w.length > 5 ? w.slice(0, w.length - 2) : w;
  const score = w => {
    const words = low(w.spec.title).split(/\s+/).filter(x => x.length > 2);
    return words.filter(x => t.includes(stem(x))).length * 2 + (KEYWORDS[w.spec.type].test(t) ? 1 : 0);
  };
  const best = widgets.map(w => [score(w), w]).sort((a, b) => b[0] - a[0]);
  return best.length && best[0][0] > 0 && best[0][0] !== best[1]?.[0] ? best[0][1] : null;
}

function edit(s, t, widgets, focusId, now) {
  const wantsDelete = /(?:^|\s)(sil|kaldır|çıkar)(?:$|[\s.!]|ir|ebilir)/.test(t);
  const color = Object.keys(COLOR_WORDS).find(c => t.includes(c));
  const bigger = /büyüt|büyült|genişlet|daha büyük/.test(t), smaller = /küçült|daralt|daha küçük/.test(t);
  const progress = /ilerleme/.test(t) && (focusId || !parseDate(t, now)), rename = /(?:başlığı\S*|adını)\s+["“]?(.+?)["”]?\s+(?:yap|olsun|koy)/i.exec(s);
  const adds = /ekle/.test(t);
  const recolor = color && /yap|olsun|boya/.test(t);
  if (!(wantsDelete || bigger || smaller || progress || rename || recolor || adds || focusId)) return null;
  const target = findTarget(t, widgets, focusId);
  if (!target) return adds && !progress ? null : ask(widgets.length ? 'Hangi kutudan söz ediyorsun? Kutunun üzerindeki "Düzelt" ile seçebilirsin.' : 'Tuvalde henüz kutu yok. Önce ne eklememi istersin?');
  const { spec } = target;
  if (wantsDelete) return { action: 'delete', targetId: target.id, message: `"${spec.title}" silinecek.` };
  const change = {};
  if (bigger) Object.assign(change, { w: Math.min(12, spec.w + 2), h: Math.min(8, spec.h + 1) });
  if (smaller) Object.assign(change, { w: Math.max(2, spec.w - 1), h: Math.max(1, spec.h - 1) });
  if (progress && spec.type === 'countdown') change.progress = !/kaldır|gizle/.test(t);
  if (rename) change.title = rename[1];
  if (recolor) change.color = COLOR_WORDS[color];
  if (spec.type === 'countdown') { const d = parseDate(t, now); if (d) change.target = d; }
  if (adds && spec.type === 'todo') {
    const raw = afterColon(s) || s.replace(/\s*ekle.*$/i, '').replace(/^.*?(?:listesine|listeme|listeye|lar[ıi]m?a|lere|e|a)\s+/i, '');
    change.items = [...spec.items, ...splitItems(raw).map(text => ({ text, done: false }))];
  }
  if (spec.type === 'note' && afterColon(s)) change.text = afterColon(s);
  if (!Object.keys(change).length) {
    if (adds && !focusId) return null;
    return ask('Bu değişikliği yerel kurallarla yapamıyorum. Rengi, boyutu, başlığı ya da maddeleri değiştirebilirim.');
  }
  return { action: 'update', targetId: target.id, message: `"${spec.title}" için önerim bu.`, widget: { type: spec.type, ...change } };
}

export function localDecide({ intent, widgets = [], now, focusId, previous }) {
  const s = (previous ? previous.intent + ' ' : '') + intent.trim();
  const t = low(s);
  const edited = edit(s, t, widgets, focusId, now);
  if (edited) return edited;

  const url = /https?:\/\/[^\s,]+/.exec(s);
  if (url) {
    const links = [...s.matchAll(/https?:\/\/[^\s,]+/g)].map(m => {
      let label = m[0]; try { label = new URL(m[0]).hostname.replace(/^www\./, ''); } catch { /* doğrulama yakalar */ }
      return { label, url: m[0] };
    });
    return make({ type: 'link', title: 'Bağlantılar', links }, 'Bağlantını tuvale koyuyorum.');
  }
  if (KEYWORDS.countdown.test(t)) {
    const target = parseDate(t, now);
    if (!target) return ask('Hangi güne sayayım? Örneğin "15 Ocak 09:00".');
    const subject = /yılbaşı/.test(t) ? 'Yılbaşı' : cap(/(final|vize|sınav|proje|teslim|tatil|doğum günü|mezuniyet|bütünleme)/.exec(t)?.[1] ?? 'geri sayım');
    return make({ type: 'countdown', title: subject, target, progress: /ilerleme/.test(t) }, 'O güne kadar sayıyorum.');
  }
  if (KEYWORDS.schedule.test(t)) {
    const rows = [...s.matchAll(new RegExp(`(${DAYS.join('|')})\\s+(\\d{1,2})[:.](\\d{2})\\s+([^,;\\n]+)`, 'gi'))]
      .map(m => ({ day: DAYS.find(d => low(d) === low(m[1])), time: `${pad(m[2])}:${m[3]}`, label: m[4].trim() }));
    return rows.length ? make({ type: 'schedule', title: /ders/.test(t) ? 'Ders programı' : 'Program', rows }, 'Haftalık programın.')
      : ask('Programda neler var? Örneğin "Pazartesi 09:00 YZM301, Salı 13:00 Fizik".');
  }
  if (KEYWORDS.todo.test(t))
    return make({ type: 'todo', title: /alışveriş/.test(t) ? 'Alışveriş' : /bugün/.test(t) ? 'Bugün' : 'Yapılacaklar', items: splitItems(afterColon(s)).map(text => ({ text, done: false })) }, 'Listen hazır, kutudan da madde ekleyebilirsin.');
  if (KEYWORDS.chart.test(t)) {
    const points = splitItems(afterColon(s)).map(p => /^(.+?)\s+(-?\d+(?:[.,]\d+)?)/.exec(p)).filter(Boolean)
      .map(m => ({ label: m[1], value: Number(m[2].replace(',', '.')) }));
    return points.length ? make({ type: 'chart', title: cap(s.slice(0, s.search(/:/)).replace(/\s*(çizgi\s+)?grafi[kğ]\S*/i, '').trim() || 'grafik').slice(0, 60), chartType: /çizgi/.test(t) ? 'line' : 'bar', points }, 'Verdiğin sayıları çizdim.')
      : ask('Hangi sayıları çizeyim? Örneğin "Çalışma saatleri grafiği: Pzt 2, Sal 4, Çar 3".');
  }
  if (KEYWORDS.weather.test(t)) {
    const m = /^(.*?)\s*(?:için\s+)?hava/i.exec(s);
    const city = (m?.[1] ?? '').replace(/^(bugün|bana|yarın)\s+/i, '').replace(/\s*(haftalık|günlük|5 günlük)$/i, '').replace(/['’]?(?:da|de|ta|te|nın|nin|ın|in|un|ün)$/i, x => (x[0] === "'" || x[0] === '’' ? '' : x)).trim() || (previous ? intent.trim() : '');
    return city ? make({ type: 'weather', title: cap(city), city: cap(city), ...(/hafta|tahmin|günlük/.test(t) && { forecast: true, h: 3 }) }, `${cap(city)} için hava durumu.`)
      : ask('Hangi şehrin hava durumu?');
  }
  if (KEYWORDS.timer.test(t) || /\d+\s*(?:dk|dakika)/.test(t))
    return make({ type: 'timer', title: /pomodoro/.test(t) ? 'Pomodoro' : 'Zamanlayıcı', minutes: Number(/(\d+)\s*(?:dk|dakika)/.exec(t)?.[1] ?? 25) }, 'Başlatmak sana kalmış.');
  const amount = /(\d+)\s*(bardak|sayfa|adım|soru|tekrar)/.exec(t);
  if (amount || KEYWORDS.counter.test(t))
    return make({ type: 'counter', title: /su(?:\s|$)/.test(t) ? 'Su' : amount ? cap(amount[2]) : 'Sayaç', goal: amount ? Number(amount[1]) : null, unit: amount?.[2] ?? '' }, 'Dokundukça artar.');
  if (KEYWORDS.clock.test(t)) {
    const place = Object.keys(ZONES).find(z => t.includes(z));
    return make({ type: 'clock', title: place ? place.split(' ').map(cap).join(' ') : 'Saat', timezone: ZONES[place] ?? 'Europe/Istanbul' }, 'Saat burada.');
  }
  if (KEYWORDS.note.test(t)) return make({ type: 'note', title: 'Not', text: afterColon(s) }, 'Not kutun hazır.');
  return ask('Bunu yerel kurallarla anlayamadım. Geri sayım, yapılacaklar, hava durumu, saat, not, bağlantı, grafik, sayaç, zamanlayıcı ya da program isteyebilirsin.');
}
