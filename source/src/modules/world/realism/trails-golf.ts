import type { Bounds, XZ } from '../../../core/data.ts';
import { triangulate } from '../areas.ts';
import type { Model } from '../model.ts';
import { area, bbox, cleanRing, densify, dist, edgeDist, hashStr, inPoly, inRing, lerp, miters, obb, obbPt, segX, type OBB } from '../util.ts';
import { DEPTH, type Sink } from './trails-fields.ts';
import { GOLF, type GolfKind } from './trails-golf-known.ts';
import { F, K, S, blob, shade, type Drape, type Kit } from './trails-mesh.ts';

const LOOK: Record<GolfKind, { surf: number; color: number; mow: number; wear: number; collar: number }> = {
  fairway: { surf: S.grass, color: 0x5a8234, mow: 3.6, wear: 0.15, collar: 0 },
  tee: { surf: S.grass, color: 0x5f8438, mow: 2, wear: 0.3, collar: 0 },
  green: { surf: S.grass, color: 0x74a044, mow: 1.5, wear: 0, collar: 1 },
  bunker: { surf: S.sand, color: 0xcfc2a6, mow: 0, wear: 0.1, collar: 0 },
};
const FRINGE = { color: 0x4a6a2a, width: 1.1, wear: 0.2 };
const FLAGS = [0xf26a1b, 0xf2b81c, 0xd8322a, 0xf4f2ea, 0x2456a6];

export interface GolfShape {
  id: string; kind: GolfKind; ring: XZ[]; b: Bounds; o: OBB;
  out: XZ[];
  foot: XZ[];
  flags: { at: XZ; color: number }[];
}

const near = (r: XZ[], [x, z]: XZ, d: number) => inRing(r, x, z) || edgeDist([r], x, z) < d;
const shift = (r: XZ[], out: XZ[], d: number): XZ[] => r.map((p, i) => [p[0] + out[i][0] * d, p[1] + out[i][1] * d]);

function round(r: XZ[], others: XZ[][]): XZ[] {
  const cut = r.flatMap((p, i): XZ[] => {
    if (others.some((q) => near(q, p, 0.3))) return [p];
    const toward = (q: XZ): XZ => { const t = Math.min(0.25, 1.5 / (dist(p, q) || 1)); return [lerp(p[0], q[0], t), lerp(p[1], q[1], t)]; };
    return [toward(r[(i + r.length - 1) % r.length]), toward(r[(i + 1) % r.length])];
  });
  return cleanRing(densify([...cut, cut[0]], 3));
}

function reach(p: XZ, dir: XZ, max: number, others: XZ[][]) {
  const end: XZ = [p[0] + dir[0] * max, p[1] + dir[1] * max];
  let d = max;
  for (const r of others) {
    if (inRing(r, p[0] + dir[0] * 0.05, p[1] + dir[1] * 0.05)) return 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const x = segX(p, end, r[j], r[i]); if (x && x[0] * max > 0.01) d = Math.min(d, x[0] * max); }
  }
  return d;
}

function cups(r: XZ[], o: OBB): XZ[] {
  const n = Math.max(1, Math.min(4, Math.round(Math.abs(area(r)) / 350))), at: XZ[] = [];
  for (let k = 0; k < n; k++) {
    const want = (k - (n - 1) / 2) * (1.3 * o.hl / n);
    let best: XZ | undefined, score = -1;
    for (let u = -o.hl; u <= o.hl; u += 1) for (let v = -o.hw; v <= o.hw; v += 1) {
      const p = obbPt(o, u, v);
      if (!inRing(r, p[0], p[1]) || at.some((q) => dist(p, q) < 9)) continue;
      const s = Math.min(edgeDist([r], p[0], p[1]), 6) - Math.abs(u - want) * 0.25;
      if (s > score) { score = s; best = p; }
    }
    if (best) at.push(best);
  }
  return at;
}

