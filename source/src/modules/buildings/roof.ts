import type { Polygon, Roof, XZ } from '../../core/data.ts';
import { inPolygon, yawForward } from '../../core/geo.ts';
import { eaveEnds, monoEaves } from './fixes/skillion.ts';
import { seatGables } from './lead-facades/gable-seat.ts';
import { SURF, type MeshBuf, type P3, type Surf } from './mesh.ts';
import { clip, edgesOf, interiorPoint, isConvex, obb, obbAlong, obbLocal, obbPoint, offsetRing, polyArea, rectRing, simplifyRing, triangulate, type Edge, type OBB } from './poly.ts';
import { skeleton, type SkelEdge } from './skeleton.ts';
import { flushGables } from './lead-facades/gable-flush.ts';
import { deckLevel, evenRise, gambrelRise, level, mansardRise, letGo, piecesHeight, tighten } from './hillclimb/mem-bheap-roof.ts';

type P4 = [number, number, number, number];

export interface RoofPlan {
  shape: Roof['shape'];
  variant?: string;
  glazing?: { e: Edge; pts: P3[] }[];
  eave: number;
  slab?: { strips: { q: XZ[]; e: Edge; s0: number; s1: number; cap0: boolean; cap1: boolean }[]; depth: number; y0: number; y1: number; side: Surf; under: Surf };
  lopsided?: boolean;
  top: number;
  faces: P3[][];
  walls: { e: Edge; pts: P3[];   surf?: Surf }[];
  skirt?: 'all' | 'some';
  decked?: boolean;
  backs?: { pts: P3[]; n: XZ; end: boolean }[];
  flat: Polygon[];
  flatY: number;
  grid?: P3[][];
  ridges: [P3, P3][];
  box: OBB;
  eaves: { q: P3[]; rake: boolean;   inner?: boolean }[];
  flared?: boolean;
  withGable?: (d: XZ, keep?: (e: Edge) => boolean) => RoofPlan | undefined;
  heightAt(x: number, z: number): number;
}

const VARIANTS: string[] = ['cross_gabled', 'gambrel', 'half_hipped', 'conical', 'sawtooth'];
const SHAPES = new Set(['flat', 'gabled', 'hipped', 'pyramidal', 'dome', 'mansard', 'skillion', 'round', 'other']);

export function roofShape(s: string | undefined): Roof['shape'] {
  const k = (s ?? 'flat').toLowerCase();
  if (SHAPES.has(k)) return k as Roof['shape'];
  if (k === 'mixed') return 'hipped';
  if (/mansard/.test(k)) return 'mansard';
  if (/sawtooth/.test(k)) return 'other';
  if (/gabl|gambrel|half_?hip|saltbox/.test(k)) return 'gabled';
  if (/hip/.test(k)) return 'hipped';
  if (/pyramid|cone|conic|spire/.test(k)) return 'pyramidal';
  if (/dome|onion/.test(k)) return 'dome';
  if (/shed|skill|lean/.test(k)) return 'skillion';
  if (/round|barrel|vault|arch/.test(k)) return 'round';
  return 'flat';
}

const inside = (f: P3[], x: number, z: number) => {
  let pos = false, neg = false;
  for (let i = 0; i < f.length; i++) {
    const a = f[i], b = f[(i + 1) % f.length], c = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
    if (c > 1e-6) pos = true; else if (c < -1e-6) neg = true;
    if (pos && neg) return false;
  }
  return true;
};

function gableEdges(poly: Polygon, box: OBB, fixed: boolean, cross = false): Set<number> {
  const out = new Set<number>();
  const es = edgesOf(poly[0]), n = es.length;
  const along = (e: Edge) => Math.abs(e.tx * box.ux + e.tz * box.uz);
  if (fixed && !cross) {
    es.forEach((e, i) => { if (along(e) < 0.5 && (n <= 4 || (isConvex(es[(i + n - 1) % n], e) && isConvex(e, es[(i + 1) % n]) && e.len > 1.5))) out.add(i); });
    if (out.size === n || (n > 4 && poly.length > 1)) out.clear();
    if (out.size || n <= 4) return out;
  }
  es.forEach((e, i) => {
    const p = es[(i + n - 1) % n], q = es[(i + 1) % n];
    if (!isConvex(p, e) || !isConvex(e, q)) return;
    const perp = Math.abs(p.tx * e.tx + p.tz * e.tz) < 0.5 && Math.abs(q.tx * e.tx + q.tz * e.tz) < 0.5;
    if (!perp || e.len < 2.5) return;
    const side = Math.max(p.len, q.len);
    if (cross || e.len <= side * 1.02 || (n > 4 && e.len < box.hw * 2.1 && Math.min(p.len, q.len) > e.len * 0.45 && along(e) < 0.5)) out.add(i);
  });
  for (const i of [...out]) { const j = (i + 1) % n; if (out.has(i) && out.has(j)) out.delete((fixed ? along(es[i]) < along(es[j]) : es[i].len <= es[j].len) ? j : i); }
  return out;
}

const size = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined);
const BEARING: Record<string, number> = { n: 0, north: 0, ne: 1, northeast: 1, e: 2, east: 2, se: 3, southeast: 3, s: 4, south: 4, sw: 5, southwest: 5, w: 6, west: 6, nw: 7, northwest: 7 };
export const skirtOf = (r: Roof | undefined) => (r?.skirt && typeof r.skirt === 'object' ? r.skirt : undefined);

export function planRoof(poly: Polygon, roof: Roof | undefined, eave: number, overhang: number, pitch = 0.55, covered?: (e: Edge) => boolean): RoofPlan {
  return tighten(planFor(poly, roof, eave, overhang, pitch, covered));
}

