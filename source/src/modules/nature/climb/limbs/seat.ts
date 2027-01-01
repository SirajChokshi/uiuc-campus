
import type { Kind } from '../../realism/trees-species.ts';

interface Vec { x: number; y: number; z: number }
interface Limb { pts: Vec[]; level: number; parent: Limb | null; at: number }
interface Lobe { at: Vec; limb: Limb | null }
export interface Frame { s: Kind; H: number; y0: number; limbs: Limb[]; lobes: Lobe[] }

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function alongStem(stem: { pts: Vec[] }, y: number): number {
  const P = stem.pts, n = P.length - 1;
  if (y <= P[0].y) return 0;
  for (let i = 0; i < n; i++) if (y <= P[i + 1].y) return (i + (y - P[i].y) / Math.max(1e-6, P[i + 1].y - P[i].y)) / n;
  return 1;
}

export function lowestBough(s: Kind, y0: number): number {
  return Math.min(y0, 2.2) + s.card * (s.leaf === 'pine' ? 0.4 : s.leaf === 'spruce' ? 0.15 : 0.3);
}

export function seatBoughs({ s, H, y0, limbs, lobes }: Frame) {
  if (!s.whorls) return;
  const boughs = limbs.filter((l) => l.level === 1 && l.parent?.level === 0);
  if (!boughs.length) return;
  const low = lowestBough(s, y0), from = Math.min(...boughs.map((l) => l.pts[0].y));
  if (from >= low) return;
  const rings = boughs[0].parent!.pts, top = rings[rings.length - 1].y;
  const keep = Math.min(top, low + Math.max(s.card * 3, (low - from) * 3)), span = keep - low;
  const k = Math.min(1, (keep - from) / span - 1);
  const seated = (y: number) => { const u = sat((keep - y) / (keep - from)); return keep - span * (u + k * u * (1 - u)); };

  const on = new Map<Limb, Lobe[]>();
  for (const lb of lobes) if (lb.limb) { const list = on.get(lb.limb); if (list) list.push(lb); else on.set(lb.limb, [lb]); }

  for (const l of boughs) {
    const o = l.pts[0], e = l.pts[l.pts.length - 1], y = o.y;
    if (y >= keep) continue;
    const to = seated(y), len = Math.max(0.1, Math.hypot(e.x - o.x, e.z - o.z));
    const t = sat((y - y0) / (H - y0)), natural = len * (s.rise * 0.6 + t * 0.7 - 0.15);
    const steep = e.y - y - natural, climb = y < low && steep > s.card * 0.15 ? steep : 0;
    const move = (p: Vec) => {
      const w = sat((Math.hypot(p.x - o.x, p.z - o.z) / len) * 1.5);
      p.y += to - y - climb * w;
    };
    const mine = on.get(l) ?? [];
    for (const lb of mine) move(lb.at);
    for (const p of l.pts) if (p !== o) move(p);
    o.y = to;
    l.at = alongStem(l.parent!, to);
  }
}
