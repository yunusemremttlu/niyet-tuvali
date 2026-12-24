// Golden set'i gerçek modelle çalıştırır, sonucu docs/golden-canli.md dosyasına yazar.
import { readFileSync, writeFileSync } from 'node:fs';
import { askLLM, priceOf, serverConfig, TIMEOUT } from '../js/llm.js';
import { validateDecision } from '../js/schema.js';
import { matches } from '../tests/match.js';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* ortam değişkeni de olur */ }
const config = serverConfig(process.env);
if (!config) { console.error('API anahtarı yok. .env.example dosyasını .env olarak kopyalayıp anahtarını yaz.'); process.exit(1); }
const { model } = config;
const golden = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url)));
const rows = [], sum = { schema: 0, type: 0, all: 0, input: 0, output: 0 };

for (const { niyet, beklenen } of golden.ornekler) {
  const r = { niyet, beklenen: beklenen.type, gelen: '-', schema: false, type: false, all: false, not: '' };
  try {
    const { raw, usage } = await askLLM({ ...config, signal: AbortSignal.timeout(TIMEOUT), payload: { intent: niyet, widgets: [], now: golden.simdi, timezone: golden.saatDilimi } });
    sum.input += usage.input; sum.output += usage.output;
    r.gelen = raw?.widget?.type ?? raw?.action ?? '-';
    const d = validateDecision(raw);
    r.schema = true; r.type = d.widget?.type === beklenen.type; r.all = matches(beklenen, d.widget);
    if (!r.all) r.not = JSON.stringify(d.widget ?? d).slice(0, 160);
  } catch (e) { r.not = `${e.code ?? e.name}: ${e.message}`.slice(0, 160); }
  for (const k of ['schema', 'type', 'all']) sum[k] += r[k];
  rows.push(r);
  console.log(r.type ? 'GEÇTİ' : 'KALDI', '|', niyet, '|', r.gelen, r.not);
  await new Promise(f => setTimeout(f, 4500)); // ücretsiz katman dakika sınırı
}
const n = rows.length, p = priceOf(model), yes = b => (b ? 'evet' : 'hayır');
const cost = p ? `$${((sum.input * p.input + sum.output * p.output) / 1e6 / n).toFixed(6)}` : 'fiyat bilinmiyor';
writeFileSync(new URL('../docs/golden-canli.md', import.meta.url), `# Golden set, gerçek model

- Model: \`${model}\`, temperature 0, seed 7
- Tarih: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC
- Şemaya uyan: ${sum.schema}/${n}
- Doğru \`type\`: ${sum.type}/${n}
- Beklenen alanların hepsi doğru: ${sum.all}/${n}
- İstek başına ortalama: ${Math.round(sum.input / n)} giriş, ${Math.round(sum.output / n)} çıkış token, ${cost}

| Niyet | Beklenen | Gelen | Şema | Tip | Tüm alanlar | Not |
|---|---|---|---|---|---|---|
${rows.map(r => `| ${r.niyet} | ${r.beklenen} | ${r.gelen} | ${yes(r.schema)} | ${yes(r.type)} | ${yes(r.all)} | ${r.not.replaceAll('|', '/')} |`).join('\n')}
`);
console.log(`\nŞema ${sum.schema}/${n}, tip ${sum.type}/${n}, tüm alanlar ${sum.all}/${n}, istek başına ${cost}. Sonuç: docs/golden-canli.md`);
process.exitCode = sum.schema === n && sum.type === n ? 0 : 1;
