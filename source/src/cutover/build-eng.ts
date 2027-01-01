declare const __CUT_OFF__: string[] | undefined;

export function engineQuery(asked: string | null, off: string[] = typeof __CUT_OFF__ === 'undefined' ? [] : __CUT_OFF__): string | null {
  if (!off.length) return asked;
  const q = asked ?? '';
  const p = new URLSearchParams(q), list = (k: string) => (p.get(k) ?? '').split(/[+,\s]+/).filter(Boolean);
  const on = list('on'), now = list('off'), more = off.filter((s) => !on.includes(s) && !now.includes(s));
  if (!more.length && !p.has('on')) return q;
  if (!q) return `off=${more.join(',')}`;
  p.delete('on');
  if (more.length) p.set('off', [...now, ...more].join(','));
  return p.toString().replaceAll('%2C', ',');
}