function planFor(poly: Polygon, roof: Roof | undefined, eave: number, overhang: number, pitch: number, covered?: (e: Edge) => boolean): RoofPlan {
  const skirt = skirtOf(roof), decked = !!roof?.deck && typeof roof.deck === 'object';
  if (skirt) {
    const shape = roofShape(roof!.shape), steep = shape === 'mansard' || shape === 'flat';
    const gh = size(skirt.height, 0.2, 20) ?? size(roof!.height, 0.2, 20), gd = size(skirt.depth, 0.2, 30);
    const run = gd ?? (gh ? (shape === 'mansard' ? gh * 0.35 : steep ? gh * 0.8 : gh / 0.6) : steep ? 1.2 : 3);
    const rise = gh ?? (shape === 'mansard' ? run * 3 : steep ? run * 1.25 : run * 0.6);
    const sides = bearings(skirt.sides);
    if (sides.length && skirt.raised !== true) return skirtStrips(poly, sides, eave, run, rise, overhang, covered);
    const plan: RoofPlan = { shape: shape === 'gabled' || shape === 'mansard' ? shape : 'hipped', eave, top: eave, faces: [], walls: [], flat: [poly], flatY: eave, ridges: [], eaves: [], box: boxFor(poly, roof), heightAt: level(eave), skirt: 'all', decked: true };
    if (sides.length) {
      const hidden = covered ? edgesOf(poly[0]).filter(covered) : [];
      const slopes = (e: Edge) => e.len > 0.3 && faces(e, sides) && !hidden.some((h) => h.nx * e.nx + h.nz * e.nz > 0.98 && Math.abs(((e.a[0] + e.b[0]) / 2 - h.a[0]) * h.nx + ((e.a[1] + e.b[1]) / 2 - h.a[1]) * h.nz) < 0.4 && Math.abs(((e.a[0] + e.b[0]) / 2 - h.a[0]) * h.tx + ((e.a[1] + e.b[1]) / 2 - h.a[1]) * h.tz - h.len / 2) < h.len / 2);
      return sloped(plan, poly, plan.shape, undefined, overhang, pitch, rise, false, { run, rise, slopes });
    }
    return sloped(plan, poly, plan.shape, undefined, overhang, pitch, rise, false, { run, rise });
  }
  if (decked) {
    const plan = planPlain(poly, roof, eave, overhang, pitch);
    plan.decked = true;
    return plan;
  }
  return planPlain(poly, roof, eave, overhang, pitch);
}

function boxFor(poly: Polygon, roof: Roof | undefined): OBB {
  const box = obb(poly[0]);
  if (!Number.isFinite(roof?.yaw)) return box;
  const [fx, fz] = yawForward(roof!.yaw!), d = Math.abs(fx * box.ux + fz * box.uz);
  return d < 0.3 ? obbAlong(poly[0], -box.uz, box.ux) : d < 0.95 ? obbAlong(poly[0], fx, fz) : box;
}

export const bearings = (sides: unknown): XZ[] => (Array.isArray(sides) ? sides.map((s) => BEARING[String(s).toLowerCase().replace(/[\s_-]/g, '')]).filter((i) => i !== undefined).map((i) => yawForward((-i * Math.PI) / 4)) : []);
export const faces = (e: Edge, sides: XZ[]) => sides.some((d) => e.nx * d[0] + e.nz * d[1] > 0.72);

export function wedges(es: Edge[], d: number, spans: [number, number][][]) {
  const n = es.length, out: NonNullable<RoofPlan['slab']>['strips'] = [];
  const starts = (i: number) => spans[i].some(([a]) => a < 0.01), ends = (i: number) => spans[i].some(([, b]) => b > es[i].len - 0.01);
  es.forEach((e, i) => {
    const pi = (i + n - 1) % n, j = (i + 1) % n;
    for (const [s0, s1] of spans[i]) {
      const j0 = s0 < 0.01 && ends(pi), j1 = s1 > e.len - 0.01 && starts(j);
      const on = (s: number): XZ => [e.a[0] + e.tx * s, e.a[1] + e.tz * s];
      const out1 = (p: XZ, o: Edge | undefined): XZ => {
        if (!o) return [p[0] + e.nx * d, p[1] + e.nz * d];
        const k = d / Math.max(0.5, 1 + e.nx * o.nx + e.nz * o.nz);
        return [p[0] + (e.nx + o.nx) * k, p[1] + (e.nz + o.nz) * k];
      };
      const A = on(s0), B = on(s1);
      out.push({ q: [A, B, out1(B, j1 ? es[j] : undefined), out1(A, j0 ? es[pi] : undefined)], e, s0, s1, cap0: !j0, cap1: !j1 });
    }
  });
  return out;
}

export function emitSlab(m: MeshBuf, s: NonNullable<RoofPlan['slab']>, deck: Surf) {
  const { strips, y0, y1, side, under } = s, P = (p: XZ, y: number): P3 => [p[0], y, p[1]];
  const face = (a: XZ, b: XZ, nx: number, nz: number) => m.faceTo([P(a, y0), P(b, y0), P(b, y1), P(a, y1)], nx, 0, nz);
  for (const { q: [a, b, B, A], e, cap0, cap1 } of strips) {
    m.paint(deck).faceTo([P(a, y1), P(b, y1), P(B, y1), P(A, y1)], 0, 1, 0);
    m.paint(under).faceTo([P(a, y0), P(b, y0), P(B, y0), P(A, y0)], 0, -1, 0);
    m.paint(side);
    face(A, B, e.nx, e.nz);
    if (cap0) face(a, A, -e.tx, -e.tz);
    if (cap1) face(b, B, e.tx, e.tz);
  }
}

