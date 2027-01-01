

import type { MeshBuf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';
import { MODE, TRIM, type Win } from '../../../style.ts';
import { archOf, type Opening } from '../../brickwork-openings.ts';
import { PROUD } from '../../facades-mesh.ts';

const SKIN = 256;
const casters = (w: Win) => w.trimBits & (w.mode === MODE.punched ? TRIM.surround | TRIM.lintel : TRIM.surround);
const SLACK = 0.04;

interface Held { w: Win; twins: Map<number, number> }

export class Twins {
  private held = new Map<number, Held>();
  private lend: (skin: number, w: Win) => number;
  constructor(lend: (skin: number, w: Win) => number) { this.lend = lend; }

  note(id: number, w: Win) {
    if (!id) return id;
    if (w.trimBits & SKIN && casters(w)) this.held.set(id, { w, twins: new Map() });
    else this.held.delete(id);
    return id;
  }
  of(id: number) { return this.held.get(id)?.w; }
  without(id: number, drop: number) {
    const h = this.held.get(id);
    if (!h || !(drop &= h.w.trimBits)) return id;
    let t = h.twins.get(drop);
    if (t === undefined) {
      t = this.lend(id, { ...h.w, trimBits: h.w.trimBits & ~drop });
      if (!t) return id;
      h.twins.set(drop, t);
    }
    return t;
  }
}

class Laid {
  t: Float64Array; n = 0;
  constructor(m: MeshBuf, e: Edge, from: number) {
    const f = m.f, I = m.idx, t = (this.t = new Float64Array(((m.ni - from) / 3) * 13));
    for (let i = from; i < m.ni; i += 3) {
      const o = this.n * 13;
      for (let k = 0; k < 3; k++) {
        const v = I[i + k] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1];
        this.t[o + k * 3] = dx * e.tx + dz * e.tz; this.t[o + k * 3 + 1] = f[v + 1]; this.t[o + k * 3 + 2] = dx * e.nx + dz * e.nz;
      }
      if (Math.abs((t[o + 3] - t[o]) * (t[o + 7] - t[o + 1]) - (t[o + 4] - t[o + 1]) * (t[o + 6] - t[o])) <= 1e-7) continue;
      t[o + 9] = Math.min(t[o], t[o + 3], t[o + 6]); t[o + 10] = Math.max(t[o], t[o + 3], t[o + 6]);
      t[o + 11] = Math.min(t[o + 1], t[o + 4], t[o + 7]); t[o + 12] = Math.max(t[o + 1], t[o + 4], t[o + 7]);
      this.n++;
    }
  }
  covers(s: number, y: number, proud = 0.004) {
    const t = this.t;
    for (let o = 0, end = this.n * 13; o < end; o += 13) {
      if (s < t[o + 9] || s > t[o + 10] || y < t[o + 11] || y > t[o + 12]) continue;
      const ax = t[o], ay = t[o + 1], bx = t[o + 3] - ax, by = t[o + 4] - ay, cx = t[o + 6] - ax, cy = t[o + 7] - ay, px = s - ax, py = y - ay;
      const d = bx * cy - by * cx, u = (px * cy - py * cx) / d, v = (bx * py - by * px) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
      if (t[o + 2] + u * (t[o + 5] - t[o + 2]) + v * (t[o + 8] - t[o + 2]) > proud) return true;
    }
    return false;
  }
  reaches(s: number, y: number, dx: number, dy: number, reach: number, proud = 0.004) {
    const x = s + dx * reach, z = y + dy * reach;
    return this.covers(x, z, proud) || this.covers(x - dy * 0.015, z + dx * 0.015, proud) || this.covers(x + dy * 0.015, z - dx * 0.015, proud);
  }
}

interface Strays { all: number; below: number }

const archJamb = (w: Win, bay: number) => Math.min(Math.min(0.2, Math.max(0.08, (bay - w.w) / 2)), Math.max(0.06, w.floorH - w.sill - w.h - 0.02));

function straysOf(w: Win, bay: number, O: Opening, laid: Laid): Strays {
  const n = Math.max(1, w.group), pitch = w.w / n, gap = n > 1 ? 0.12 : 0, hw = pitch / 2 - gap, hh = w.h / 2;
  const side = (bay - w.w) / 2, above = w.floorH - w.sill - w.h, cy = O.y + hh, cx = O.s - w.w / 2 + pitch / 2;
  const arched = w.mode === MODE.arched || w.mode === MODE.pointed, round = w.mode === MODE.round;
  let all = 0, below = 0;
  if (w.trimBits & TRIM.surround) {
    const j = round ? Math.min(0.2, hw * 0.25) : arched ? archJamb(w, bay) : Math.min(0.11, side);
    const r = j - SLACK;
    let bare = 0, tried = 0;
    const probe = (x: number, y: number, dx: number, dy: number, reach = r) => { if (reach <= 0.01) return; tried++; if (!laid.reaches(cx + x, cy + y, dx, dy, reach)) bare++; };
    if (round) for (let k = 0; k < 8; k++) { const a = (k + 0.5) * (Math.PI / 4), c = Math.cos(a), s = Math.sin(a); probe(c * hw, s * hh, c, s); }
    else if (arched) {
      const A = archOf(w, hw);
      for (const t of [0.12, 0.3, 0.42]) { const q = A.at(t); probe(q.a[0], q.a[1], q.n[0], q.n[1]); }
      const leg = A.sp + hh;
      if (leg > 0.3) for (const t of [0.3, 0.75]) probe(-hw, -hh + leg * t, -1, 0);
    } else {
      probe(-hw, -hh * 0.4, -1, 0); probe(-hw, hh * 0.4, -1, 0);
      probe(hw * 0.3, hh, 0, 1, Math.min(0.11, above - 0.01) - SLACK);
    }
    if (bare && bare * 3 >= tried) all |= TRIM.surround;
    else if (arched && r > 0.01 && !laid.covers(cx + hw * 0.3, O.y - r)) below |= TRIM.surround;
  }
  if (w.trimBits & TRIM.lintel && w.mode === MODE.punched) {
    const lh = Math.min(PROUD.lintelH, above - 0.04);
    if (lh > 0.05) {
      const proud = O.lift + PROUD.lintel / 2;
      let bare = 0;
      for (const t of [-0.7, -0.35, 0.35, 0.7]) if (!laid.reaches(O.s + t * w.w * 0.5, O.y + w.h, 0, 1, lh - SLACK, proud)) bare++;
      if (bare >= 2) all |= TRIM.lintel;
    }
  }
  return { all, below };
}