export function golfOf(M: Model): GolfShape[] {
  return GOLF.flatMap((c): GolfShape[] => {
    const host = M.input.buildings.find((b) => b?.id === c.building)?.polygon;
    if (!host || !(host[0]?.length >= 3) || !(inPoly(host, c.at[0], c.at[1]) || edgeDist(host, c.at[0], c.at[1]) < 40)) return [];
    const raw = c.shapes.map((s) => cleanRing(Array.from({ length: s.ring.length >> 1 }, (_, i): XZ => [s.ring[i * 2], s.ring[i * 2 + 1]])));
    const boxes = raw.map(bbox);
    const beside = boxes.map((a, k) => raw.map((_, j) => j).filter((j) => { const q = boxes[j]; return j !== k && q.minX < a.maxX + 3 && q.maxX > a.minX - 3 && q.minZ < a.maxZ + 3 && q.maxZ > a.minZ - 3; }));
    const rings = raw.map((r, k) => round(r, beside[k].map((j) => raw[j])));
    return c.shapes.map((s, k) => {
      const ring = rings[k], next = beside[k].map((j) => rings[j]), n = ring.length, sign = area(ring) > 0 ? -1 : 1, o = obb(ring), seed = hashStr(s.id);
      const out = miters([ring[n - 1], ...ring, ring[0], ring[1]]).slice(1, -2).map(([x, z]): XZ => [x * sign, z * sign]);
      let foot = ring;
      if (s.kind !== 'bunker') {
        const d = ring.map((p, i) => reach(p, out[i], FRINGE.width, next));
        const shut = ring.map((p, i) => { const j = (i + 1) % n, m: XZ = [(p[0] + ring[j][0]) / 2 + out[i][0] * 0.4, (p[1] + ring[j][1]) / 2 + out[i][1] * 0.4]; return next.some((q) => inRing(q, m[0], m[1])); });
        foot = ring.map((p, i): XZ => { const w = shut[i] || shut[(i + n - 1) % n] ? 0 : d[i]; return [p[0] + out[i][0] * w, p[1] + out[i][1] * w]; });
      }
      const flags = s.kind === 'green' ? cups(ring, o).map((at, i) => ({ at, color: FLAGS[(seed + i) % FLAGS.length] })) : [];
      return { id: s.id, kind: s.kind, ring, b: bbox(foot), o, out, foot, flags };
    });
  });
}

function face(d: Drape, ring: XZ[]) {
  const { pts, idx } = triangulate([ring]);
  for (let i = 0; i < idx.length; i += 3) d.poly([d.row(pts[idx[i]]), d.row(pts[idx[i + 1]]), d.row(pts[idx[i + 2]])]);
}

function band(d: Drape, a: XZ[], b: XZ[], v0 = d.buf.a3, v1 = v0) {
  const row = (p: XZ, v: number) => d.row(p, d.buf.a0, d.buf.a1, d.buf.a2, v);
  a.forEach((p, i) => { const j = (i + 1) % a.length; d.poly([row(p, v0), row(b[i], v1), row(b[j], v1), row(a[j], v0)]); });
}

export function buildGolf(o: Sink, s: GolfShape) {
  for (const f of s.flags) if (o.at(f.at, -0.6, 0.01)) flagstick(o.kit, f.color);
  if (o.mute) return;
  const L = LOOK[s.kind], g = o.g;
  g.depth = DEPTH.base + 1; g.lift = 0.015;
  o.worldUV();
  if (s.foot !== s.ring) { g.buf.set(S.grass, FRINGE.color, 0, 0, 0, FRINGE.wear); band(g, s.ring, s.foot); }
  o.frameUV(s.o);
  g.buf.set(L.surf, L.color, 0, L.mow, 0, L.wear);
  if (L.collar) {
    const core = shift(s.ring, s.out, -L.collar);
    face(g, core);
    g.buf.set(L.surf, shade(L.color, 0.9), 0, 0, 0, L.wear);
    band(g, s.ring, core);
  } else face(g, s.ring);
  o.worldUV();
  o.wear.lift = o.paint.lift = 0.022;
  if (s.kind === 'bunker') {
    o.wear.buf.set(K.soft, 0x4a3c2a);
    band(o.wear, s.ring, shift(s.ring, s.out, -1.2), 0.6, 0);
    return;
  }
  if (o.lod) return;
  if (s.kind === 'tee') {
    o.wear.buf.set(S.trail, 0x8a7a58);
    const at = (u: number, v: number) => obbPt(s.o, u, v), n = Math.floor(s.o.hl / 5);
    for (let i = -n; i <= n; i++) { const p = at(i * 4.5, 0); if (inRing(s.ring, p[0], p[1]) && edgeDist([s.ring], p[0], p[1]) > 4) blob(o.wear, at, i * 4.5, 0, 1.3, 2.4, 0.2, 0.2, 10, 0.25); }
  }
  o.paint.buf.set(K.paint, 0x1c1a16);
  for (const { at: [x, z] } of s.flags) o.paint.poly(Array.from({ length: 10 }, (_, i) => o.paint.row([x + Math.cos(i * 0.6283) * 0.07, z + Math.sin(i * 0.6283) * 0.07], 0, 0, 0, 0.9)));
}

function flagstick(k: Kit, color: number) {
  const h = 2.35, r = k.near ? 0.014 : 0.035, top = k.near ? 0.45 : 0.55, w = k.near ? 0.65 : 0.8;
  if (k.near) {
    for (const [y0, y1, c] of [[-0.1, h - 0.9, 0xeeeee8], [h - 0.9, h - 0.55, 0x232527], [h - 0.55, h, 0xeeeee8]]) { k.fin(F.plastic, c, 0.15); k.post(0, 0, y0, y1, r, 6); }
  } else { k.fin(F.plastic, 0xeeeee8, 0.15); k.post(0, 0, 0, h, r, 6); }
  k.fin(F.cloth, color, 0.15);
  k.cloth(k.near ? 6 : 2, k.near ? 3 : 1, (u, v) => [r + u * w, h - (1 - v) * top - u * 0.1, Math.sin(u * 5 + k.seed) * 0.08 * u + u * u * 0.15], w, top);
}
