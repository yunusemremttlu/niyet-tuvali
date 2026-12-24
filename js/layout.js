// Yerleşim: saf fonksiyonlar, DOM yok.
import { COLUMNS } from './schema.js';

const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function findSpot(specs, w, h) {
  for (let y = 0; ; y++)
    for (let x = 0; x + w <= COLUMNS; x++)
      if (!specs.some(s => hit({ x, y, w, h }, s))) return { x, y };
}

// Sabit kutu yerinde kalır, çakışanlar aşağı kayar.
export function resolve(widgets, fixedId) {
  const order = [...widgets].sort((a, b) =>
    (b.id === fixedId) - (a.id === fixedId) || a.spec.y - b.spec.y || a.spec.x - b.spec.x);
  const placed = new Map();
  for (const w of order) {
    const s = { ...w.spec, x: Math.min(w.spec.x, COLUMNS - w.spec.w) };
    while ([...placed.values()].some(p => hit(p, s))) s.y++;
    placed.set(w.id, s);
  }
  return widgets.map(w => ({ ...w, spec: placed.get(w.id) }));
}