function skirtStrips(poly: Polygon, sides: XZ[], y: number, run: number, rise: number, over: number, covered?: (e: Edge) => boolean): RoofPlan {
  const es = edgesOf(poly[0]), n = es.length, top = y + rise, k = Math.min(run, interiorPoint(poly).r * 0.9);
  const on = es.map((e) => e.len > 0.3 && faces(e, sides) && !covered?.(e));
  const plan: RoofPlan = { shape: 'flat', eave: y, top, faces: [], walls: [], flat: [poly], flatY: y, ridges: [], eaves: [], box: obb(poly[0]), heightAt: () => y, skirt: 'some', backs: [] };
  const P = (p: XZ, h: number): P3 => [p[0], h, p[1]];
  const corner = (i: number, d: number): XZ => {
    const a = es[i], b = es[(i + 1) % n], c = 1 + a.nx * b.nx + a.nz * b.nz, s = d / Math.max(0.4, c);
    return [a.b[0] - (a.nx + b.nx) * s, a.b[1] - (a.nz + b.nz) * s];
  };
  const strips: { e: Edge; f: P3[] }[] = [];
  es.forEach((e, i) => {
    if (!on[i]) return;
    const pi = (i + n - 1) % n, j = (i + 1) % n;
    const end = (p: XZ, c: number, joined: boolean, d: number): XZ => (joined ? corner(c, d) : [p[0] - e.nx * d, p[1] - e.nz * d]);
    const A = end(e.a, pi, on[pi], k), B = end(e.b, i, on[j], k);
    const f = [P(e.a, y), P(e.b, y), P(B, top), P(A, top)];
    plan.faces.push(f); strips.push({ e, f });
    plan.backs!.push({ pts: [P(A, y), P(B, y), P(B, top), P(A, top)], n: [-e.nx, -e.nz], end: false });
    if (!on[pi]) plan.backs!.push({ pts: [P(e.a, y), P(A, y), P(A, top)], n: [-e.tx, -e.tz], end: true });
    if (!on[j]) plan.backs!.push({ pts: [P(e.b, y), P(B, y), P(B, top)], n: [e.tx, e.tz], end: true });
    if (over > 0) {
      const drop = over * Math.min(1, rise / k);
      plan.eaves.push({ q: [P(e.a, y), P(e.b, y), P(end(e.b, i, on[j], -over), y - drop), P(end(e.a, pi, on[pi], -over), y - drop)], rake: false });
    }
  });
  if (!strips.length) return { shape: 'flat', eave: y, top: y, faces: [], walls: [], flat: [poly], flatY: y, ridges: [], eaves: [], box: plan.box, heightAt: () => y };
  plan.heightAt = (x, z) => {
    for (const { e, f } of strips) if (inside(f, x, z)) return y + (rise * -((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz)) / k;
    return y;
  };
  return plan;
}

function planPlain(poly: Polygon, roof: Roof | undefined, eave: number, overhang: number, pitch: number): RoofPlan {
  if (roof?.ridge !== undefined) { const p = planAny(poly, roof, eave, overhang, pitch); if (p.lopsided) return p; }
  if (!Number.isFinite(roof?.yaw) || roofShape(roof!.shape) !== 'gabled' || (roof!.variant && roof!.variant !== 'cross_gabled')) return planAny(poly, roof, eave, overhang, pitch);
  if (roof!.variant) {
    const nat = planAny(poly, roof, eave, overhang, pitch);
    if (!crosses(nat)) return nat;
    const held = planAny(poly, roof, eave, overhang, pitch, true);
    return held.walls.length && !crosses(held) ? held : nat;
  }
  if (poly.length === 1 && poly[0].length <= 4) return planAny(poly, roof, eave, overhang, pitch, true);
  const natural = planAny(poly, roof, eave, overhang, pitch);
  if (natural.walls.length && !crosses(natural)) return natural;
  const held = planAny(poly, roof, eave, overhang, pitch, true);
  if (held.walls.length && !crosses(held) && (roof!.height || held.top - eave < Math.max(5, (natural.top - eave) * 1.6))) return held;
  if (poly.length === 1 && polyArea(poly) / (4 * held.box.hl * held.box.hw) > 0.55) return planAny(poly, roof, eave, overhang, pitch, false, true);
  return held.walls.length && (!natural.walls.length || !crosses(held)) ? held : natural;
}

function crosses(r: RoofPlan) {
  let along = 0, across = 0;
  for (const [a, b] of r.ridges) {
    if (a[1] < r.eave + (r.top - r.eave) * 0.6) continue;
    const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz) || 1e-9;
    if (Math.abs(dx * r.box.ux + dz * r.box.uz) / l > 0.85) along += l; else across += l;
  }
  return across > 1 && across * 3 > along;
}

