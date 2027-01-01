import { calmCompany, waitingOnly } from '../../activities/casey-objective/calm.ts';

export interface Accompanied { company?: string; companyLead?: boolean }

export function companyOf(o: Accompanied | null | undefined, a?: { id?: string; kind?: string } | null): string[] {
  if (!o?.company) return [];
  return o.company.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => calmCompany(l, waitingOnly(l), a)).filter(Boolean);
}

export function wrapWords(s: string, most: number, width: (t: string) => number): string[] {
  const out: string[] = [];
  for (const para of s.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const more = line ? `${line} ${word}` : word;
      if (width(more) <= most) { line = more; continue; }
      if (line) out.push(line);
      line = word;
      while (line.length > 1 && width(line) > most) {
        let n = line.length - 1;
        while (n > 1 && width(line.slice(0, n)) > most) n--;
        out.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export interface TagLine { text: string; x: number; y: number; first: boolean }

export function tagLines(title: string, company: readonly string[], x: number, y: number, box: readonly [number, number, number, number], width: (t: string) => number, gap = 15): TagLine[] {
  const [l, t, r, b] = box, most = Math.max(80, Math.min(260, r - l - 16));
  const head = wrapWords(title, most, width), rest = company.flatMap((c) => wrapWords(c, most, width));
  const all = [...head, ...rest], tall = (all.length - 1) * gap;
  const half = Math.max(0, ...all.map(width)) / 2 + 6;
  const cx = Math.max(l + half, Math.min(r - half, x));
  let top = y + 22;
  if (top + tall > b - 10) top = y - 22 - tall;
  top = Math.max(t + 10, Math.min(b - 10 - tall, top));
  return all.map((text, i) => ({ text, x: cx, y: top + i * gap, first: i < head.length }));
}

export const shrinkTo = (need: number, room: number, least = 0.5) => (need <= room || need <= 0 ? 1 : Math.max(least, Math.floor((room / need) * 100) / 100));
