import type { XZ } from '../../../core/data.ts';
import { tread, type Beat, type Built, type Guide, type Led, type Spot } from '../bugactors/guide.ts';
import { dist, Path } from '../nav.ts';

interface Walk { pts: Spot[]; i: number; state: string; off: number; path: Path }
interface Inner {
  K: Beat; now: number; court: unknown; shut: { x: number; z: number; until: number } | null;
  walks: Map<Led, Walk>; bound: Map<Led, unknown>; watch: WeakMap<Led, { rest: number; t: number }>;
  end(c: Led, rest?: number): boolean;
}
interface Snag extends Spot { n: number; until: number; dodges: number; qx: number; qz: number }

const REST = 15;
const gap = (a: Spot, b: Spot) => dist(a.x, a.z, b.x, b.z);

function steps(B: Built, o: Spot, t: Spot) {
  const l = gap(o, t);
  if (l < 0.05) return true;
  const ux = (t.x - o.x) / l, uz = (t.z - o.z) / l, k = Math.min(l, 0.3), f = B.floor(o.x + ux * 0.1, o.y, o.z + uz * 0.1);
  return !Number.isNaN(f) && B.open(o.x, o.z, o.x + ux * k, o.z + uz * k, Math.max(o.y, f));
}

export function aside(B: Built, o: Spot, t: Spot): [Spot, Spot] | null {
  const l = gap(o, t);
  if (l < 0.3) return null;
  const ux = (t.x - o.x) / l, uz = (t.z - o.z) / l, k = Math.min(1, 2.5 / l), taken = B.parked(o.x, o.z, 6);
  for (const r of [0.5, 0.9, 1.4]) for (const back of [0, 0.6]) for (const s of [1, -1]) {
    const x = o.x - uz * r * s - ux * back, z = o.z + ux * r * s - uz * back, y = tread(B, o, x, z, taken);
    if (Number.isNaN(y) || B.wet(x, z)) continue;
    const p = { x, y, z };
    if (!steps(B, o, p)) continue;
    for (const [ax, az] of [[o.x + (t.x - o.x) * k, o.z + (t.z - o.z) * k], [o.x + (t.x - o.x) * k - uz * r * s, o.z + (t.z - o.z) * k + ux * r * s]]) {
      const on = { x: ax, y: tread(B, p, ax, az, taken), z: az };
      if (!Number.isNaN(on.y) && !B.wet(ax, az) && steps(B, p, on)) return [p, on];
    }
  }
  return null;
}

export function keepGoing(guide: Guide, clear: (ax: number, az: number, bx: number, bz: number, y: number, half: number) => boolean) {
  const G = guide as unknown as Inner, B = G.K.B;
  let half = 0.2;
  B.open = (ax, az, bx, bz, y) => clear(ax, az, bx, bz, y, half);
  const snags = new WeakMap<Led, Snag>();
  const tally = { dodged: 0, dropped: 0 };
  const barred = (c: Led) => {
    const s = snags.get(c);
    if (!s || s.until <= G.now || c.state !== 'chase') return false;
    const q = G.K.player().position;
    return dist(q.x, q.z, s.qx, s.qz) < 8;
  };
  const snag = (c: Led) => {
    let s = snags.get(c);
    if (!s || gap(s, c.position) > 3) snags.set(c, (s = { x: c.position.x, y: c.position.y, z: c.position.z, n: 0, until: 0, dodges: 0, qx: 0, qz: 0 }));
    return s;
  };

  const planned = guide.planned.bind(guide);
  guide.planned = (c) => { if (!barred(c)) planned(c); };

  const move = guide.move.bind(guide);
  guide.move = (c, dt) => {
    if (barred(c)) {
      if (G.walks.has(c)) G.end(c);
      G.bound.delete(c);
      return false;
    }
    const o = c.position, w = G.walks.size ? G.walks.get(c) : undefined;
    if (w && w.off > 0.1 && c.wait <= 0 && w.pts[w.i]) {
      const s = snag(c);
      const j = gap(o, w.pts[w.i]) < 1.5 && w.i < w.pts.length - 1 ? w.i + 1 : w.i, t = w.pts[j];
      const to = s.dodges < 3 ? aside(B, o, t) : null;
      if (to) {
        s.dodges++; tally.dodged++;
        w.pts = [...w.pts.slice(0, w.i), { x: o.x, y: o.y, z: o.z }, to[0], ...(gap(to[1], t) > 0.3 ? [to[1]] : []), ...w.pts.slice(j)];
        w.i++; w.off = 0;
        w.path = c.path = new Path(w.pts.map((p): XZ => [p.x, p.z])); c.s = 0;
      } else s.dodges = 3;
    }
    const stuck = !!w && w.off > 0.5;
    if (w) half = 0.15;
    const led = move(c, dt);
    half = 0.2;
    if (stuck && !G.walks.has(c) && c.state === 'chase' && w!.state === 'chase') {
      const s = snag(c);
      G.court = null;
      if (++s.n >= 2) {
        tally.dropped++;
        s.until = G.now + REST; s.n = s.dodges = 0;
        const q = G.K.player().position, k = G.watch.get(c);
        s.qx = q.x; s.qz = q.z;
        G.shut = { x: q.x, z: q.z, until: s.until };
        if (k) { k.t = 0; k.rest = s.until; }
      }
    }
    return led;
  };
  return tally;
}