function planAny(poly: Polygon, roof: Roof | undefined, eave: number, overhang: number, pitch: number, hold = false, prism = false): RoofPlan {
  let shape = roofShape(roof?.shape);
  const variant = VARIANTS.includes(roof?.variant ?? '') ? roof!.variant : VARIANTS.includes(roof?.shape ?? '') ? roof!.shape : undefined;
  if (variant) shape = variant === 'conical' ? 'pyramidal' : variant === 'sawtooth' ? 'other' : 'gabled';
  const lean = shape === 'gabled' && !variant && typeof roof?.ridge === 'number' && roof.ridge > 0 && roof.ridge < 1 && Math.abs(roof.ridge - 0.5) > 0.01 ? Math.min(0.95, Math.max(0.05, roof.ridge)) : undefined;
  const down = (shape === 'skillion' || lean) && Number.isFinite(roof?.slopeYaw) ? yawForward(roof!.slopeYaw!) : undefined;
  const fixed = !!down || Number.isFinite(roof?.yaw);
  let box = obb(poly[0]);
  if (fixed) {
    const [fx, fz] = down ? [down[1], -down[0]] : yawForward(roof!.yaw!), d = fx * box.ux + fz * box.uz;
    if (Math.abs(d) < 0.3) box = obbAlong(poly[0], -box.uz, box.ux);
    else if (Math.abs(d) < 0.95 && shape === 'gabled' && !variant && poly.length === 1 && poly[0].length === 4) { if (Math.abs(d) < Math.SQRT1_2) box = obbAlong(poly[0], -box.uz, box.ux); }
    else if (Math.abs(d) < 0.95) box = obbAlong(poly[0], fx, fz);
  }
  const area = polyArea(poly);
  const plan: RoofPlan = { shape, variant, eave, top: eave, faces: [], walls: [], flat: [poly], flatY: eave, ridges: [], eaves: [], box, heightAt: level(eave) };
  if (shape === 'flat') return plan;
  const given = roof?.height && roof.height > 0.05 ? roof.height : 0;
  const fill = area / (4 * box.hl * box.hw || 1);

  const square = poly.length === 1 && fill > 0.9;
  if ((variant === 'half_hipped' || variant === 'cross_gabled') && square) return seatGables(boxedGable(plan, box, given || Math.min(box.hw * pitch, 9), overhang), poly, overhang);

  if (lean || shape === 'skillion' || shape === 'round' || variant === 'sawtooth' || (variant === 'gambrel' && square) || prism) {
    const W = box.hw * 2;
    const o0 = obbPoint(box, 0, -1), oc = obbPoint(box, 0, 0), flip = down && (o0[0] - oc[0]) * down[0] + (o0[1] - oc[1]) * down[1] < 0;
    const teeth = Math.max(2, Math.round(W / 7)), tw = W / teeth;
    const H = given || (lean ? Math.min(box.hw * pitch, 7) : shape === 'round' ? Math.min(box.hw * 0.7, 14) : shape === 'skillion' ? Math.min(W * 0.25, 5) : variant === 'sawtooth' ? Math.min(3, tw * 0.4) : prism ? Math.min(box.hw * pitch, 7) : Math.min(box.hw * 0.9, 8));
    const knee = box.hw * 0.6;
    const peak = lean ? (flip ? 1 : -1) * (lean - 0.5) * W : 0;
    if (lean) plan.lopsided = true;
    const prof = (b: number) => {
      if (lean) return H * Math.max(0, b < peak ? (b + box.hw) / (peak + box.hw) : (box.hw - b) / (box.hw - peak));
      const s = Math.min(1, Math.max(0, (b + box.hw) / W));
      if (prism) return H * Math.max(0, 1 - Math.abs(b) / box.hw);
      if (variant === 'gambrel') { const d = Math.abs(b); return d > knee ? ((box.hw - d) / (box.hw - knee)) * 0.65 * H : (0.65 + 0.35 * (1 - d / knee)) * H; }
      return shape === 'skillion' ? (flip ? 1 - s : s) * H : Math.sqrt(Math.max(0, 1 - (2 * s - 1) ** 2)) * H;
    };
    const N = prism || lean ? 2 : shape === 'skillion' ? 1 : variant === 'sawtooth' ? teeth : variant === 'gambrel' ? 4 : 12;
    const cuts = lean ? [-box.hw, peak, box.hw] : variant === 'gambrel' ? [-box.hw, -knee, 0, knee, box.hw] : Array.from({ length: N + 1 }, (_, i) => (shape === 'round' ? -Math.cos((i / N) * Math.PI) * box.hw : -box.hw + (W * i) / N));
    const at = (i: number, b: number) => (variant === 'sawtooth' ? Math.min(1, Math.max(0, (b - cuts[i]) / tw)) * H : prof(b));
    const strip = (b: number) => { let i = 0; while (i < N - 1 && b > cuts[i + 1]) i++; return i; };
    const tris = triangulate(poly).map((t) => t.map((p) => { const l = obbLocal(box, p); return [l[0], l[1]] as [number, number]; }));
    const P = (i: number, a: number, b: number): P3 => { const [x, z] = obbPoint(box, a, b); return [x, eave + at(i, b), z]; };
    if (variant === 'sawtooth') plan.glazing = [];
    for (let i = 0; i < N; i++) for (const t of tris) {
      let c = t;
      if (i > 0) c = clip(c, (p) => p[1] - cuts[i]);
      if (i < N - 1) c = clip(c, (p) => cuts[i + 1] - p[1]);
      if (c.length < 3) continue;
      plan.faces.push(c.map((p) => P(i, p[0], p[1])));
      if (plan.glazing && i < N - 1) for (let k = 0; k < c.length; k++) {
        const p = c[k], q = c[(k + 1) % c.length];
        if (Math.abs(p[1] - cuts[i + 1]) > 1e-6 || Math.abs(q[1] - cuts[i + 1]) > 1e-6 || Math.abs(p[0] - q[0]) < 1e-3) continue;
        const A = P(i, p[0], p[1]), B = P(i, q[0], q[1]);
        plan.glazing.push({ e: { a: [A[0], A[2]], b: [B[0], B[2]], len: Math.abs(q[0] - p[0]), tx: box.ux, tz: box.uz, nx: -box.uz, nz: box.ux }, pts: [[A[0], eave, A[2]], [B[0], eave, B[2]], B, A] });
      }
    }
    for (const r of poly) for (const e of edgesOf(r)) {
      const b0 = obbLocal(box, e.a)[1], b1 = obbLocal(box, e.b)[1];
      const ts = [0, 1];
      if (Math.abs(b1 - b0) > 1e-6) for (const c of cuts) { const t = (c - b0) / (b1 - b0); if (t > 1e-4 && t < 1 - 1e-4) ts.push(t); }
      ts.sort((a, b) => a - b);
      for (let i = 0; i < ts.length - 1; i++) {
        const s = strip(b0 + ((b1 - b0) * (ts[i] + ts[i + 1])) / 2);
        const q = (t: number): [number, number, number] => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t, eave + at(s, b0 + (b1 - b0) * t)];
        const A = q(ts[i]), B = q(ts[i + 1]);
        if (A[2] - eave < 0.01 && B[2] - eave < 0.01) continue;
        plan.walls.push({ e, pts: [[A[0], eave, A[1]], [B[0], eave, B[1]], [B[0], B[2], B[1]], [A[0], A[2], A[1]]] });
      }
    }
    if (variant === 'gambrel' || prism || lean) {
      let a0 = Infinity, a1 = -Infinity;
      for (const t of tris) for (let k = 0; k < 3; k++) { const p = t[k], q = t[(k + 1) % 3]; if ((p[1] > peak) !== (q[1] > peak)) { const a = p[0] + ((q[0] - p[0]) * (peak - p[1])) / (q[1] - p[1]); a0 = Math.min(a0, a); a1 = Math.max(a1, a); } }
      if (a1 > a0) plan.ridges.push([P(1, a0, peak), P(1, a1, peak)]);
    }
    if (lean && overhang > 0) {
      const fall = (z: XZ): P3 => { const b = obbLocal(box, z)[1]; return [z[0], eave + (b < peak ? (b + box.hw) / (peak + box.hw) : (box.hw - b) / (box.hw - peak)) * H, z[1]]; };
      const mix = (a: XZ, b: XZ, t: number): XZ => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const es = edgesOf(poly[0]);
      for (const { q: [qa, qb, qc, qd], e } of wedges(es, overhang, es.map((e) => [[0, e.len] as [number, number]]))) {
        const rake = Math.abs(e.tx * box.ux + e.tz * box.uz) < 0.7;
        const b0 = obbLocal(box, qa)[1], b1 = obbLocal(box, qb)[1], t = (peak - b0) / (b1 - b0 || 1e-9), ts = t > 0.01 && t < 0.99 ? [0, t, 1] : [0, 1];
        for (let i = 1; i < ts.length; i++) plan.eaves.push({ q: [fall(mix(qa, qb, ts[i - 1])), fall(mix(qa, qb, ts[i])), fall(mix(qd, qc, ts[i])), fall(mix(qd, qc, ts[i - 1]))], rake });
      }
    }
    if (shape === 'skillion' && overhang > 0 && Number.isFinite(roof?.overhang)) {
      const g = (flip ? -H : H) / (W || 1), sg = flip ? 1 : -1;
      plan.eaves = monoEaves(poly, overhang, [-box.uz * sg, box.ux * sg], (x, z) => eave + H / 2 + g * obbLocal(box, [x, z])[1]);
    }
    plan.flat = []; plan.top = eave + H;
    plan.heightAt = (x, z) => { const b = obbLocal(box, [x, z])[1]; return eave + at(strip(b), b); };
    return plan;
  }

  if (variant === 'conical') {
    let c: XZ = [box.cx, box.cz], R = Math.min(box.hl, box.hw);
    if (!(poly.length === 1 && fill > 0.72 && inPolygon(poly, c[0], c[1]))) { const ip = interiorPoint(poly); c = ip.p; R = Math.max(0.8, ip.r); }
    else if (Math.max(box.hl, box.hw) < R * 1.25 && fill < 0.9) plan.flat = [];
    const H = given || Math.min(R * 1.8, 15), apex: P3 = [c[0], eave + H, c[1]], n = 20;
    const rim = (i: number): P3 => { const a = (i / n) * Math.PI * 2; return [c[0] + Math.cos(a) * R, eave, c[1] + Math.sin(a) * R]; };
    if (!plan.flat.length) for (const e of edgesOf(poly[0])) plan.faces.push([[e.a[0], eave, e.a[1]], [e.b[0], eave, e.b[1]], apex]);
    else for (let i = 0; i < n; i++) plan.faces.push([rim(i), rim(i + 1), apex]);
    plan.top = eave + H;
    plan.heightAt = (x, z) => eave + H * Math.max(0, 1 - Math.hypot(x - c[0], z - c[1]) / R);
    return plan;
  }

  if (shape === 'pyramidal' && !(poly.length === 1 && fill > 0.72 && inPolygon(poly, box.cx, box.cz))) shape = 'hipped';
  if (shape === 'dome' || shape === 'pyramidal') {
    let c: XZ = [box.cx, box.cz], ra = box.hl, rb = box.hw;
    const whole = poly.length === 1 && fill > 0.72 && inPolygon(poly, c[0], c[1]), long = Math.max(ra, rb) > Math.min(ra, rb) * 1.25;
    if (!whole) { const ip = interiorPoint(poly); c = ip.p; ra = rb = Math.max(1, ip.r * 0.98); }
    else if (shape === 'dome' && long) ra = rb = Math.min(ra, rb);
    const H = given || (shape === 'dome' ? Math.min(ra, rb) * 0.85 : Math.min(ra, rb) * 1.1);
    const o: OBB = { ...box, cx: c[0], cz: c[1] };
    if (shape === 'pyramidal') {
      const apex: P3 = [c[0], eave + H, c[1]];
      for (const e of edgesOf(poly[0])) plan.faces.push([[e.a[0], eave, e.a[1]], [e.b[0], eave, e.b[1]], apex]);
      plan.flat = []; plan.top = eave + H;
      plan.heightAt = (x, z) => { const [a, b] = obbLocal(o, [x, z]); return eave + H * Math.max(0, 1 - Math.max(Math.abs(a) / ra, Math.abs(b) / rb)); };
      return plan;
    }
    const seg = 24, rows = 8;
    const g: P3[][] = [];
    for (let j = 0; j <= rows; j++) {
      const th = (j / rows) * Math.PI / 2, k = Math.cos(th), y = eave + Math.sin(th) * H;
      g.push(Array.from({ length: seg + 1 }, (_, i) => { const a = (-i / seg) * Math.PI * 2, [x, z] = obbPoint(o, Math.cos(a) * ra * k, Math.sin(a) * rb * k); return [x, y, z] as P3; }));
    }
    plan.grid = g; plan.top = eave + H;
    plan.heightAt = (x, z) => { const [a, b] = obbLocal(o, [x, z]), d = (a / ra) ** 2 + (b / rb) ** 2; return d < 1 ? eave + H * Math.sqrt(1 - d) : eave; };
    return plan;
  }

  return sloped(plan, poly, shape, variant, overhang, pitch, given, hold);
}

