// Kutu kataloğu ve şema doğrulaması. LLM yalnızca buradaki tiplerden seçim yapar;
// şemaya uymayan hiçbir çıktı tuvale ulaşmaz.

export const COLUMNS = 12;
export const ACTIONS = ['create', 'update', 'delete', 'clarify'];
export const COLORS = ['white', 'navy', 'blue', 'lime', 'mint', 'coral', 'lilac'];
export const DAYS = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];
export const LIMITS = { w: [2, 12], h: [1, 8], intent: 500, widgets: 40 };

export const CATALOG = {
  note:      { label: 'Not',          w: 3, h: 2, color: 'lime' },
  todo:      { label: 'Yapılacaklar', w: 3, h: 3, color: 'white' },
  countdown: { label: 'Geri sayım',   w: 4, h: 2, color: 'blue' },
  link:      { label: 'Bağlantılar',  w: 3, h: 2, color: 'lilac' },
  clock:     { label: 'Saat',         w: 3, h: 2, color: 'white' },
  weather:   { label: 'Hava durumu',  w: 3, h: 2, color: 'navy' },
  chart:     { label: 'Grafik',       w: 5, h: 3, color: 'white' },
  counter:   { label: 'Sayaç',        w: 3, h: 2, color: 'mint' },
  timer:     { label: 'Zamanlayıcı',  w: 3, h: 2, color: 'coral' },
  schedule:  { label: 'Program',      w: 4, h: 3, color: 'white' },
};
export const TYPES = Object.keys(CATALOG);

export class SchemaError extends Error {
  constructor(problems) {
    super('Şemaya uymayan çıktı: ' + problems.join('; '));
    this.name = 'SchemaError';
    this.problems = problems;
  }
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validDate(s) {
  const m = typeof s === 'string' && /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const t = new Date(y, mo - 1, d, h, mi);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d && h < 24 && mi < 60;
}
export function validZone(z) {
  try { new Intl.DateTimeFormat('tr', { timeZone: z }); return typeof z === 'string' && z.length > 0; }
  catch { return false; }
}
export function safeUrl(u) {
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null;
  } catch { return null; }
}

// Her tipin alanları: okunur, doğrulanır; tanınmayan alan sessizce atılır, bozuk alan hata üretir.
const text = (max, { empty = false } = {}) => (v, path, bad) => {
  if (typeof v !== 'string' || (!empty && !v.trim())) return bad(path, 'metin olmalı');
  if (v.length > max) return bad(path, `en fazla ${max} karakter olmalı`);
  return empty ? v : v.trim();
};
const num = (min, max, int = false) => (v, path, bad) =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max && (!int || Number.isInteger(v))
    ? v : bad(path, `${min}–${max} arası ${int ? 'tam ' : ''}sayı olmalı`);
const bool = (v, path, bad) => (typeof v === 'boolean' ? v : bad(path, 'true/false olmalı'));
const oneOf = list => (v, path, bad) => (list.includes(v) ? v : bad(path, `şunlardan biri olmalı: ${list.join(', ')}`));
const check = (fn, msg) => (v, path, bad) => (fn(v) ? v : bad(path, msg));
const list = (item, max, min = 0) => (v, path, bad) => {
  if (!Array.isArray(v) || v.length > max || v.length < min) return bad(path, `${min}–${max} öğeli liste olmalı`);
  return v.map((x, i) => item(x, `${path}[${i}]`, bad));
};
const shape = fields => (v, path, bad) => (isObj(v) ? readFields(v, fields, path + '.', bad) : bad(path, 'nesne olmalı'));

function readFields(src, fields, prefix, bad) {
  const out = {};
  for (const [name, [read, fallback]] of Object.entries(fields)) {
    if (src[name] === undefined || src[name] === null) {
      if (fallback === undefined) bad(prefix + name, 'eksik');
      else out[name] = typeof fallback === 'function' ? fallback() : fallback;
    } else out[name] = read(src[name], prefix + name, bad);
  }
  return out;
}

const FIELDS = {
  note: { text: [text(2000, { empty: true }), ''] },
  todo: { items: [list(shape({ text: [text(200)], done: [bool, false] }), 50), () => []] },
  countdown: {
    target: [check(validDate, 'YYYY-MM-DDTHH:mm biçiminde geçerli tarih olmalı')],
    start: [check(validDate, 'geçerli tarih olmalı'), null],
    progress: [bool, false],
  },
  link: {
    links: [list(shape({
      label: [text(80)],
      url: [(v, p, bad) => safeUrl(v) ?? bad(p, 'http(s) adresi olmalı')],
    }), 20, 1)],
  },
  clock: { timezone: [check(validZone, 'IANA saat dilimi olmalı'), 'Europe/Istanbul'] },
  weather: { city: [text(80)], forecast: [bool, false] },
  chart: {
    chartType: [oneOf(['bar', 'line']), 'bar'],
    points: [list(shape({ label: [text(40)], value: [num(-1e12, 1e12)] }), 30, 1)],
    unit: [text(20, { empty: true }), ''],
  },
  counter: {
    value: [num(0, 1e6), 0],
    goal: [num(1, 1e6), null],
    step: [num(1, 1e5), 1],
    unit: [text(20, { empty: true }), ''],
  },
  timer: { minutes: [num(1, 600), 25] },
  schedule: {
    rows: [list(shape({
      day: [oneOf(DAYS)],
      time: [check(v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v), 'HH:mm olmalı')],
      label: [text(80)],
    }), 60, 1)],
  },
};

