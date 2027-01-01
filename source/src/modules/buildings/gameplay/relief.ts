import { MeshBuf, pt2, type P3 } from '../mesh.ts';
import type { Door, Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { isGeneric } from '../style.ts';
import { engaged } from './engaged.ts';
import { along as local, authored, layBumps, open, type Bump } from './flanks.ts';

const LEAST = 0.25, MOST = 0.7;
const KINDS = ['piers', 'fins', 'pilotis'];

interface Member { e: Edge; s0: number; s1: number; y0: number; y1: number; o1: number }

class Recorder extends MeshBuf {
  got: Member[] = [];
  top = 0;
  constructor() { super(64); }
  override v() { return 0; }
  override tri() {}
  override face(_p: P3[]) {}
  override wall() {}
  override cap() {}
  override sweep() {}
  override cyl() {}
  private note(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
    if (o1 < LEAST - 1e-6 || o1 > MOST || o0 > 0.3 || y0 > this.top || y1 - y0 < 1.2 || s1 - s0 > 2 || s1 - s0 < 0.05) return;
    this.got.push({ e, s0, s1, y0, y1, o1 });
  }
  private cut(e: Edge, s0: number, s1: number, y0: number, y1: number) {
    return this.cuts?.e === e && this.cuts.list.some((k) => (!k.coat || k.blank) && k.s0 < s1 && k.s1 > s0 && k.y0 < y1 && k.y1 > y0);
  }
  override relief(e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite = false) {
    if (this.cut(e, s0, s1, y0, y1)) super.relief(e, s0, s1, y0, y1, d, lite);
    else this.note(e, s0, s1, y0, y1, 0, d);
  }
  override ebox(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
    if (this.cut(e, s0, s1, y0, y1)) super.ebox(e, s0, s1, y0, y1, o0, o1, open);
    else this.note(e, s0, s1, y0, y1, o0, o1);
  }
  override box(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, ux = 1, uz = 0) {
    if (y0 > this.top || sy < 1.2) return;
    const w = this.wallAt(cx, cz, ux, uz);
    if (!w) return;
    const [s, o] = local(w.e, [cx, cz]);
    this.note(w.e, s - sx / 2, s + sx / 2, y0, y0 + sy, o - sz / 2, o + sz / 2);
  }
  walls: Wall[] = [];
  private wallAt(x: number, z: number, ux: number, uz: number) {
    return this.walls.find((w) => {
      if (w.e.tx * ux + w.e.tz * uz < 0.999) return false;
      const [s, o] = local(w.e, [x, z]);
      return s >= 0 && s <= w.e.len && o > 0 && o < MOST;
    });
  }
}

function crowds(o: Door, k: Member) {
  const [s, d] = local(o.wall.e, pt2(k.e, (k.s0 + k.s1) / 2, k.o1 / 2)), half = (k.s1 - k.s0) / 2 + k.o1 / 2, out = d - (o.seat ?? 0);
  const deck = o.kind === 'porch' || o.kind === 'portico' || o.kind === 'vestibule';
  const wide = (deck ? Math.max(o.span, o.w + 1) / 2 + 0.3 : o.w / 2 + 0.8) + (o.ramp && o.rise > 0.1 ? Math.min(o.rise * 8, 10) + 0.5 : 0);
  return Math.abs(s - o.s) < wide + half && out > -1 && out < (deck ? o.depth : 1.5) + o.rise * 2 + 1.5;
}

let rec: Recorder | undefined;

const hasRelief = (m: Model, i: number) => {
  const d = m.detail![i];
  return m.masses[i].grounded && d.style.arch !== 'canopy' &&
    ((d.style.arch === 'parking' && isGeneric(m.b)) || [...d.ids.keys()].some((s) => KINDS.some((k) => s.feat.has(k))));
};

export function solidRelief(col: MeshBuf, m: Model, lay: (into: MeshBuf, part: number) => void) {
  if (authored(m)) return;
  const bumps: Bump[] = [];
  engaged(m, bumps);
  for (let i = 0; i < m.masses.length; i++) {
    if (!hasRelief(m, i)) continue;
    const r = (rec ??= new Recorder()), walls = new Map<Edge, Wall>();
    r.top = -Infinity; r.got = []; r.cuts = null;
    for (const w of m.detail![i].walls) {
      if (w.arc || w.ring || w.fit?.balconies.some((b) => b.access)) continue;
      walls.set(w.e, w);
      for (const run of w.runs) r.top = Math.max(r.top, run.g1 + 1);
    }
    r.walls = [...walls.values()];
    lay(r, i);
    for (const k of r.got) {
      const w = walls.get(k.e), mid = (k.s0 + k.s1) / 2, run = w?.runs.find((u) => mid >= u.s0 && mid <= u.s1);
      if (!w || !run) continue;
      const g = (run.g0 + run.g1) / 2;
      if (k.y0 > g + 0.9 || k.y1 < g + 1.2) continue;
      if (w.taken.some(([a, b]) => k.s1 > a - 0.3 && k.s0 < b + 0.3)) continue;
      if (w.fit?.portals.some((p) => k.s1 > p.s0 - 0.5 && k.s0 < p.s1 + 0.5)) continue;
      if (m.doors!.some((o) => crowds(o, k))) continue;
      if (!open(m, pt2(k.e, mid, k.o1 / 2), Math.max((k.s1 - k.s0) / 2, k.o1 / 2))) continue;
      const lo = Math.min(k.y0, run.g0 - 0.3);
      bumps.push({ e: k.e, s0: k.s0, s1: k.s1, d: k.o1, y0: lo, y1: Math.min(k.y1, Math.max(run.g1 + 3, lo + 2)), lo: run.s0, hi: run.s1 });
    }
    r.got = []; r.walls = []; r.cuts = null;
  }
  if (bumps.length) layBumps(col, m, bumps);
}