function sloped(plan: RoofPlan, poly: Polygon, shape: Roof['shape'], variant: string | undefined, overhang: number, pitch: number, given: number, hold: boolean, cut?: { run: number; rise: number; slopes?: (e: Edge) => boolean }, more?: Set<number>): RoofPlan {
  const { eave, box } = plan;
  const simp: Polygon = poly.map((r) => simplifyRing(r, 0.25));
  let gables = new Set<number>();
  const only = cut?.slopes;
  if (only) {
    const es = simp.flatMap((r) => edgesOf(r)), outer = simp[0].length;
    es.forEach((e, i) => { if (i >= outer || !only(e)) gables.add(i); });
    if (gables.size === es.length) {
      for (const e of poly.flatMap((r) => edgesOf(r))) plan.walls.push({ e, pts: [[e.a[0], eave, e.a[1]], [e.b[0], eave, e.b[1]], [e.b[0], eave + given, e.b[1]], [e.a[0], eave + given, e.a[1]]] });
      plan.top = plan.flatY = eave + given; plan.heightAt = deckLevel(plan);
      return plan;
    }
  } else if (more) gables = more;
  else if (shape === 'gabled') {
    gables = gableEdges(simp, box, hold || !!cut, variant === 'cross_gabled');
    if (!gables.size && !hold) gables = gableEdges(simp, box, true);
  }
  const weight = (i: number) => (gables.has(i) ? 0.002 : 1);
  let sk = skeleton(simp, weight);
  let used = simp, gab = gables;
  if (!sk && cut?.slopes) { const k = Math.min(cut.run, interiorPoint(poly).r * 0.6); sk = skeleton(simp, weight, k); if (sk) { cut = { ...cut, run: k }; sk = { ...sk, top: k * 2 }; } }
  if (!sk && gables.size > 1) {
    const es = edgesOf(simp[0]);
    gab = new Set([[...gab].sort((a, b) => es[b].len - es[a].len)[0]]);
    const one = [...gab][0];
    sk = skeleton(simp, (i) => (i === one ? 0.002 : 1));
  }
  if (!sk && gables.size) { gab = new Set(); sk = skeleton(simp); }
  if (!sk) { used = [simplifyRing(poly[0], 1.5)]; sk = skeleton(used); }
  if (!sk) return fallbackHip(plan, poly, cut ? given * 2 : given || Math.min(box.hw * pitch, 6));
  const T = sk.top;
  if (T < 0.3) return plan;

  let H: number, capT = Infinity, slope: number;
  let yOf: (t: number) => number, rise: () => (t: number) => number;
  let knee = 0;
  if (cut) {
    capT = Math.min(cut.run, T * 0.9);
    slope = cut.rise / capT; H = cut.rise;
    rise = () => evenRise(capT, slope);
  } else if (shape === 'mansard') {
    H = given || Math.min(4, Math.max(2.2, T * 0.5));
    knee = Math.min(T * 0.45, H * 0.32);
    capT = Math.min(T, knee + Math.min(T, 3));
    const low = H * 0.85;
    rise = () => mansardRise(knee, low, capT, H);
    slope = low / knee;
  } else {
    slope = pitch;
    const limit = given || Math.min(T * slope, shape === 'other' ? 3 : 9);
    if (given) slope = Math.min(3, Math.max(0.05, given / T));
    else if (T * slope > limit) capT = limit / slope;
    H = Math.min(T, capT) * slope;
    rise = () => evenRise(capT, slope);
  }
  if (variant === 'gambrel') {
    knee = T * 0.4;
    const was = rise(), Y0 = was(T * 0.65), K = (was(Number.isFinite(capT) ? capT : T) - Y0) / ((Number.isFinite(capT) ? capT : T) - knee || 1);
    rise = () => gambrelRise(knee, Y0, capT, K);
  }
  if (capT < T) { const capped = skeleton(used, (i) => (gab.has(i) ? 0.002 : 1), capT); if (!capped && cut) return fallbackHip(plan, poly, H * 2); sk = capped ?? sk; }
  else capT = Infinity;
  yOf = rise();

  const allEdges = used.flatMap((r) => edgesOf(r));
  const lift = (p: number[]): P3 => [p[0], eave + yOf(p[2]), p[1]];
  const pieces: { pts: P3[]; e: SkelEdge }[] = [];
  for (const s of sk.sweeps) {
    const e = sk.edges[s.edge];
    if (gab.has(s.edge)) {
      const w = allEdges[s.edge];
      const flat3 = (p: number[]): P3 => { const d = (p[0] - w.a[0]) * w.nx + (p[1] - w.a[1]) * w.nz; return [p[0] - w.nx * d, eave + yOf(p[2]), p[1] - w.nz * d]; };
      const q = s.pts.map((p) => [p[0], p[1], p[2]]);
      for (const part of knee ? [clip(q, (p) => knee - p[2]), clip(q, (p) => p[2] - knee)] : [q]) if (part.length >= 3) plan.walls.push({ e: w, pts: part.map(flat3) });
      continue;
    }
    let parts: P4[][] = [s.pts.map((p) => [p[0], p[1], 0, p[2]] as P4)];
    if (knee) parts = [clip(parts[0], (p) => knee - p[3]), clip(parts[0], (p) => p[3] - knee)];
    for (const part of parts) if (part.length >= 3) {
      const pts = part.map((p): P3 => [p[0], eave + yOf(p[3]), p[1]]);
      plan.faces.push(pts); pieces.push({ pts, e });
    }
    const [, , b, a] = s.pts;
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.5 && Math.abs(a[2] - b[2]) < 1e-3 && !Number.isFinite(capT)) {
      const A = lift(a), B = lift(b);
      if (!plan.ridges.some(([C, D]) => Math.hypot(C[0] - B[0], C[2] - B[2]) < 0.05 && Math.hypot(D[0] - A[0], D[2] - A[2]) < 0.05)) plan.ridges.push([A, B]);
    }
  }
  plan.top = eave + H;
  plan.flat = [];
  if (sk.cap.length) {
    plan.flatY = eave + yOf(capT);
    const outers = sk.cap.filter((r) => polyArea([r]) > 0), holes = sk.cap.filter((r) => polyArea([r]) < 0);
    plan.flat = outers.map((r) => [r, ...holes.filter((h) => inPolygon([r], h[0][0], h[0][1]))]);
  }
  plan.heightAt = piecesHeight(plan, pieces, eave, yOf);

  if (shape === 'gabled' && variant !== 'gambrel' && !cut && used === simp) plan.withGable = moreGable(plan, poly, simp, gab, shape, variant, overhang, pitch, given, hold);
  if (overhang > 0 && !knee) {
    const drop = overhang * (cut ? Math.min(slope, 1) : slope), ext = used.map((r) => offsetRing(r, overhang));
    let k = 0;
    used.forEach((r, ri) => {
      for (let i = 0; i < r.length; i++, k++) {
        const j = (i + 1) % r.length, A = r[i], B = r[j];
        if (gab.has(k)) {
          if (cut?.slopes) continue;
          const w = allEdges[k];
          for (const s of sk!.sweeps) if (s.edge === k) {
            for (const [p, q] of [[s.pts[0], s.pts[3]], [s.pts[1], s.pts[2]]]) {
              const run = (q[0] - p[0]) * w.tx + (q[1] - p[1]) * w.tz;
              if (Math.abs(run) < 0.05) continue;
              const I = (m: number[], o: number): P3 => { const d = (m[0] - w.a[0]) * w.nx + (m[1] - w.a[1]) * w.nz - o; return [m[0] - w.nx * d, eave + yOf(m[2]), m[1] - w.nz * d]; };
              const lo = (m: number[]) => (m[2] < 1e-6 ? [m[0] - w.tx * Math.sign(run) * overhang, m[1] - w.tz * Math.sign(run) * overhang, -overhang] : m);
              plan.eaves.push({ q: [I(lo(p), 0), I(q, 0), I(q, overhang), I(lo(p), overhang)], rake: true });
            }
          }
          continue;
        }
        const n = r.length, w = allEdges[k];
        const prevG = ri === 0 && gab.has((k + n - 1) % n), nextG = ri === 0 && gab.has((k + 1) % n);
        const D: XZ = prevG ? [A[0] + w.nx * overhang - w.tx * overhang, A[1] + w.nz * overhang - w.tz * overhang] : ext[ri][i];
        const C: XZ = nextG ? [B[0] + w.nx * overhang + w.tx * overhang, B[1] + w.nz * overhang + w.tz * overhang] : ext[ri][j];
        const A2: XZ = prevG ? [A[0] - w.tx * overhang, A[1] - w.tz * overhang] : A, B2: XZ = nextG ? [B[0] + w.tx * overhang, B[1] + w.tz * overhang] : B;
        plan.eaves.push({ q: [[A2[0], eave, A2[1]], [B2[0], eave, B2[1]], [C[0], eave - drop, C[1]], [D[0], eave - drop, D[1]]], rake: false });
      }
    });
  }
  letGo(sk.sweeps, sk.edges, allEdges, pieces);
  return plan;
}

