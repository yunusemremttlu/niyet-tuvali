import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDecision, validateWidget, SchemaError } from '../js/schema.js';
import { findSpot, resolve } from '../js/layout.js';
import { localDecide } from '../js/local.js';
import { askLLM, LLMError, serverConfig } from '../js/llm.js';

const now = '2026-12-24T10:00';
const box = (id, spec) => ({ id, spec: validateWidget({ x: 0, y: 0, ...spec }), history: [] });
const reject = raw => assert.throws(() => validateWidget(raw), SchemaError);

test('şema: katalog dışı tip, bozuk tarih, tehlikeli adres ve taşan boyut reddedilir', () => {
  reject({ type: 'html', title: 'x' });
  reject({ type: 'countdown', title: 'x' });
  reject({ type: 'countdown', title: 'x', target: '2027-02-30T09:00' });
  reject({ type: 'link', title: 'x', links: [{ label: 'x', url: 'javascript:alert(1)' }] });
  reject({ type: 'note', title: 'x', w: 40 });
  reject({ type: 'clock', title: 'x', timezone: 'Mars/Olympus' });
  reject({ type: 'chart', title: 'x', points: [{ label: 'a', value: 'çok' }] });
  reject(null);
});
test('şema: tanınmayan alanlar tuvale geçmez', () => {
  assert.equal('html' in validateWidget({ type: 'note', title: 'x', html: '<script>' }), false);
});
test('karar: olmayan kutuyu hedefleyen güncelleme reddedilir', () => {
  assert.throws(() => validateDecision({ action: 'update', targetId: 'yok', widget: { title: 'x' } }, []), SchemaError);
  assert.throws(() => validateDecision({ action: 'patlat' }), SchemaError);
});
test('karar: güncelleme eski alanları ve işaretli maddeleri korur', () => {
  const t = box('a', { type: 'todo', title: 'Bugün', items: [{ text: 'rapor', done: true }] });
  const d = validateDecision({ action: 'update', targetId: 'a', widget: { type: 'todo', title: 'Bugün', items: [{ text: 'rapor' }, { text: 'spor' }] } }, [t]);
  assert.deepEqual(d.widget.items, [{ text: 'rapor', done: true }, { text: 'spor', done: false }]);
  assert.equal(d.widget.w, t.spec.w);
});
test('yerleşim: yeni kutu boş yere gider, büyüyen kutu yerinde kalır, çakışan aşağı kayar', () => {
  assert.deepEqual(findSpot([{ x: 0, y: 0, w: 4, h: 2 }], 3, 2), { x: 4, y: 0 });
  const a = { id: 'a', spec: { x: 0, y: 0, w: 6, h: 2 } }, b = { id: 'b', spec: { x: 4, y: 0, w: 4, h: 2 } };
  const r = resolve([a, b], 'a');
  assert.deepEqual(r[0].spec, a.spec);
  assert.equal(r[1].spec.y, 2);
});
test('yerel kurallar: eksik bilgi uydurulmaz, sorulur; yanıt önceki istekle birleşir', () => {
  const intent = 'Final sınavıma geri sayım koy';
  const ask = localDecide({ intent, now });
  assert.equal(ask.action, 'clarify');
  const d = localDecide({ intent: '15 Ocak 09:00', now, previous: { intent, message: ask.message } });
  assert.equal(d.widget.target, '2027-01-15T09:00');
});
test('yerel kurallar: haftalık hava şehir adını bozmaz', () => {
  assert.partialDeepStrictEqual(localDecide({ intent: 'Ankara haftalık hava durumu', now }).widget, { city: 'Ankara', forecast: true });
});
test('yerel kurallar: iyileştir, büyüt, renk, madde ekle, sil', () => {
  const ws = [box('c', { type: 'countdown', title: 'Final', target: '2027-01-15T09:00' }), box('t', { type: 'todo', title: 'Bugün', items: [] })];
  const run = (intent, o = {}) => validateDecision(localDecide({ intent, widgets: ws, now, ...o }), ws);
  assert.equal(run('geri sayıma ilerleme çubuğu ekle').widget.progress, true);
  assert.equal(run('geri sayımı büyüt').widget.w, 6);
  assert.equal(run('kırmızı yap', { focusId: 't' }).widget.color, 'coral');
  assert.deepEqual(run('süt al ekle', { focusId: 't' }).widget.items.map(i => i.text), ['süt al']);
  assert.deepEqual(run('geri sayımı sil'), { action: 'delete', targetId: 'c', message: '"Final" silinecek.' });
});

