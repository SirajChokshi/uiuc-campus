
const SHORT: [RegExp, string][] = [
  [/\bLaboratory\b/gi, 'Lab'], [/\bLaboratories\b/gi, 'Labs'], [/\bDepartment\b/gi, 'Dept.'], [/\bAdministrat(ion|ive)\b/gi, 'Admin'], [/\bInternational\b/gi, "Int'l"],
  [/\bConference Room\b/gi, 'Conference'], [/\bUniversity of Illinois\b/gi, 'Illinois'], [/\bTechnology\b/gi, 'Tech'], [/\b and \b/gi, ' & '], [/\bAssociation\b/gi, 'Assoc.'],
];

export function signText(s: string, max = 28): string {
  let t = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const most = Math.max(44, Math.round(max * 1.8));
  t = t.replace(/\s*[([][^)\]]*[)\]]/g, '').trim() || t;
  if (t.length > most) t = t.split(/\s[–—-]\s|[;:]\s/)[0];
  for (const [re, to] of SHORT) if (t.length > most) t = t.replace(re, to);
  if (t.length <= most) return t;
  const cut = t.slice(0, most + 1).replace(/\s+\S*$/, '');
  return (cut.length > max / 2 ? cut : t.slice(0, most)).replace(/(?:[\s,&/-]+|\s+(?:of|the|for|in|on|at|to|with|a))+$/i, '');
}

export function twoLines(s: string): [string, string] | null {
  const words = s.split(' ');
  if (words.length < 2) return null;
  let best = 1, bs = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' '), k = Math.max(a.length, b.length);
    if (k < bs) { bs = k; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

export function drawLong(g: CanvasRenderingContext2D, w: number, h: number, text: string, sub: string | undefined, em: (s: string, weight: number) => number): boolean {
  const room = w - 14, size = (s: string, most: number, weight: number) => Math.min(most, room / (em(s, weight) || 1));
  const put = (s: string, px: number, y: number, weight: number) => { g.font = `${weight} ${Math.floor(px)}px Helvetica, Arial, sans-serif`; g.fillText(s, w / 2, y); };
  if (!sub) {
    const lines = twoLines(text);
    if (!lines || text.length <= 20) return false;
    const one = size(text, h * 0.56, 600), two = Math.min(size(lines[0], h * 0.36, 600), size(lines[1], h * 0.36, 600));
    if (two < one * 1.15) return false;
    put(lines[0], two, h * 0.31, 600); put(lines[1], two, h * 0.72, 600);
    return true;
  }
  const lines = twoLines(sub);
  if (!lines || sub.length <= 20) return false;
  const two = Math.min(size(lines[0], h * 0.22, 500), size(lines[1], h * 0.22, 500));
  if (two < size(sub, h * 0.24, 500) * 1.15) return false;
  put(text, size(text, h * 0.36, 700), h * 0.25, 700);
  put(lines[0], two, h * 0.6, 500); put(lines[1], two, h * 0.85, 500);
  return true;
}