function moreGable(plan: RoofPlan, poly: Polygon, simp: Polygon, gab: Set<number>, shape: Roof['shape'], variant: string | undefined, overhang: number, pitch: number, given: number, hold: boolean): NonNullable<RoofPlan['withGable']> {
  const { eave, box } = plan;
  return (d, keep = () => false) => {
  const es = edgesOf(simp[0]), n = es.length;
  const cands: { i: number; s: number; drop?: number }[] = [];
  es.forEach((e, i) => {
    if (gab.has(i) || e.len < 3 || e.nx * d[0] + e.nz * d[1] < 0.8) return;
    const l = (i + n - 1) % n, r = (i + 1) % n, p = es[l], q = es[r], left = isConvex(p, e), right = isConvex(e, q);
    const beside = [l, r].filter((k) => gab.has(k)), out = (v: XZ) => v[0] * e.nx + v[1] * e.nz;
    const set = es.reduce((t, o) => Math.max(t, out(o.a)), -Infinity) - out(e.a);
    if (Math.abs(e.tx * box.ux + e.tz * box.uz) < 0.3 && (left || right) && set < e.len * 1.2 && e.len > box.hw && !beside.length) { cands.push({ i, s: 100 + e.len - set }); return; }
    const wings = (left ? p.len : 0) + (right ? q.len : 0);
    if (variant !== 'cross_gabled' || !left || !right || Math.min(p.len, q.len) < 1.5 || wings < 4 || e.len > 14 || gab.size >= 6) return;
    if (beside.length > 1 || beside.some((k) => keep(es[k]))) return;
    cands.push({ i, s: 50 + Math.min(p.len, q.len) * 2 + e.len * 0.5 - beside.length * 20, drop: beside[0] });
  });
  const has = (P: RoofPlan, k: number) => P.walls.some((w) => w.e.a === es[k].a);
  for (const { i, drop } of cands.sort((a, b) => b.s - a.s).slice(0, 3)) {
    const want = new Set([...gab, i]);
    if (drop !== undefined) want.delete(drop);
    const next = sloped({ ...plan, faces: [], walls: [], flat: [poly], flatY: eave, ridges: [], eaves: [], top: eave, heightAt: level(eave), withGable: undefined }, poly, shape, variant, overhang, pitch, given, hold, undefined, want);
    const rise = Math.max(0, ...next.walls.filter((w) => w.e.a === es[i].a).flatMap((w) => w.pts.map((p) => p[1] - eave)));
    const grow = (next.top - eave) / (plan.top - eave);
    if (rise >= Math.max(1.2, (plan.top - eave) * 0.5) && grow > 0.75 && grow < 1.35 && [...want].every((k) => has(next, k) || !has(plan, k))) return next;
  }
  return undefined;
};
}

