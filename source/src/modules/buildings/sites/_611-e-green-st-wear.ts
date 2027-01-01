
import { CAPPED, SKIN } from '../realism/facades.ts';
import { LONGEST } from '../realism/facades-drip.ts';
import { MODE, type Edge, type MassSite, type MeshBuf, type Surf, type Win } from './_api.ts';

export interface Wash {
  s0: number; s1: number; top: number; len: number;
  body?: number;
}

interface Rect { s0: number; s1: number; y0: number; y1: number }
interface Quad extends Rect { t: number; v: number; src: Float32Array }

const HALF = 0.5, STOREY = 64, SPREAD = 1.18;

const rows = new WeakMap<object, Map<string, number>>();

function rowFor(k: MassSite, like: Win, even: boolean, seed: number, ground: number) {
  const key = `g611-wash|${even ? 1 : 0}|${seed}|${ground.toFixed(2)}`;
  let held = rows.get(k.kit);
  if (!held) rows.set(k.kit, (held = new Map()));
  const hit = held.get(key);
  if (hit !== undefined) return hit;
  const win: Win = { ...like, mode: even ? MODE.ribbon : MODE.punched, floorH: STOREY, w: HALF * 2, h: 1, sill: STOREY - 2, recess: 0.16, cols: 1, rows: 1,
    trimBits: SKIN | CAPPED, band: 0, group: 1, lift: 0, lit: 0, uneven: 0, seed, base: ground };
  delete win.deep; delete win.barred; delete win.splay; delete win.slab;
  const id = k.kit.id(key, win);
  held.set(key, id);
  return id;
}

function quadsOn(m: MeshBuf, e: Edge, Y: number, surf: number, from: number, to: number): Quad[] {
  const f = m.f, C = m.c, I = m.idx, out: Quad[] = [], ex = e.a[0], ez = e.a[1], nx = e.nx, nz = e.nz, tx = e.tx, tz = e.tz;
  for (let t = m.ni - 6, stop = Math.max(0, m.ni - 30000); t >= stop; t -= 3) {
    const v = I[t];
    if (C[v * 4 + 3] !== surf || I[t + 1] !== v + 1) continue;
    const i = v * 10, ax = f[i] - ex, az = f[i + 2] - ez, off = ax * nx + az * nz;
    if (off > 0.004 || off < -0.004 || f[i + 3] * nx + f[i + 5] * nz < 0.45) continue;
    if (f[i + 9] !== 0 || I[t + 5] !== v + 3 || I[t + 3] !== v) continue;
    const y0 = f[i + 1] - Y, y1 = f[i + 21] - Y;
    if (y1 <= from || y0 >= to || y1 - y0 < 0.01 || Math.abs(f[i + 11] - f[i + 1]) > 1e-3 || Math.abs(f[i + 31] - f[i + 21]) > 1e-3) continue;
    const bx = f[i + 20] - ex, bz = f[i + 22] - ez;
    if (Math.abs(bx * nx + bz * nz) > 0.004) continue;
    const s0 = ax * tx + az * tz, s1 = bx * tx + bz * tz;
    if (s0 < -0.01 || s1 > e.len + 0.01 || s1 - s0 < 0.01) continue;
    out.push({ t, v, s0, s1, y0, y1, src: f.slice(i, i + 40) });
    t -= 3;
  }
  return out;
}

function less(a: Rect, b: Rect, out: Rect[]) {
  if (b.y0 - a.y0 > 1e-3) out.push({ s0: a.s0, s1: a.s1, y0: a.y0, y1: b.y0 });
  if (a.y1 - b.y1 > 1e-3) out.push({ s0: a.s0, s1: a.s1, y0: b.y1, y1: a.y1 });
  if (b.s0 - a.s0 > 1e-3) out.push({ s0: a.s0, s1: b.s0, y0: b.y0, y1: b.y1 });
  if (a.s1 - b.s1 > 1e-3) out.push({ s0: b.s1, s1: a.s1, y0: b.y0, y1: b.y1 });
}