export function validateWidget(raw) {
  const problems = [];
  const bad = (path, msg) => { problems.push(`${path} ${msg}`); };
  if (!isObj(raw)) throw new SchemaError(['widget nesne olmalı']);
  if (!TYPES.includes(raw.type)) throw new SchemaError([`type bilinmiyor: ${String(raw.type).slice(0, 40)}`]);
  const base = CATALOG[raw.type];
  const out = {
    type: raw.type,
    ...readFields(raw, {
      title: [text(60), base.label],
      color: [oneOf(COLORS), base.color],
      w: [num(...LIMITS.w, true), base.w],
      h: [num(...LIMITS.h, true), base.h],
      x: [num(0, COLUMNS - 1, true), null],
      y: [num(0, 500, true), null],
      ...FIELDS[raw.type],
    }, '', bad),
  };
  if (problems.length) throw new SchemaError(problems);
  if (out.x === null) delete out.x; else out.x = Math.min(out.x, COLUMNS - out.w);
  if (out.y === null) delete out.y;
  return out;
}

// LLM kararını doğrular; güncellemede eski tanımla birleştirir. Kullanıcının ilerlemesi korunur.
export function validateDecision(raw, widgets = []) {
  if (!isObj(raw) || !ACTIONS.includes(raw.action)) throw new SchemaError(['action geçersiz']);
  const message = typeof raw.message === 'string' ? raw.message.trim().slice(0, 300) : '';
  if (raw.action === 'clarify') {
    if (!message) throw new SchemaError(['clarify için message eksik']);
    return { action: 'clarify', message };
  }
  if (raw.action === 'create') return { action: 'create', message, widget: validateWidget(raw.widget) };

  const old = widgets.find(w => w.id === raw.targetId);
  if (!old) throw new SchemaError(['targetId tuvaldeki bir kutuyu göstermiyor']);
  if (raw.action === 'delete') return { action: 'delete', message, targetId: old.id };
  if (!isObj(raw.widget)) throw new SchemaError(['widget nesne olmalı']);

  const next = Object.fromEntries(Object.entries(raw.widget).filter(([, v]) => v !== null && v !== undefined));
  const sameType = !next.type || next.type === old.spec.type;
  const { spec } = old;
  const kept = sameType ? spec : { title: spec.title, color: spec.color, x: spec.x, y: spec.y };
  const merged = validateWidget({ ...kept, ...next, type: next.type ?? spec.type });
  if (sameType && spec.type === 'todo' && next.items) {
    merged.items = merged.items.map((it, i) => {
      const explicit = typeof next.items[i].done === 'boolean';
      return explicit ? it : { ...it, done: spec.items.some(o => o.text === it.text && o.done) };
    });
  }
  return { action: 'update', message, targetId: old.id, widget: merged };
}

// LLM'e verilen JSON şeması. Düz tutuldu: derin ve anyOf içeren şemalar modellerde sorun çıkarıyor.
// Tipe özel zorunluluklar validateWidget içinde denetlenir.
const S = (description, extra = {}) => ({ type: 'string', description, ...extra });
const I = (description, minimum, maximum) => ({ type: 'integer', description, minimum, maximum });
const arr = (properties, description) => ({
  type: 'array', description,
  items: { type: 'object', properties, required: Object.keys(properties).filter(k => k !== 'done') },
});
export const DECISION_SCHEMA = {
  type: 'object',
  properties: {
    action: S('Karar', { enum: ACTIONS }),
    targetId: S('update/delete için hedef kutunun id değeri'),
    message: S('Kullanıcıya tek cümlelik Türkçe açıklama ya da clarify sorusu'),
    widget: {
      type: 'object',
      description: 'create/update için kutu tanımı. Yalnızca seçilen tipin alanlarını doldur.',
      properties: {
        type: S('Kutu tipi', { enum: TYPES }),
        title: S('Kısa başlık'),
        color: S('Renk', { enum: COLORS }),
        w: I('Genişlik, 12 sütun üzerinden', ...LIMITS.w),
        h: I('Yükseklik, satır', ...LIMITS.h),
        x: I('Sütun; yalnızca konum istenirse', 0, 11),
        y: I('Satır; yalnızca konum istenirse', 0, 500),
        text: S('note: metin'),
        items: arr({ text: S('madde'), done: { type: 'boolean' } }, 'todo: maddeler'),
        target: S('countdown: hedef, YYYY-MM-DDTHH:mm yerel saat'),
        progress: { type: 'boolean', description: 'countdown: ilerleme çubuğu' },
        links: arr({ label: S('ad'), url: S('https adresi') }, 'link: bağlantılar'),
        timezone: S('clock: IANA saat dilimi, ör. Asia/Tokyo'),
        city: S('weather: şehir'),
        forecast: { type: 'boolean', description: 'weather: önümüzdeki günler de görünsün' },
        chartType: S('chart: tür', { enum: ['bar', 'line'] }),
        points: arr({ label: S('etiket'), value: { type: 'number' } }, 'chart: veri noktaları'),
        unit: S('chart/counter: birim'),
        value: { type: 'number', description: 'counter: şu anki değer' },
        goal: { type: 'number', description: 'counter: hedef' },
        step: { type: 'number', description: 'counter: artış miktarı' },
        minutes: { type: 'number', description: 'timer: dakika' },
        rows: arr({ day: S('gün', { enum: DAYS }), time: S('HH:mm'), label: S('etkinlik') }, 'schedule: satırlar'),
      },
      required: ['type', 'title'],
    },
  },
  required: ['action', 'message'],
};
