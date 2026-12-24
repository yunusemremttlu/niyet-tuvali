// Vercel fonksiyonu: API anahtarı yalnızca burada, ortam değişkeninde durur.
import { askLLM, LLMError, serverConfig, TIMEOUT } from '../js/llm.js';
import { LIMITS } from '../js/schema.js';

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// Basit hız sınırı. Bellekte tutulur, yani örnek başınadır; kesin koruma değil, kota freni.
const WINDOW = 60_000, MAX = 15;
const seen = new Map();
function limited(ip) {
  const now = Date.now();
  if (seen.size > 5000) seen.clear();
  const recent = (seen.get(ip) ?? []).filter(t => now - t < WINDOW);
  recent.push(now);
  seen.set(ip, recent);
  return recent.length > MAX;
}

export function GET() {
  const config = serverConfig(process.env);
  return json(200, { ready: Boolean(config), model: config?.model ?? null });
}

export async function POST(request) {
  const config = serverConfig(process.env);
  if (!config) return json(503, { error: 'nokey' });

  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (origin && host && URL.canParse(origin) && new URL(origin).host !== host) return json(403, { error: 'origin' });
  if (limited((request.headers.get('x-forwarded-for') ?? 'yerel').split(',')[0].trim())) return json(429, { error: 'quota' });

  let body;
  try {
    const text = await request.text();
    if (text.length > 100_000) return json(413, { error: 'request' });
    body = JSON.parse(text);
  } catch { return json(400, { error: 'request' }); }
  const { intent, widgets, now, timezone, focusId, previous } = body ?? {};
  if (typeof intent !== 'string' || !intent.trim() || intent.length > LIMITS.intent || !Array.isArray(widgets)
      || widgets.some(w => typeof w?.id !== 'string' || typeof w.spec !== 'object'))
    return json(400, { error: 'request' });

  try {
    const result = await askLLM({
      ...config,
      payload: { intent, widgets, now, timezone, focusId, previous },
      signal: AbortSignal.timeout(TIMEOUT),
    });
    return json(200, result);
  } catch (e) {
    const code = e instanceof LLMError ? e.code : 'server';
    console.error('intent', code, e.message);
    return json({ quota: 429, timeout: 504 }[code] ?? 502, { error: code });
  }
}
