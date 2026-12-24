// Niyet -> karar. Üç yol var: site proxy'si, kullanıcının kendi anahtarı, yerel kurallar.
import { askLLM, DEFAULT_MODELS, LLMError, TIMEOUT } from './llm.js';
import { localDecide } from './local.js';
import { validateDecision, SchemaError } from './schema.js';
import { getSettings } from './store.js';

let proxy = null;

export async function detectProxy() {
  try {
    const r = await fetch('api/intent', { signal: AbortSignal.timeout(6000) });
    const j = r.ok ? await r.json() : null;
    proxy = j?.ready === true ? j : null;
  } catch { proxy = null; }
  return proxy;
}

export function currentEngine() {
  const s = getSettings();
  if (s.engine === 'local') return { kind: 'local', label: 'Yerel kurallar' };
  if (s.key) return { kind: 'key', label: s.model || DEFAULT_MODELS[s.provider] };
  if (proxy) return { kind: 'proxy', label: proxy.model };
  return { kind: 'local', label: 'Yerel kurallar' };
}

export async function decide(payload, { forceLocal = false } = {}) {
  const engine = forceLocal ? { kind: 'local' } : currentEngine();
  if (engine.kind === 'local') return { decision: validateDecision(localDecide(payload), payload.widgets), engine: 'local' };

  const signal = AbortSignal.timeout(TIMEOUT + 5000);
  let result;
  if (engine.kind === 'key') {
    const { provider, key, model } = getSettings();
    result = await askLLM({ provider, key, model, payload, signal });
  } else {
    let r;
    try {
      r = await fetch('api/intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), signal });
    } catch { throw new LLMError(signal.aborted ? 'timeout' : 'network'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) throw new LLMError(j?.error ?? 'server');
    if (!j) throw new LLMError('badjson');
    result = j;
  }
  return { decision: validateDecision(result.raw, payload.widgets), engine: 'llm', usage: result.usage, model: result.model };
}

export function explain(e) {
  if (e instanceof SchemaError) return 'Yapay zekâ kataloğa uymayan bir kutu tarif etti, bu yüzden göstermedim. İsteğini biraz daha açık yazabilir misin?';
  return {
    timeout: 'Yapay zekâ zamanında yanıt vermedi. Tuvalin olduğu gibi duruyor.',
    network: 'Yapay zekâya ulaşılamadı. İnternet bağlantını denetle.',
    auth: 'API anahtarı kabul edilmedi. Ayarlardan anahtarını denetle.',
    quota: 'Ücretsiz kota şimdilik doldu. Bir dakika sonra yeniden dene.',
    model: 'Seçili model bulunamadı. Ayarlardan model adını denetle.',
    badjson: 'Yapay zekâdan bozuk bir yanıt geldi. Tuvalin olduğu gibi duruyor.',
  }[e?.code] ?? 'Yapay zekâ servisi hata verdi. Tuvalin olduğu gibi duruyor.';
}
