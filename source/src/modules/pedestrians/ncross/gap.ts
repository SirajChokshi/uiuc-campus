import type { WEdge, WNode } from '../network.ts';
import type { Rolling } from '../reactions/host.ts';
import { dist, type Sample } from '../util.ts';

const PACE = 1.7;
const FORESIGHT = 8;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

interface Whole { pts: number[]; at: number[]; len: number; pieces: number; both: boolean }
const known = new WeakMap<WEdge, Whole>();
const atCurb = (n: WNode) => n.edges.some((o) => o.kind !== 'crossing');

function whole(e: WEdge): Whole {
  let w = known.get(e);
  if (w) return w;
  let dir = atCurb(e.a) || !atCurb(e.b) ? 1 : -1, c = e, len = 0;
  const start = dir > 0 ? e.a : e.b, pts = [start.x, start.z], at = [0], used = [e];
  for (;;) {
    c.line.sample(dir > 0 ? c.len : 0, q);
    const n = dir > 0 ? c.b : c.a, hx = q.dx * dir, hz = q.dz * dir;
    len += c.len; pts.push(n.x, n.z); at.push(len);
    if (atCurb(n) || used.length > 8 || len > 45) break;
    let next: WEdge | null = null, score = 0.3, way = 1;
    for (const o of n.edges) {
      if (o.kind !== 'crossing' || used.includes(o)) continue;
      const d = o.a === n ? 1 : -1;
      o.line.sample(d > 0 ? 0 : o.len, q);
      const k = (q.dx * hx + q.dz * hz) * d;
      if (k > score) { score = k; next = o; way = d; }
    }
    if (!next) break;
    c = next; dir = way; used.push(c);
  }
  known.set(e, (w = { pts, at, len, pieces: used.length, both: atCurb(e.a) && atCurb(e.b) }));
  return w;
}

export function comingThrough(e: WEdge, cars: readonly Rolling[], waited: number, walk: boolean): boolean {
  if (!cars.length || e.deck) return false;
  const w = whole(e), P = w.pts, x0 = P[0], z0 = P[1];
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i], yields = c.v.driver === 'ai', sp = Math.abs(c.speed);
    if (yields ? w.pieces < 2 || c.small || sp < 3 || waited > 15 : sp < 1.5 || (c.small && sp < 4) || waited > 40) continue;
    const far = w.len + sp * FORESIGHT + c.hl;
    if (Math.abs(c.x - x0) > far || Math.abs(c.z - z0) > far) continue;
    for (let k = 1; k < w.at.length; k++) {
      const ax = P[k * 2 - 2], az = P[k * 2 - 1], len = dist(P[k * 2] - ax, P[k * 2 + 1] - az) || 1;
      const ux = (P[k * 2] - ax) / len, uz = (P[k * 2 + 1] - az) / len;
      const ox = ax - c.x, oz = az - c.z, lat = oz * c.mx - ox * c.mz, rate = uz * c.mx - ux * c.mz;
      if (Math.abs(rate) < 0.35) continue;
      const s = -lat / rate, slack = (c.hw + 0.5) / Math.abs(rate);
      if ((s < 0 && (k > 1 || s < -slack)) || (s > len && (k < w.at.length - 1 || s > len + slack))) continue;
      const ahead = (ox + ux * s) * c.mx + (oz + uz * s) * c.mz, arrive = (ahead - c.hl) / sp, gone = (ahead + c.hl + 1) / sp;
      if (gone < 0) break;
      let d = w.at[k - 1] + s * (w.at[k] - w.at[k - 1]) / len;
      if (w.both) d = Math.min(d, w.len - d);
      const reach = Math.max(0, d - slack) / PACE, clear = (w.both ? w.len - d + slack : d + slack) / PACE;
      if (yields) {
        if (arrive < (walk ? 2 : 3.5) && gone > reach - 1 && arrive < clear + 0.5) return true;
      } else if (gone > reach - 0.5 && arrive < Math.min(FORESIGHT, clear + (waited > 15 ? 0.5 : 1.5))) return true;
      break;
    }
  }
  return false;
}