function boxedGable(plan: RoofPlan, o: OBB, H: number, over: number): RoofPlan {
  const { hl: L, hw: W } = o, y = plan.eave;
  const P = (a: number, b: number, h: number): P3 => { const [x, z] = obbPoint(o, a, b); return [x, y + h, z]; };
  const [wa, pb, pa, wb] = edgesOf(rectRing(o, -L, -W, L, W));
  const main = (b: number) => H * Math.max(0, 1 - Math.abs(b) / W);
  if (plan.variant === 'half_hipped') {
    const hc = H * 0.6, bc = W * 0.4, inset = Math.min(L * 0.5, bc), slope = H / W, lo = (-over * slope);
    for (const s of [-1, 1]) {
      plan.faces.push([P(-L, s * W, 0), P(L, s * W, 0), P(L, s * bc, hc), P(-L, s * bc, hc)], [P(-L, s * bc, hc), P(L, s * bc, hc), P(L - inset, 0, H), P(-L + inset, 0, H)]);
      plan.faces.push([P(s * L, -bc, hc), P(s * L, bc, hc), P(s * (L - inset), 0, H)]);
      plan.walls.push({ e: s < 0 ? wa : pa, pts: [P(s * L, -W, 0), P(s * L, W, 0), P(s * L, bc, hc), P(s * L, -bc, hc)] });
      if (over > 0) plan.eaves.push({ q: [P(-L, s * W, 0), P(L, s * W, 0), P(L, s * (W + over), lo), P(-L, s * (W + over), lo)], rake: false });
    }
    plan.ridges.push([P(-L + inset, 0, H), P(L - inset, 0, H)]);
    plan.heightAt = (x, z) => { const [a, b] = obbLocal(o, [x, z]); return y + Math.min(main(b), hc + ((L - Math.abs(a)) / (inset || 1)) * (H - hc)); };
  } else {
    const c = Math.min(W, L * 0.8), cross = (a: number) => H * Math.max(0, 1 - Math.abs(a) / c);
    for (const s of [-1, 1]) for (const t of [-1, 1]) {
      plan.faces.push([P(s * L, t * W, 0), P(s * c, t * W, 0), P(0, 0, H), P(s * L, 0, H)]);
      plan.faces.push([P(s * c, t * W, 0), P(0, t * W, H), P(0, 0, H)]);
      if (over > 0 && L - c > 0.1) plan.eaves.push({ q: [P(s * c, t * W, 0), P(s * L, t * W, 0), P(s * L, t * (W + over), (-over * H) / W), P(s * c, t * (W + over), (-over * H) / W)], rake: false });
    }
    for (const s of [-1, 1]) {
      plan.walls.push({ e: s < 0 ? wa : pa, pts: [P(s * L, -W, 0), P(s * L, W, 0), P(s * L, 0, H)] });
      plan.walls.push({ e: s < 0 ? wb : pb, pts: [P(-c, s * W, 0), P(c, s * W, 0), P(0, s * W, H)] });
    }
    plan.ridges.push([P(-L, 0, H), P(L, 0, H)], [P(0, -W, H), P(0, W, H)]);
    plan.heightAt = (x, z) => { const [a, b] = obbLocal(o, [x, z]); return y + Math.max(main(b), cross(a)); };
  }
  const under = plan.flat[0];
  plan.flat = []; plan.top = y + H;
  return flushGables(plan, o, under);
}

