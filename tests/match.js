// Beklenen alanların hepsi çıktıda aynı mı? Metinde yalnızca büyük/küçük harf farkı hoş görülür.
export function matches(expected, actual) {
  if (Array.isArray(expected)) return Array.isArray(actual) && actual.length === expected.length && expected.every((e, i) => matches(e, actual[i]));
  if (expected && typeof expected === 'object') return Object.entries(expected).every(([k, v]) => matches(v, actual?.[k]));
  if (typeof expected === 'string') return typeof actual === 'string' && actual.toLocaleLowerCase('tr') === expected.toLocaleLowerCase('tr');
  return expected === actual;
}
