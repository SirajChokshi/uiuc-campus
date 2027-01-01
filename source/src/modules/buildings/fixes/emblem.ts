
import type { XZ } from '../../../core/data.ts';
import type { BuildingSign } from '../fields.ts';
import { SURF, at, type MeshBuf } from '../mesh.ts';
import type { Mass, Model, Wall } from '../model.ts';
import { clip } from '../poly.ts';
import { MODE, num, parseColor, type Win } from '../style.ts';

export const isEmblem = (g: BuildingSign | undefined): boolean => g?.emblem === 'block_i';

export const EMBLEM_TAG = 1 << 20;
export const emblemTag = (id: number) => -(EMBLEM_TAG + id);
export const glazedId = (tag: number) => (tag < -EMBLEM_TAG ? -tag - EMBLEM_TAG : 0);

const ORANGE = 0xff5f05, NAVY = 0x13294b;
const CAP = 0.35, STEM = 0.165, TOP = 0.5, NECK = 0.31, FLARE = 0.075;
const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

export function blockI(d = 0): XZ[] {
  const w = CAP + d, s = STEM + d, t = TOP + d, f = NECK - d, m = STEM + FLARE + d * (Math.SQRT2 - 1), g = f - (m - s);
  return [[w, -t], [w, -f], [m, -f], [s, -g], [s, g], [m, f], [w, f], [w, t]];
}

function halfAt(c: XZ[], y: number, mid: number) {
  for (let i = 0; i + 1 < c.length; i++) {
    const [x0, y0] = c[i], [x1, y1] = c[i + 1];
    if (y1 - y0 > 1e-9 && mid >= y0 && mid <= y1) return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
  }
  return 0;
}

interface Piece { c: number; p: XZ[] }

function layers(bands: { d: number; c: number }[]): Piece[] {
  const cs = bands.map((b) => blockI(b.d)), out: Piece[] = [];
  const ys = [...new Set(cs.flatMap((c) => c.map((p) => p[1])))].sort((a, b) => a - b);
  for (let k = 0; k + 1 < ys.length; k++) {
    const y0 = ys[k], y1 = ys[k + 1], mid = (y0 + y1) / 2;
    if (y1 - y0 < 1e-9) continue;
    for (let i = 0; i < cs.length && mid > cs[i][0][1] && mid < cs[i][7][1]; i++) {
      const a = halfAt(cs[i], y0, mid), b = halfAt(cs[i], y1, mid), inner = cs[i + 1];
      if (!inner || mid < inner[0][1] || mid > inner[7][1]) { out.push({ c: bands[i].c, p: [[-a, y0], [a, y0], [b, y1], [-b, y1]] }); break; }
      const p = halfAt(inner, y0, mid), q = halfAt(inner, y1, mid);
      if (a - p < 1e-9 && b - q < 1e-9) continue;
      out.push({ c: bands[i].c, p: [[p, y0], [a, y0], [b, y1], [q, y1]] }, { c: bands[i].c, p: [[-a, y0], [-p, y0], [-q, y1], [-b, y1]] });
    }
  }
  return out;
}

interface Rect { s0: number; s1: number; y0: number; y1: number }
interface Pane extends Rect { poly: XZ[]; square: boolean; o: number; id: number; bay: number; du: number; dv: number; n: XZ; open: Rect[] }