export function weather(k: MassSite, e: Edge, wall: Surf, washes: Wash[], course = false, join = Infinity, under = Infinity) {
  const m = k.m, drips = m.drips, Y = k.model.base;
  if (k.lod > 0 || !k.fine) return;
  const live = drips ? washes : washes.filter((w) => w.body);
  const span = (w: Wash): Rect => {
    const c = (w.s0 + w.s1) / 2, h = ((w.s1 - w.s0) / 2) * SPREAD;
    return { s0: c - h, s1: c + h, y0: w.top - Math.min(LONGEST, w.len), y1: w.top };
  };
  const cells = live.map(span);
  const one = join < Infinity, lo = Math.min(join, ...cells.map((c) => c.y0)), hi = one ? Infinity : Math.max(...cells.map((c) => c.y1));
  const keep = [m.col, m.surf, m.style, m.bay], wet: { q: Quad; c: Rect; n: number }[] = [], dry: { q: Quad; c: Rect }[] = [];
  m.surf = wall.s; m.style = 0;

  const lay = (q: Quad, c: Rect, w?: Wash, R?: Rect) => {
    const S = q.src, o = q.v * 4;
    m.col = (m.c[o] << 16) | (m.c[o + 1] << 8) | m.c[o + 2];
    const at = (s: number, y: number, dark = 0) => {
      const u = (s - q.s0) / (q.s1 - q.s0), v = (y - q.y0) / (q.y1 - q.y0);
      const a = (1 - u) * (1 - v), b = u * (1 - v), d = u * v, h = (1 - u) * v;
      const mix = (j: number) => S[j] * a + S[10 + j] * b + S[20 + j] * d + S[30 + j] * h;
      let nx = mix(3), nz = mix(5);
      if (dark > 0) {
        const l = Math.hypot(nx, nz), ao = Math.max(0, l * 2 - 1), g = (0.5 + 0.5 * ao * (1 - dark)) / l;
        nx *= g; nz *= g;
      }
      return m.v(mix(0), mix(1), mix(2), nx, 0, nz, mix(6), mix(7));
    };
    if (!w?.body || !R) { m.q(at(c.s0, c.y0), at(c.s1, c.y0), at(c.s1, c.y1), at(c.s0, c.y1)); return; }
    const mid = (R.s0 + R.s1) / 2, h = (R.s1 - R.s0) / 2, body = w.body * (drips ? 1 : 1.6);
    const dark = (s: number, y: number) => {
      const t = Math.max(0, 1 - (w.top - y) / (R.y1 - R.y0));
      return Math.min(1, body * t * Math.max(0, 1 - Math.abs(s - mid) / h));
    };
    const xs = mid > c.s0 + 0.05 && mid < c.s1 - 0.05 ? [c.s0, mid, c.s1] : [c.s0, c.s1];
    const i0 = m.nv, n = xs.length;
    for (const y of [c.y0, c.y1]) for (const s of xs) at(s, y, dark(s, y));
    for (let i = 0; i + 1 < n; i++) m.q(i0 + i, i0 + i + 1, i0 + n + i + 1, i0 + n + i);
  };

  for (const q of quadsOn(m, e, Y, wall.s, course ? -10 : lo, course ? 100 : hi)) {
    if (course) for (let j = 0; j < 4; j++) m.f[(q.v + j) * 10 + 7] = q.src[j * 10 + 7] = q.src[j * 10 + 1] - Y + 2;
    let rest: Rect[] = [q], cut = false;
    for (let n = 0; n < cells.length; n++) {
      const c = cells[n];
      if (c.s1 <= q.s0 || c.s0 >= q.s1 || c.y1 <= q.y0 || c.y0 >= q.y1) continue;
      const next: Rect[] = [];
      for (const r of rest) {
        const p = { s0: Math.max(r.s0, c.s0), s1: Math.min(r.s1, c.s1), y0: Math.max(r.y0, c.y0), y1: Math.min(r.y1, c.y1) };
        if (p.s1 - p.s0 < 0.02 || p.y1 - p.y0 < 0.02) { next.push(r); continue; }
        cut = true; less(r, p, next); wet.push({ q, c: p, n });
      }
      rest = next;
    }
    if (!cut && !(one && q.y1 > join + 0.01)) continue;
    m.bay = q.src[8];
    for (const r of rest) {
      if (r.y1 <= join + 0.01) { lay(q, r); continue; }
      if (r.y0 < join - 0.01) lay(q, { ...r, y1: join });
      const y0 = Math.max(r.y0, join);
      if (y0 < under - 0.01 && r.y1 > under + 0.01) dry.push({ q, c: { ...r, y0, y1: under } }, { q, c: { ...r, y0: under } });
      else dry.push({ q, c: { ...r, y0 } });
    }
    m.idx.fill(q.v, q.t, q.t + 6);
  }

  for (const below of [true, false]) dry.filter(({ c }) => (c.y1 <= under + 0.01) === below).forEach(({ q, c }, i) => {
    m.bay = q.src[8];
    const v = m.nv;
    if (i) m.tri(v - 1, v, v);
    lay(q, c);
  });

  drips?.begin(m.nv);
  for (const { q, c, n } of wet) {
    const w = live[n], S = q.src, R = cells[n], mid = (w.s0 + w.s1) / 2, half = (w.s1 - w.s0) / 2;
    const du = S[6] - q.s0, lip = w.top + Y, len = R.y1 - R.y0;
    const u = mid + du, even = u < half * SPREAD;
    const id = drips ? rowFor(k, k.detail.style.win, even, 5 + (n % 3) * 4, S[8] || -1e4) : 0;
    if (!drips || !id) { m.style = 0; m.bay = S[8]; lay(q, c, w, R); continue; }
    let bay = 4, over = 0;
    if (!even) {
      bay = u / (Math.max(0, Math.floor(u / (2 * half * SPREAD + 0.2) - 0.5)) + 0.5); over = half - HALF - 0.04;
    }
    m.style = id; m.bay = bay;
    drips.add(id, bay, lip - (S[7] + (w.top - q.y0)), du, { s0: c.s0, s1: c.s1, run: false, lip, over, sill: lip, head: lip, floor: lip - len - 0.1, ceil: c.y1 + Y, reach: len }, []);
    lay(q, c, w, R);
  }
  drips?.end(m.nv);
  [m.col, m.surf, m.style, m.bay] = keep;
}

export const wash = (s: number, w: number, top: number, len: number, body = 0): Wash => ({ s0: s - w / 2, s1: s + w / 2, top, len, body });
