
import type { XZ } from '../../../../core/data.ts';
import type { Edge, Seg } from '../../graph.ts';
import type { Junction, Layout, Street } from '../../layout.ts';
import type { SignalPole } from '../../props.ts';
import { wayOf } from '../../tags.ts';
import { edgeDist } from '../../util.ts';

export type MastGround = (x: number, z: number, from: XZ) => boolean;

const CLEAR = 1;
const LANDING = 3;
const ARM = 16;

export const isCrossing = (e: Edge) => wayOf(e.tags) === 'crossing' || !!e.tags.crossing;
const walkable = (e: Edge) => e.cls === 'walk' && !e.hidden && !e.bridge;

interface Landing { a: XZ; b: XZ; hw: number; flat: boolean }

export class Corner {
  private landings: Landing[] = [];
  private walks: Seg[] = [];
  private drives: Seg[] = [];
  private rings: Junction[] = [];
  private L: Layout;

  constructor(L: Layout, x: number, z: number, r: number) {
    this.L = L;
    const streets = new Set<Street>(), marked: Landing[] = [];
    for (const s of L.g.segs.near(x, z, r + 20)) {
      const e = s.e, a = e.line.p[s.k], b = e.line.p[s.k + 1];
      if (e.hidden || e.bridge) continue;
      if (e.cls === 'drive') {
        if (e.line.probe(s.k, x, z).d > r + e.hw + 6) continue;
        this.drives.push(s); streets.add(L.streets[e.i]);
      } else if (walkable(e) && e.line.probe(s.k, x, z).d <= r + e.hw + 2) {
        if (isCrossing(e)) marked.push({ a, b, hw: Math.max(e.hw, 1), flat: false });
        else if (e.kind !== 'steps') this.walks.push(s);
      }
    }
    this.landings.push(...marked);
    for (const st of streets) for (const c of st.cross) {
      const [cx, cz, dx, dz] = st.e.line.at(c.s), hw = st.e.hw;
      if (Math.hypot(cx - x, cz - z) > hw + r + c.w) continue;
      for (const sg of [1, -1]) {
        const at = (o: number): XZ => [cx - dz * o * sg, cz + dx * o * sg];
        const mid = at(hw + 1);
        if (!marked.some((m) => gapOf(m, mid[0], mid[1]) < c.w / 2)) this.landings.push({ a: at(hw - 0.5), b: at(hw + LANDING), hw: c.w / 2, flat: true });
      }
    }
    for (const j of L.jGrid.near(x, z, r + 4)) this.rings.push(j);
  }

  landing(x: number, z: number) {
    let d = Infinity;
    for (const l of this.landings) d = Math.min(d, gapOf(l, x, z));
    return d;
  }

  blocks(x: number, z: number, keep = 1.2) {
    for (const s of this.walks) {
      const e = s.e, h = e.line.probe(s.k, x, z);
      if (h.d >= e.hw) continue;
      const st = this.L.streets[e.i];
      if (st.vis && !st.vis.some(([a, b]) => h.s >= a - 0.5 && h.s <= b + 0.5)) continue;
      if ((h.s <= 0.01 && e.a.edges.length < 2) || (h.s >= e.line.len - 0.01 && e.b.edges.length < 2)) continue;
      if (e.hw + h.d - 0.3 < Math.min(keep, e.hw * 2 - 0.3) || h.d < Math.min(0.6 * e.hw, 1)) return true;
    }
    return false;
  }

  curb(x: number, z: number) {
    let d = Infinity;
    for (const s of this.drives) d = Math.min(d, s.e.line.probe(s.k, x, z).d - s.e.hw);
    for (const j of this.rings) d = Math.min(d, edgeDist([j.ring], x, z));
    return d;
  }
}

function gapOf({ a, b, hw, flat }: Landing, x: number, z: number) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-9;
  const u = ((x - a[0]) * dx + (z - a[1]) * dz) / l, v = Math.abs(((z - a[1]) * dx - (x - a[0]) * dz) / l);
  const du = Math.max(-u, u - l, 0);
  if (flat) return du > 0 || v > hw ? Math.hypot(du, Math.max(v - hw, 0)) : -Math.min(hw - v, u, l - u);
  return Math.hypot(du, v) - hw;
}

const TRIES: [number, number, number][] = [];
for (let a = -16; a <= 20; a++) for (const o of [0, 0.6, -0.4, 1.2, 2, 3]) {
  if (a || o) TRIES.push([a * 0.5, o, Math.abs(a * 0.5) * (a < 0 ? 1.3 : 1) + Math.abs(o) * 2.5]);
}
TRIES.sort((p, q) => p[2] - q[2]);

export function seatMast(L: Layout, p: SignalPole, ground: MastGround): XZ | null {
  const { x, z } = p;
  if (L.onRoad(x, z) || L.jGrid.near(x, z, 40).some((j) => j.sig === p.c && j.y !== undefined)) return null;
  const C = new Corner(L, x, z, 11), gap = C.landing(x, z), stuck = C.blocks(x, z, 1);
  if (gap >= 0.3 && !stuck) return null;
  const tx = Math.sin(p.yaw), tz = Math.cos(p.yaw), far = Math.max(...p.heads), near = Math.min(...p.heads);
  const edge = Math.min(C.curb(x, z), 3), from: XZ = [x, z];
  let best: XZ | null = null, room = stuck ? -0.5 : gap + 0.3;
  for (const [a, o, cost] of TRIES) {
    if (o && (far + o > Math.max(ARM, far) || near + o < Math.min(1.5, near))) continue;
    const px = x + tx * a - tz * o, pz = z + tz * a + tx * o, g = C.landing(px, pz);
    if (g < CLEAR && (g <= room || cost > 8)) continue;
    if (C.blocks(px, pz)) continue;
    const c = C.curb(px, pz);
    if (c < 0.7 || c > Math.max(3.5, edge + Math.max(o, 0) + 0.8)) continue;
    if (L.onRoad(px, pz, 0.7) || L.inLane(px, pz, 0.7) || !ground(px, pz, from)) continue;
    if (g >= CLEAR) return [px, pz];
    room = g; best = [px, pz];
  }
  return best;
}