function fallbackHip(plan: RoofPlan, poly: Polygon, H: number): RoofPlan {
  const r = poly[0], d = Math.min(2, interiorPoint(poly).r * 0.6), inner = offsetRing(r, -d), y = plan.eave;
  for (let i = 0; i < r.length; i++) {
    const j = (i + 1) % r.length;
    plan.faces.push([[r[i][0], y, r[i][1]], [r[j][0], y, r[j][1]], [inner[j][0], y + H * 0.5, inner[j][1]], [inner[i][0], y + H * 0.5, inner[i][1]]]);
  }
  plan.flat = poly.length > 1 ? [poly] : [[inner]];
  plan.flatY = poly.length > 1 ? y : y + H * 0.5;
  plan.top = y + H * 0.5;
  plan.heightAt = deckLevel(plan);
  return plan;
}

export function emitRoof(m: MeshBuf, r: RoofPlan, surf: Surf, wall: Surf, trim: Surf, deck: Surf, lod: number) {
  if (r.flat.length) { m.paint(r.decked || r.shape === 'flat' || r.shape === 'dome' || r.shape === 'pyramidal' ? deck : surf); for (const f of r.flat) m.cap(f, r.flatY); }
  if (r.slab) emitSlab(m, r.slab, deck);
  m.paint(surf);
  for (const f of r.faces) m.faceTo(f, 0, 1, 0);
  if (r.grid) {
    const g = r.grid, rows = g.length - 1, seg = g[0].length - 1;
    const c = g[rows][0], H = c[1] - r.eave, s0 = m.nv;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const p = g[j][i], b = g[0][i], R = Math.hypot(b[0] - c[0], b[2] - c[2]) || 1;
      let nx = (p[0] - c[0]) / (R * R), ny = (p[1] - r.eave) / (H * H), nz = (p[2] - c[2]) / (R * R);
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      m.v(p[0], p[1], p[2], nx, ny, nz, (i / seg) * 6.28 * R, (j / rows) * 1.57 * H);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const a = s0 + j * (seg + 1) + i; m.q(a, a + 1, a + seg + 2, a + seg + 1); }
  }
  for (const b of r.backs ?? []) m.paint(b.end ? { c: surf.c, s: 0 } : deck).faceTo(b.pts, b.n[0], 0, b.n[1]);
  m.paint(wall);
  for (const w of r.walls) m.paint(w.surf ?? wall).faceTo(w.pts, w.e.nx, 0, w.e.nz);
  if (r.glazing) { m.paint({ c: 0x5a7080, s: SURF.glass }); for (const w of r.glazing) m.faceTo(w.pts, w.e.nx, 0, w.e.nz); }
  if (lod > 1 || !r.eaves.length && !r.ridges.length) return;
  const th = 0.16, dn = (p: P3): P3 => [p[0], p[1] - th, p[2]];
  for (const { q, inner } of r.eaves) {
    m.paint(surf); m.faceTo(q, 0, 1, 0);
    if (lod > 0) continue;
    m.paint(trim);
    m.faceTo(q.map(dn), 0, -1, 0);
    if (!inner) m.faceTo([q[3], q[2], dn(q[2]), dn(q[3])], q[3][0] - q[0][0], 0, q[3][2] - q[0][2]);
  }
  if (lod === 0 && r.shape === 'skillion') eaveEnds(m.paint(trim), r.eaves, th);
  if (lod === 0 && r.shape !== 'mansard') {
    m.paint({ c: surf.c, s: 0 });
    for (const [a, b] of r.ridges) if (Math.abs(a[1] - b[1]) < 0.05) m.beam([a[0], a[1] - 0.04, a[2]], [b[0], b[1] - 0.04, b[2]], 0.28);
  }
}