interface Cell { v0: number; skin: number; s: number; lo: number; bay: number; e: Edge }

export class Claimed {
  private m: MeshBuf;
  private twins: Twins;
  private starts = new Map<Opening, number>();
  private own: (Cell & { S: Strays })[] = [];
  private seen = new Map<string, Strays>();
  private from = 0;
  constructor(m: MeshBuf, twins: Twins) { this.m = m; this.twins = twins; }

  claim(O: Opening) { if (casters(O.win)) this.starts.set(O, this.m.nv); }
  begin() { this.from = this.m.ni; }

  cased(m: MeshBuf, e: Edge, skin: number, bay: number, lo: number, width: number) {
    const w = this.twins.of(skin), f = m.f, last = (m.nv - 1) * 10;
    if (m !== this.m || !w || (w.mode !== MODE.arched && w.mode !== MODE.pointed) || f[last + 9] !== skin) return;
    const narrow = archJamb(w, bay) - width > SLACK;
    if (!narrow && !(w.trimBits & TRIM.sill)) return;
    const along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    const s = along(last) - f[last + 6] + (Math.floor((f[last + 6] + 0.01) / bay) + 0.5) * bay, prev = this.own[this.own.length - 1];
    if (prev && prev.e === e && prev.lo === lo && Math.abs(prev.s - s) < 0.01) return;
    let v0 = m.nv;
    while (v0 >= 4 && f[(v0 - 4) * 10 + 9] === skin && Math.abs(along((v0 - 4) * 10) + along((v0 - 2) * 10) - 2 * s) < bay && Math.abs(f[(v0 - 4) * 10 + 1] + f[(v0 - 2) * 10 + 1] - (2 * (lo - w.sill) + w.floorH)) < w.floorH) v0 -= 4;
    this.own.push({ v0, skin, s, lo, bay, e, S: narrow ? { all: TRIM.surround, below: 0 } : { all: 0, below: TRIM.surround } });
  }

  settle() {
    for (const c of this.own) { const w = this.twins.of(c.skin); if (w) this.swap(c, this.endOf(c, w), c.S); }
    this.own = [];
  }

  laid(O: Opening, e: Edge) {
    const v0 = this.starts.get(O);
    if (v0 === undefined) return;
    const skin = this.m.f[v0 * 10 + 9], row = this.twins.of(skin);
    if (!row) return;
    const key = `${skin} ${O.bay.toFixed(2)} ${O.head} ${O.kind} ${Math.min(O.side, 0.6).toFixed(2)} ${Math.min(O.above, 0.6).toFixed(2)} ${O.wall.s} ${O.lift}`;
    let S = this.seen.get(key);
    if (!S) this.seen.set(key, (S = straysOf(row, O.bay, O, new Laid(this.m, e, this.from))));
    if (!S.all && !S.below) return;
    const c = { v0, skin, s: O.s, lo: O.y, bay: O.bay, e };
    this.swap(c, this.endOf(c, row), S);
  }

  private endOf({ v0, skin, s: mid, lo, bay, e }: Cell, w: Win) {
    const f = this.m.f, s0 = mid - bay / 2 - 0.01, s1 = mid + bay / 2 + 0.01, y0 = lo - w.sill - 0.01, y1 = lo - w.sill + w.floorH + 0.01;
    const inside = (v: number) => {
      const k = v * 10, dx = f[k] - e.a[0], dz = f[k + 2] - e.a[1], s = dx * e.tx + dz * e.tz, y = f[k + 1];
      return s > s0 && s < s1 && y > y0 && y < y1 && Math.abs(dx * e.nx + dz * e.nz) < 1;
    };
    let v = v0, stop = Math.min(this.m.nv, v0 + 4000);
    for (; v < stop; v++) {
      const st = f[v * 10 + 9];
      if (st <= 0) continue;
      stop = Math.min(this.m.nv, v + 4000);
      if (!inside(v) || (st === skin && v + 2 < stop && f[v * 10 + 29] === skin && !inside(v + 2))) break;
    }
    return v;
  }

  private swap({ v0, skin, lo }: Cell, v1: number, S: Strays) {
    const m = this.m, f = m.f;
    const twin = (drop: number) => { const t = drop ? this.twins.without(skin, drop) : skin; if (t !== skin) m.drips?.alias(v0, t, skin); return t; };
    const all = twin(S.all), low = S.below ? twin(S.all | S.below) : all;
    const first = f[v0 * 10 + 21] <= lo + 0.005 ? v0 + 4 : v0;
    for (let v = v0; v < v1; v++) if (f[v * 10 + 9] === skin) f[v * 10 + 9] = v < first ? low : all;
  }
}
