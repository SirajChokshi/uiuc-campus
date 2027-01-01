
export function order(v: unknown): { series: 'count' | 'date'; n: number } | null {
  if (typeof v === 'number') return Number.isFinite(v) ? { series: 'count', n: v } : null;
  if (typeof v !== 'string') return null;
  const c = /^(?:v|r|rev)?(\d{1,10})$/i.exec(v);
  if (c) return { series: 'count', n: Number(c[1]) };
  const d = /^(\d{4})-?(\d\d)-?(\d\d)(?:[T ](\d\d):?(\d\d)(?::?(\d\d)(\.\d+)?)?)?(Z|[+-]\d\d:?\d\d)?$/.exec(v);
  if (!d) return null;
  const n = Date.parse(`${d[1]}-${d[2]}-${d[3]}T${d[4] ?? '00'}:${d[5] ?? '00'}:${d[6] ?? '00'}${d[7] ?? ''}${d[8] ?? 'Z'}`);
  return Number.isFinite(n) ? { series: 'date', n } : null;
}

export function inRange(r: { from?: number | string; to?: number | string }, v: unknown) {
  const at = order(v);
  if (!at) return false;
  const a = r.from === undefined ? undefined : order(r.from), b = r.to === undefined ? undefined : order(r.to);
  if (a === null || b === null || (a && a.series !== at.series) || (b && b.series !== at.series)) return false;
  return (!a || at.n >= a.n) && (!b || at.n <= b.n);
}
