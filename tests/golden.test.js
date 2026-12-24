// Golden set, yerel kural motoruyla (ağ yok, tam deterministik). Gerçek LLM için: npm run test:golden:live
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localDecide } from '../js/local.js';
import { validateDecision, validateWidget, TYPES } from '../js/schema.js';
import { matches } from './match.js';

const golden = JSON.parse(readFileSync(new URL('./golden.json', import.meta.url)));

test('golden set 10 örnek içerir ve beklenen tanımlar şemaya uyar', () => {
  assert.equal(golden.ornekler.length, 10);
  for (const { beklenen } of golden.ornekler) {
    assert.ok(TYPES.includes(beklenen.type));
    const full = structuredClone(beklenen);
    if (full.type === 'link') full.links.forEach(l => { l.label = 'x'; });
    validateWidget(full);
  }
});

for (const { niyet, beklenen } of golden.ornekler) {
  test(`golden: ${niyet}`, () => {
    const run = () => validateDecision(localDecide({ intent: niyet, widgets: [], now: golden.simdi }));
    const d = run();
    assert.equal(d.action, 'create');
    assert.equal(d.widget.type, beklenen.type);
    assert.ok(matches(beklenen, d.widget), JSON.stringify(d.widget));
    assert.deepEqual(run(), d, 'aynı girdi aynı çıktıyı vermeli');
  });
}
