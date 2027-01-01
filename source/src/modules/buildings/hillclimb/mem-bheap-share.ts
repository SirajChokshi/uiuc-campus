import { isCampusGarage } from '../fixes/campus-center-garage.ts';
import { hasCampus } from '../fixes/pc-campus.ts';
import type { P3 } from '../mesh.ts';
import type { Model, Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import { isChapel } from '../realism/sites-chapel.ts';
import type { RoofPlan } from '../roof.ts';
import type { Style } from '../style.ts';


const EMPTY = Object.freeze([]) as unknown as never[];
const none = <T>(l: T[]): T[] => (l.length ? l : EMPTY);

const FITS: (keyof Fit)[] = ['cuts', 'panels', 'balconies', 'shades', 'crests', 'portals', 'dormers', 'bows', 'bands', 'crossings'];

const feats = new Map<string, Set<string>>();
function shareFeat(s: Style) {
  const key = s.feat.size ? [...s.feat].join(' ') : '';
  const had = feats.get(key);
  if (had) s.feat = had; else feats.set(key, s.feat);
}

let table = new Int32Array(256), seen: P3[] = [], used: number[] = [];
const bits = new Float64Array(3), words = new Int32Array(bits.buffer);

function weld(l: P3[]) {
  for (let i = 0; i < l.length; i++) {
    const p = l[i];
    if (p.length !== 3) continue;
    bits[0] = p[0]; bits[1] = p[1]; bits[2] = p[2];
    let h = Math.imul(words[0] ^ words[1], 0x9e3779b1) ^ Math.imul(words[2] ^ words[3], 0x85ebca6b) ^ Math.imul(words[4] ^ words[5], 0xc2b2ae35);
    h ^= h >>> 15;
    const mask = table.length - 1;
    for (let k = h & mask; ; k = (k + 1) & mask) {
      const at = table[k];
      if (!at) { seen.push(p); table[k] = seen.length; used.push(k); break; }
      const q = seen[at - 1];
      if (q === p) break;
      if (Object.is(q[0], p[0]) && Object.is(q[1], p[1]) && Object.is(q[2], p[2])) { l[i] = q; break; }
    }
  }
}

export function weldRoof(R: RoofPlan) {
  let n = R.ridges.length * 2;
  for (const f of R.faces) n += f.length;
  for (const w of R.walls) n += w.pts.length;
  for (const e of R.eaves) n += e.q.length;
  if (!n) return;
  if (n * 2 > table.length) { let c = table.length; while (c < n * 2) c *= 2; table = new Int32Array(c); }
  for (const f of R.faces) weld(f);
  for (const w of R.walls) weld(w.pts);
  for (const e of R.eaves) weld(e.q);
  for (const r of R.ridges) weld(r);
  for (const k of used) table[k] = 0;
  seen.length = used.length = 0;
}

function shareWall(w: Wall) {
  w.taken = none(w.taken);
  const f = w.fit as Record<keyof Fit, unknown[]> | undefined;
  if (f) for (const k of FITS) if (f[k] && !f[k].length) f[k] = EMPTY;
}

export function share(m: Model, settled: boolean) {
  if (!m.detail || m.site || hasCampus(m) || isCampusGarage(m.b) || isChapel(m.b)) return;
  for (const d of m.detail) {
    const R = d.roof;
    weldRoof(R);
    if (!settled) continue;
    R.faces = none(R.faces); R.walls = none(R.walls); R.flat = none(R.flat); R.ridges = none(R.ridges); R.eaves = none(R.eaves);
    for (const s of d.ids.keys()) shareFeat(s);
    shareFeat(d.style);
    for (const w of d.walls) { shareFeat(w.style); shareWall(w); }
    if (d.arcs) for (const A of d.arcs) { shareFeat(A.wall.style); shareWall(A.wall); }
  }
}
