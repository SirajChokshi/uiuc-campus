import type { Building, Polygon } from '../core/data.ts';
import { boundsOf } from '../core/geo.ts';
import type { Any } from './api.ts';
import { beyondSide, bothSides } from '../modules/interiors/climb/walkstair-both.ts';
import { spansFor, volumeFor } from './doorpatio.ts';


export interface Span { poly: Polygon; lo: number; hi: number; grow: number; core: boolean }
export interface Volume { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array }

const MOST = 512, LEAST = 0.25;
const WALL = 0.6, REACH = 2.2, ROOM = 0.4;

const ok = (p: Polygon | undefined | null): p is Polygon => !!p?.[0] && p[0].length > 2;

export function spansOf(S: Any, shells: Building[]): Span[] {
  const planned = spansFor(S, shells);
  if (planned) return planned;
  const I = S.interiors, st = I?.inside, out: Span[] = [];
  if (!st?.building) return out;
  const floor = I.floor, b: Building = st.building, base = Number.isFinite(b.baseY) ? b.baseY : 0;
  const y0 = floor?.floorY ?? base, y1 = y0 + (floor?.height || 3.2);
  for (const q of shells) {
    const g = Number.isFinite(q.baseY) ? q.baseY : base, top = Math.max(g + Math.max(q.height, ...(q.parts ?? []).map((p) => p.height)) + (q.roof?.height ?? 0) + 8, y1 + 1);
    for (const poly of [q.polygon, ...(q.parts ?? []).map((p) => p.polygon)]) if (ok(poly)) {
      out.push({ poly, lo: Math.min(g, y0) - 1, hi: top, grow: WALL, core: true });
      out.push({ poly, lo: g + 1.9, hi: top, grow: REACH, core: false });
    }
  }
  const far = I.live ? beyondSide() : null;
  if (far) {
    for (const n of far.also ? [far.live, far.also] : [far.live]) for (const r of n.plan.rooms) if (ok(r.poly)) out.push({ poly: n.plan.frame.polyToWorld(r.poly), lo: n.y - 1, hi: n.y + r.h + 0.5, grow: ROOM, core: true });
    for (const w of far.wells) out.push({ poly: w.poly, lo: w.lo, hi: w.hi, grow: ROOM, core: true });
  }
  const both = bothSides();
  if (both && (I.hero || I.live)) {
    for (const l of both.hero.spec.levels) for (const r of l.rooms) if (ok(r.room.polygon)) out.push({ poly: r.room.polygon, lo: r.y - 1, hi: r.y + r.h + 0.5, grow: ROOM, core: true });
    for (const r of both.live.plan.rooms) if (ok(r.poly)) out.push({ poly: both.live.plan.frame.polyToWorld(r.poly), lo: both.live.y - 1, hi: both.live.y + r.h + 0.5, grow: ROOM, core: true });
    if (both.also) for (const r of both.also.plan.rooms) if (ok(r.poly)) out.push({ poly: both.also.plan.frame.polyToWorld(r.poly), lo: both.also.y - 1, hi: both.also.y + r.h + 0.5, grow: ROOM, core: true });
    for (const w of both.wells) out.push({ poly: w.poly, lo: w.lo, hi: w.hi, grow: ROOM, core: true });
    return out;
  }
  const A = I.authoredSurvey;
  if (A?.inside) {
    for (const r of A.rooms ?? []) if (ok(r.room?.polygon)) out.push({ poly: r.room.polygon, lo: r.y - 1, hi: r.y + r.height + 0.5, grow: ROOM, core: true });
  } else {
    const f = st.interior?.floors?.find((q: Any) => q.level === floor?.level);
    for (const poly of [f?.outline, ...(f?.rooms ?? []).map((r: Any) => r?.polygon)]) if (ok(poly)) out.push({ poly, lo: y0 - 1, hi: y1 + 0.5, grow: ROOM, core: true });
  }
  return out;
}

export function rasterise(spans: Span[], others: Polygon[] = [], ground: (x: number, z: number) => number = () => -1e4): Volume | null {
  const planned = volumeFor(spans);
  if (planned !== undefined) return planned;
  if (!spans.length) return null;
  const B = boundsOf(spans.flatMap((s) => s.poly[0])), pad = REACH + 0.5;
  const x0 = B.minX - pad, z0 = B.minZ - pad, W = B.maxX - B.minX + 2 * pad, H = B.maxZ - B.minZ + 2 * pad;
  const cell = Math.max(LEAST, Math.max(W, H) / MOST), w = Math.ceil(W / cell), h = Math.ceil(H / cell);
  const data = new Float32Array(w * h * 4), cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const paint = (polys: Polygon[], grow: number) => {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    g.setTransform(1 / cell, 0, 0, 1 / cell, -x0 / cell, -z0 / cell);
    g.fillStyle = g.strokeStyle = '#fff'; g.lineWidth = 2 * grow; g.lineJoin = 'round';
    for (const p of polys) {
      g.beginPath();
      for (const ring of p) { ring.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); g.closePath(); }
      g.fill('evenodd'); if (grow > 0) g.stroke();
    }
    return g.getImageData(0, 0, w, h).data;
  };
  const G = 8, gw = Math.ceil(w / G) + 1, gh = Math.ceil(h / G) + 1, lat = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) lat[j * gw + i] = ground(x0 + i * G * cell, z0 + j * G * cell);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o += 4) {
    const k = ((j / G) | 0) * gw + ((i / G) | 0);
    data[o] = 1e4; data[o + 1] = -1e4; data[o + 3] = Math.max(lat[k], lat[k + 1], lat[k + gw], lat[k + gw + 1]) + 0.5;
  }
  const taken = others.length ? paint(others.filter(ok), 0) : null;
  const groups = new Map<string, Span[]>();
  for (const s of spans) { const k = `${s.lo.toFixed(1)}|${s.hi.toFixed(1)}|${s.grow}|${s.core}`; (groups.get(k) ?? groups.set(k, []).get(k)!).push(s); }
  for (const list of groups.values()) {
    const s = list[0], m = paint(list.map((q) => q.poly), s.grow);
    for (let o = 0; o < data.length; o += 4) {
      if (m[o + 3] < 128 || (!s.core && taken && taken[o + 3] > 128)) continue;
      data[o] = Math.min(data[o], s.lo); data[o + 1] = Math.max(data[o + 1], s.hi);
      if (s.core) data[o + 2] = 1;
    }
  }
  return { x0, z0, cell, w, h, data };
}
