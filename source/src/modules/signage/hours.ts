export type Hours = [number, number][];

const DAY = '(?:mo|tu|we|th|fr|sa|su)[a-z]*\\.?';

function clock(h: string, m: string | undefined, ap: string | undefined): number {
  let v = Number(h) + (m ? Number(m) / 60 : 0);
  if (ap) { const pm = ap[0].toLowerCase() === 'p'; v %= 12; if (pm) v += 12; }
  return v;
}

export function parseHours(src: string | undefined | null): Hours | undefined {
  if (typeof src !== 'string' || !src.trim()) return undefined;
  const s = src.toLowerCase();
  if (/24\s*\/\s*7|24 hours|open 24/.test(s)) return [[0, 24]];
  const t = '(\\d{1,2})(?::(\\d{2}))?\\s*(a\\.?m\\.?|p\\.?m\\.?)?';
  const re = new RegExp(`${t}\\s*(?:-|–|—|to)\\s*${t}`, 'g');
  let best: Hours | undefined, bestDays = -1;
  for (const rule of s.split(/;|\n|\|/)) {
    const out: Hours = [];
    for (const m of rule.matchAll(re)) {
      if (!m[2] && !m[3] && !m[6]) continue;
      let ap1 = m[3], ap2 = m[6];
      if (ap2 && !ap1) ap1 = ap2[0] === 'p' && (Number(m[1]) % 12) > (Number(m[4]) % 12) ? 'am' : ap2;
      let a = clock(m[1], m[2], ap1), b = clock(m[4], m[5], ap2);
      if (a > 24 || b > 48) continue;
      if (b <= a) b += 24;
      out.push([a, b]);
    }
    if (!out.length) continue;
    const days = (['mo', 'tu', 'we', 'th', 'fr', 'sa', 'su']);
    let n = 0;
    const span = new RegExp(`(${DAY})\\s*-\\s*(${DAY})`).exec(rule);
    if (span) n = ((days.indexOf(span[2].slice(0, 2)) - days.indexOf(span[1].slice(0, 2)) + 7) % 7) + 1;
    else n = (rule.match(new RegExp(`\\b${DAY}`, 'g')) ?? []).length || 7;
    if (n > bestDays) { best = out; bestDays = n; }
  }
  return best;
}

export const isOpen = (h: Hours, t: number) => h.some(([a, b]) => (t >= a && t < b) || (t + 24 >= a && t + 24 < b) || (t - 24 >= a && t - 24 < b));