const withFetch = async (reply, fn) => { const f = globalThis.fetch; globalThis.fetch = reply; try { return await fn(); } finally { globalThis.fetch = f; } };
const res = (status, body) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const payload = { intent: 'not al', widgets: [], now };
test('LLM isteği: temperature 0, sabit seed, şema; anahtar adreste değil başlıkta', async () => {
  let sent;
  const out = await withFetch(async (url, o) => { sent = { url, ...o }; return res(200, { candidates: [{ content: { parts: [{ text: '{"action":"clarify","message":"ne?"}' }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 } }); },
    () => askLLM({ key: 'GIZLI', payload }));
  const g = JSON.parse(sent.body).generationConfig;
  assert.equal(g.temperature, 0); assert.equal(g.seed, 7);
  assert.ok(g.responseFormat.text.schema.properties.action);
  assert.ok(!sent.url.includes('GIZLI') && !sent.body.includes('GIZLI'));
  assert.deepEqual(out.usage, { input: 10, output: 5 });
});
test('OpenRouter: anahtar seçimi, istek biçimi ve 200 içindeki hata', async () => {
  assert.equal(serverConfig({}), null);
  const config = serverConfig({ OPENROUTER_API_KEY: ' GIZLI ', GEMINI_API_KEY: 'x' });
  assert.deepEqual(config, { provider: 'openrouter', key: 'GIZLI', model: 'z-ai/glm-5.3:free' });
  let sent;
  const out = await withFetch(async (url, o) => { sent = { url, ...o }; return res(200, { choices: [{ message: { content: '```json\n{"action":"clarify","message":"ne?"}\n```' } }], usage: { prompt_tokens: 9, completion_tokens: 4 } }); },
    () => askLLM({ ...config, payload }));
  const body = JSON.parse(sent.body);
  assert.match(sent.url, /^https:\/\/openrouter\.ai\//);
  assert.equal(sent.headers.Authorization, 'Bearer GIZLI');
  assert.equal(body.temperature, 0); assert.equal(body.model, 'z-ai/glm-5.3:free'); assert.equal(body.response_format.type, 'json_schema');
  assert.deepEqual(out.raw, { action: 'clarify', message: 'ne?' }); assert.deepEqual(out.usage, { input: 9, output: 4 });
  assert.deepEqual(body.reasoning, { enabled: false });
  const tries = [];
  await withFetch(async (url, o) => { tries.push('reasoning' in JSON.parse(o.body)); return tries.length === 1 ? res(400, { error: { message: 'reasoning is mandatory' } }) : res(200, { choices: [{ message: { content: '{"action":"clarify","message":"ne?"}' } }] }); }, () => askLLM({ ...config, payload }));
  assert.deepEqual(tries, [true, false]);
  await assert.rejects(withFetch(async () => res(200, { error: { code: 429, message: 'yoğun' } }), () => askLLM({ ...config, payload })), { code: 'quota' });
});
test('LLM hataları anlaşılır kodlara çevrilir', async () => {
  const code = async reply => { try { await withFetch(reply, () => askLLM({ key: 'k', payload })); } catch (e) { assert.ok(e instanceof LLMError); return e.code; } };
  assert.equal(await code(async () => res(429, {})), 'quota');
  assert.equal(await code(async () => res(500, 'html')), 'server');
  assert.equal(await code(async () => res(400, { error: { message: 'API key not valid' } })), 'auth');
  assert.equal(await code(async () => { throw new TypeError('ağ yok'); }), 'network');
  assert.equal(await code(async () => res(200, { candidates: [{ content: { parts: [{ text: 'merhaba' }] } }] })), 'badjson');
});
test('proxy: anahtar yoksa 503, yabancı origin 403, bozuk gövde 400, hız sınırı 429', async () => {
  const { GET, POST } = await import('../api/intent.js');
  const post = (body, headers = {}) => POST(new Request('http://site.test/api/intent', { method: 'POST', body, headers: { host: 'site.test', ...headers } }));
  delete process.env.GEMINI_API_KEY; delete process.env.OPENROUTER_API_KEY;
  assert.equal((await post('{}')).status, 503);
  process.env.GEMINI_API_KEY = 'GIZLI';
  assert.ok(!(await GET().text()).includes('GIZLI'));
  assert.equal((await post('{}', { origin: 'https://baska.test' })).status, 403);
  assert.equal((await post('{bozuk')).status, 400);
  let last; for (let i = 0; i < 20; i++) last = await post('{}', { 'x-forwarded-for': '9.9.9.9' });
  assert.equal(last.status, 429);
  delete process.env.GEMINI_API_KEY;
});