const box = (p: XZ[]): Rect => ({ s0: Math.min(...p.map((q) => q[0])), s1: Math.max(...p.map((q) => q[0])), y0: Math.min(...p.map((q) => q[1])), y1: Math.max(...p.map((q) => q[1])) });
const meet = (a: Rect, b: Rect) => Math.max(0, Math.min(a.s1, b.s1) - Math.max(a.s0, b.s0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const area = (p: XZ[]) => Math.abs(p.reduce((t, a, i) => { const b = p[(i + 1) % p.length]; return t + a[0] * b[1] - b[0] * a[1]; }, 0)) / 2;
const trimTo = (p: XZ[], r: Rect) => {
  for (const f of [(q: XZ) => q[0] - r.s0, (q: XZ) => r.s1 - q[0], (q: XZ) => q[1] - r.y0, (q: XZ) => r.y1 - q[1]]) { p = clip(p, f); if (p.length < 3) return []; }
  return p;
};

function openings(P: Omit<Pane, 'open'>, w: Win | undefined): Rect[] {
  if (!w || w.mode === MODE.none || w.mode === MODE.parking || !(w.floorH > 0.1) || !(P.bay > 0.1)) return [];
  const cont = (w.mode === MODE.ribbon || w.mode === MODE.curtain) && (w.lift ?? 0) > -1.5, inset = w.frameW * 1.3, out: Rect[] = [];
  const grp = Math.max(1, w.group), gw = w.w / grp, hw = gw / 2 - (grp > 1 ? 0.12 : 0) - inset;
  for (let j = Math.floor((P.y0 + P.dv) / w.floorH); j * w.floorH - P.dv < P.y1; j++) {
    const y0 = Math.max(P.y0, j * w.floorH - P.dv + w.sill + inset), y1 = Math.min(P.y1, j * w.floorH - P.dv + w.sill + w.h - inset);
    if (y1 <= y0) continue;
    if (cont) { out.push({ s0: P.s0, s1: P.s1, y0, y1 }); continue; }
    if (hw <= 0) continue;
    for (let i = Math.floor((P.s0 + P.du) / P.bay); i * P.bay - P.du < P.s1; i++) for (let k = 0; k < grp; k++) {
      const mid = (i + 0.5) * P.bay - P.du - w.w / 2 + (k + 0.5) * gw, s0 = Math.max(P.s0, mid - hw), s1 = Math.min(P.s1, mid + hw);
      if (s1 > s0) out.push({ s0, s1, y0, y1 });
    }
  }
  return out;
}

function panesOn(m: MeshBuf, model: Model, mi: number, w: Wall, near: Rect, doors: Rect[]): Pane[] {
  const e = w.e, q = model.masses[mi], st = w.style, ids = model.detail![mi].ids.get(st);
  const known = new Map<number, Win>(), learn = (id: number | undefined, z: Win | undefined) => { if (id && z && !known.has(id)) known.set(id, z); };
  learn(ids?.[0], st.win); learn(ids?.[1], st.ground?.win); learn(ids?.[2], st.top?.win);
  const panels = (w.fit?.panels ?? []).filter((p) => p.win);
  for (const p of panels) learn(p.id, p.win);
  const u0 = q.y0 + (st.ground?.h ?? 0), u1 = u0 + st.floors * st.floorH;
  const winAt = (s: number, y: number) => panels.findLast((p) => s > p.s0 && s < p.s1 && y > p.y0 && y < p.y1)?.win ?? (y < u0 ? st.ground?.win : y < u1 ? st.win : st.top?.win);

  const out: Pane[] = [], f = m.f, ix = m.idx;
  const S = (v: number) => (f[v] - e.a[0]) * e.tx + (f[v + 2] - e.a[1]) * e.tz;
  for (let i = 0; i + 2 < m.ni; i += 3) {
    const A = ix[i] * 10, id = f[A + 9];
    if (!(id > 0)) continue;
    const nl = Math.hypot(f[A + 3], f[A + 4], f[A + 5]);
    if (nl < 1e-6 || (f[A + 3] * e.nx + f[A + 5] * e.nz) / nl < 0.995) continue;
    const o = (f[A] - e.a[0]) * e.nx + (f[A + 2] - e.a[1]) * e.nz;
    if (o < -6.1 || (o > 0.03 && !panels.some((p) => Math.abs(p.depth - o) < 0.01))) continue;
    const vs = [A, ix[i + 1] * 10, ix[i + 2] * 10];
    if (i + 5 < m.ni && ix[i + 3] === ix[i] && ix[i + 4] === ix[i + 2]) { vs.push(ix[i + 5] * 10); i += 3; }
    const poly = vs.map((v): XZ => [S(v), f[v + 1]]), r = box(poly), full = (r.s1 - r.s0) * (r.y1 - r.y0);
    if (full < 1e-4 || meet(r, near) <= 0) continue;
    const cs = (r.s0 + r.s1) / 2, cy = (r.y0 + r.y1) / 2, ar = area(poly);
    if (ar < 1e-4 || r.s1 - r.s0 <= f[A + 8] + 0.01 && doors.some((k) => r.s0 > k.s0 && r.s1 < k.s1 && r.y0 > k.y0 && r.y1 < k.y1)) continue;
    const pane = { ...r, poly, square: ar > full * 0.999, o, id, bay: f[A + 8], du: f[A + 6] - poly[0][0], dv: f[A + 7] - poly[0][1], n: [f[A + 3], f[A + 5]] as XZ };
    out.push({ ...pane, open: openings(pane, known.get(id) ?? winAt(cs, cy)) });
  }
  return out;
}

export interface Seat { q: Mass; w: Wall; s: number; r: [number, number] }

export function drawEmblem(m: MeshBuf, model: Model, g: BuildingSign, seat: Seat, lod: number) {
  const fg = parseColor(g.color) ?? ORANGE, rim = parseColor(g.background) ?? NAVY;
  const bands = lum(rim) > 0.6 ? [{ d: 0.065, c: fg }, { d: 0.028, c: rim }, { d: 0, c: fg }] : [{ d: 0.035, c: rim }, { d: 0, c: fg }];
  const grow = bands[0].d, uh = 1 + 2 * grow, uw = 2 * (CAP + grow);

  let { w, s } = seat, [r0, r1] = seat.r;
  const q = seat.q, mi = model.masses.indexOf(q);
  if (mi < 0) return;
  if (w.arc && w === w.arc.wall) {
    const A = w.arc;
    let i = 0;
    while (i < A.facets.length - 1 && s > A.s[i + 1]) i++;
    w = A.facets[i]; s -= A.s[i]; r0 = 0; r1 = w.e.len;
  }
  const e = w.e, run = w.runs.find((r) => s >= r.s0 - 1e-3 && s <= r.s1 + 1e-3);
  const floor = Math.max(q.y0, run?.hide ?? -Infinity, run?.g1 ?? -Infinity), ceil = q.y1;
  const gh = num(g.height, 0.3, 20), gw = num(g.width, 0.2, 16);
  const k = Math.min((gh ?? (gw === undefined ? 2.4 : Infinity)) / uh, (gw ?? Infinity) / uw, (r1 - r0 - 0.1) / uw, (ceil - floor) / uh);
  if (!(k >= 0.1)) return;
  const h = k * uh, hw = (k * uw) / 2;
  const fitS = (v: number) => Math.min(r1 - hw, Math.max(r0 + hw, v)), fitY = (v: number) => Math.min(ceil - h / 2, Math.max(floor + h / 2, v));
  const around = (cs: number, cy: number): Rect => ({ s0: cs - hw, s1: cs + hw, y0: cy - h / 2, y1: cy + h / 2 });

  const doors: Rect[] = model.doors!.filter((o) => o.wall === w || o.wall.e === e).map((o) => ({ s0: o.s - o.w / 2 - 0.15, s1: o.s + o.w / 2 + 0.15, y0: o.ground - 1, y1: o.ground + o.rise + o.h + 0.15 }));
  const main = model.doors!.find((o) => o.main && o.wall === w);
  s = fitS(main && !Array.isArray(g.at) && !Number.isFinite(g.along) ? main.s : s);
  const mh = typeof g.mountHeight === 'number' && Number.isFinite(g.mountHeight) ? g.mountHeight : undefined;
  let y = fitY(mh !== undefined ? model.base + mh + h / 2 : floor + 3.4 + h / 2);
  for (const d of doors) if (meet(around(s, y), d) > 0 && d.y1 + h <= ceil) y = fitY(d.y1 + h / 2);

  const reach = h;
  const panes = w.arc ? [] : panesOn(m, model, mi, w, { s0: Math.max(r0, s - hw - reach), s1: Math.min(r1, s + hw + reach), y0: Math.max(floor, y - h / 2 - reach), y1: Math.min(ceil, y + h / 2 + reach) }, doors);
  const glazed = (b: Rect) => doors.some((d) => meet(b, d) > 0) ? 0 : panes.reduce((t, p) => t + p.open.reduce((u, o) => u + meet(b, o), 0), 0) / (h * 2 * hw);

  let best = glazed(around(s, y));
  if (panes.length && best < 0.9) {
    let top = best, bs = s, by = y;
    const N = 10, step = reach / N;
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const cs = fitS(s + j * step), cy = fitY(y + i * step), got = Math.min(0.9, glazed(around(cs, cy)));
      const score = got - 0.08 * (Math.hypot(cs - s, cy - y) / reach);
      if (score > top + 1e-6) { top = score; bs = cs; by = cy; }
    }
    s = bs; y = by; best = glazed(around(s, y));
  }

  const pieces = layers(bands).map((l): Piece => ({ c: l.c, p: l.p.map(([a, b]): XZ => [s + a * k, y + b * k]) }));
  const put = (poly: XZ[], o: number, nx: number, nz: number, du: number, dv: number) => {
    const b = m.nv;
    for (const [a, c] of poly) m.v(...at(e, a, c, o), nx, 0, nz, a + du, c + dv);
    for (let i = 1; i + 1 < poly.length; i++) m.tri(b, b + i, b + i + 1);
  };

  if (best > 0.35) {
    const lift = lod ? 0.1 : 0.02, here = around(s, y);
    for (const P of panes) for (const o of P.open) {
      if (meet(o, here) <= 0) continue;
      for (const l of pieces) {
        if (meet(box(l.p), o) <= 0) continue;
        let poly = trimTo(l.p, o);
        if (!P.square) for (let i = 0; i < P.poly.length && poly.length >= 3; i++) {
          const a = P.poly[i], b = P.poly[(i + 1) % P.poly.length];
          poly = clip(poly, (v) => (b[0] - a[0]) * (v[1] - a[1]) - (b[1] - a[1]) * (v[0] - a[0]));
        }
        if (poly.length < 3 || area(poly) < 1e-5) continue;
        m.paint({ c: l.c, s: SURF.plain }, emblemTag(P.id), P.bay);
        put(poly, P.o + lift, P.n[0], P.n[1], P.du, P.dv);
      }
    }
    return;
  }

  const proud = Math.max(0, ...(w.fit?.panels ?? []).filter((p) => meet(p, around(s, y)) > 0).map((p) => p.depth), ...(w.fit?.bands ?? []).filter((b) => meet(b, around(s, y)) > 0).map((b) => b.depth));
  const front = proud + 0.06;
  for (const l of pieces) { m.paint({ c: l.c, s: SURF.plain }); put(l.p, front, e.nx, e.nz, 0, 0); }
  if (lod) return;
  const right = blockI(grow).map(([a, b]): XZ => [s + a * k, y + b * k]), ring = [...right, ...[...right].reverse().map(([a, b]): XZ => [2 * s - a, b])];
  m.paint({ c: bands[0].c, s: SURF.plain });
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; m.face([at(e, a[0], a[1], proud), at(e, b[0], b[1], proud), at(e, b[0], b[1], front), at(e, a[0], a[1], front)]); });
}
