import type { XZ } from '../../../core/data.ts';
import type { Solids } from '../fix/cores-climb.ts';
import { inRect, type Rect } from '../geom.ts';
import type { Mesher } from '../mesher.ts';
import type { PRoom, Plan } from '../plan.ts';
import { drawRim, openEdges, solidRim } from './genstair-draw.ts';
import { isSideEntry, legY, type Leg, type Shape } from './genstair-shape.ts';

export interface Rim { a: XZ; b: XZ; y: number; top: number; pad?: Rect }
const CLEAR = 0.27, UNDER = 0.6, RAIL = 0.95, BODY = 0.55, PAD = 0.25, BRIDGE = 0.4;

const sides = ({ x0, z0, x1, z1 }: Rect): { a: XZ; b: XZ; out: XZ }[] => [
  { a: [x0, z0], b: [x1, z0], out: [0, -1] }, { a: [x1, z0], b: [x1, z1], out: [1, 0] },
  { a: [x1, z1], b: [x0, z1], out: [0, 1] }, { a: [x0, z1], b: [x0, z0], out: [-1, 0] },
];
const inside = (l: Leg, x: number, z: number) => inRect(l.r, x, z, -0.01);

function flightOver(over: readonly Shape[], x: number, z: number) {
  let y = Infinity;
  for (const s of over) for (const l of s.legs) if (inside(l, x, z)) y = Math.min(y, legY(l, x, z));
  return y;
}

function stepsOn(s: Shape, x: number, z: number, out: XZ) {
  const l = s.legs[0];
  if (!inRect(l.r, x, z, 0.03)) return false;
  const end = -(l.d[0] * out[0] + l.d[1] * out[1]) > 0.5 && legY(l, x, z) < 0.05;
  return end ? (s.foot[0] - x) * out[0] + (s.foot[1] - z) * out[1] > 0.2 && Math.abs((s.foot[0] - x) * out[1] - (s.foot[1] - z) * out[0]) < s.w : isSideEntry(s, true, x, z, out);
}

const footEnd = (s: Shape, x: number, z: number, out: XZ) => -(s.legs[0].d[0] * out[0] + s.legs[0].d[1] * out[1]) > 0.5 && legY(s.legs[0], x, z) < 0.05;

export function wallBeside(p: Plan, r: PRoom) {
  const spans = r.walls.flatMap((w) => p.solids(w).map(([a, b]) => ({ w, a, b })));
  return (x: number, z: number, ux: number, uz: number) => spans.some(({ w, a, b }) => {
    const den = ux * w.dz - uz * w.dx;
    if (Math.abs(den) < 0.8) return false;
    const dx = w.a[0] - x, dz = w.a[1] - z, d = (dx * w.dz - dz * w.dx) / den, t = (dx * uz - dz * ux) / den;
    return d > -0.05 && d < BODY - 0.1 && t >= a && t <= b;
  });
}

export function rimOf(s: Shape, holes: readonly Rect[], over: readonly Shape[], walled: (x: number, z: number, ux: number, uz: number) => boolean): Rim[] {
  const out: Rim[] = [], last = s.legs[s.legs.length - 1];
  const inHole = (x: number, z: number) => holes.some((o) => inRect(o, x, z, -0.01));
  const feet = over.flatMap((o) => footOf(o, inHole)), pads = feet.flatMap((e) => (e.pad ? [e.pad] : []));
  for (const h of holes) for (const e of sides(h)) {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.ceil(len / 0.1));
    const along = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const back: XZ = [-e.out[0], -e.out[1]];
    const free = (t: number) => {
      const q = along(t), x = q[0] + e.out[0] * 0.08, z = q[1] + e.out[1] * 0.08;
      if (inHole(x, z) || walled(q[0], q[1], e.out[0], e.out[1])) return 0;
      if (inRect(last.r, q[0], q[1], 0.01)) {
        if (isSideEntry(s, false, q[0], q[1], e.out)) return 0;
        if (legY(last, q[0], q[1]) >= s.rise - 0.05 && last.d[0] * e.out[0] + last.d[1] * e.out[1] >= 0.5) return 0;
      }
      const near = flightOver(over, q[0] - e.out[0] * 0.08, q[1] - e.out[1] * 0.08), far = flightOver(over, x, z);
      const lid = Math.min(near, far) - CLEAR;
      if (over.some((o) => stepsOn(o, q[0], q[1], e.out) || stepsOn(o, q[0] + e.out[1] * 0.1, q[1] + e.out[0] * 0.1, e.out) || stepsOn(o, q[0] - e.out[1] * 0.1, q[1] - e.out[0] * 0.1, e.out))) return 0;
      if (pads.some((b) => inRect(b, q[0] - e.out[0] * 0.08, q[1] - e.out[1] * 0.08))) return 0;
      if (lid >= UNDER) return lid;
      if (near < Infinity && far < Infinity) return 0;
      const from = near < Infinity ? e.out : back;
      return over.some((o) => inRect(o.legs[0].r, q[0], q[1], 0.03) && (footEnd(o, q[0], q[1], from) || isSideEntry(o, true, q[0], q[1], from))) ? Infinity : 0;
    };
    let from = -1, top = Infinity, first = Infinity;
    for (let i = 0; i <= n; i++) {
      const f = i < n ? free((i + 0.5) / n) : 0;
      if (from >= 0 && (!f || (f !== first && Math.abs(Math.min(f, 1.5) - Math.min(first, 1.5)) > 0.2))) {
        out.push({ a: along(from / n), b: along(i / n), y: 0, top });
        from = -1;
      }
      if (!f) continue;
      if (from < 0) { from = i; top = first = f; } else top = Math.min(top, f);
    }
  }
  return [...out, ...feet];
}

const padOf = (a: XZ, b: XZ, out: XZ, d: number): Rect => ({ x0: Math.min(a[0], b[0]) + Math.min(0, out[0] * d), z0: Math.min(a[1], b[1]) + Math.min(0, out[1] * d), x1: Math.max(a[0], b[0]) + Math.max(0, out[0] * d), z1: Math.max(a[1], b[1]) + Math.max(0, out[1] * d) });

function footOf(o: Shape, inHole: (x: number, z: number) => boolean): Rim[] {
  const out: Rim[] = [], l = o.legs[0];
  for (const e of sides(l.r)) {
    const len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]), n = Math.max(1, Math.ceil(len / 0.1));
    const along = (t: number): XZ => [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
    const free = (t: number) => {
      const q = along(t);
      if (!inHole(q[0] + e.out[0] * 0.08, q[1] + e.out[1] * 0.08) || !inHole(q[0] - e.out[0] * 0.08, q[1] - e.out[1] * 0.08)) return false;
      return footEnd(o, q[0], q[1], e.out) || isSideEntry(o, true, q[0], q[1], e.out);
    };
    const span = (q: XZ) => {
      if (!stepsOn(o, q[0], q[1], e.out)) return 0;
      for (let d = 0.05; d <= BRIDGE; d += 0.05) if (!inHole(q[0] + e.out[0] * d, q[1] + e.out[1] * d)) return d + 0.05;
      return 0;
    };
    let seam = 0;
    for (let i = 0; i < n; i++) if (free((i + 0.5) / n)) seam = Math.max(seam, span(along((i + 0.5) / n)));
    if (seam) {
      let lo = n, hi = 0;
      for (let i = 0; i < n; i++) if (span(along((i + 0.5) / n))) { lo = Math.min(lo, i); hi = i + 1; }
      const u = along(lo / n), v = along(hi / n);
      out.push({ a: u, b: v, y: 0, top: 0, pad: padOf(u, v, e.out, seam) });
    }
    let from = -1;
    for (let i = 0; i <= n; i++) {
      const f = i < n && free((i + 0.5) / n) && !span(along((i + 0.5) / n));
      if (f && from < 0) from = i;
      if (f || from < 0) continue;
      const a = along(from / n), b = along(i / n), end = footEnd(o, a[0], a[1], e.out), d = end ? PAD : 0.05;
      const off = (q: XZ): XZ => [q[0] + e.out[0] * d, q[1] + e.out[1] * d];
      out.push({ a: off(a), b: off(b), y: Math.min(legY(l, a[0], a[1]), legY(l, b[0], b[1])), top: Infinity });
      if (!end) { from = -1; continue; }
      out.push({ a, b, y: 0, top: 0, pad: padOf(a, b, e.out, d) });
      for (const q of [a, b]) {
        const s = q === a ? -1 : 1, ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
        if (inHole(q[0] + e.out[0] * d * 0.5 + ux * s * 0.08, q[1] + e.out[1] * d * 0.5 + uz * s * 0.08)) out.push({ a: q, b: off(q), y: 0, top: Infinity });
      }
      from = -1;
    }
  }
  return out;
}

export function lowRims(s: Shape, holes: readonly Rect[]): Rim[] {
  return openEdges(s).filter((e) => !e.end && e.ya < 0.2 && e.yb < 0.2 && holes.some((h) => inRect(h, (e.a[0] + e.b[0]) / 2 + e.out[0] * 0.08, (e.a[1] + e.b[1]) / 2 + e.out[1] * 0.08)))
    .map((e) => ({ a: e.a, b: e.b, y: Math.min(e.ya, e.yb), top: Infinity }));
}

export function drawRims(M: Mesher, rim: readonly Rim[]) {
  for (const e of rim) {
    if (e.pad) { M.box('paint', 0x9c9a94, (e.pad.x0 + e.pad.x1) / 2, -0.1, (e.pad.z0 + e.pad.z1) / 2, e.pad.x1 - e.pad.x0, 0.1, e.pad.z1 - e.pad.z0); continue; }
    const top = Math.min(RAIL, e.top - e.y - 0.05), len = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]);
    if (!e.y && top === RAIL && len >= 0.15) { drawRim(M, [e]); continue; }
    const n = Math.max(1, Math.round(len / 1.1));
    for (const h of [top, top / 2]) M.rod('metal', 0xb0b0b0, [e.a[0], e.y + h, e.a[1]], [e.b[0], e.y + h, e.b[1]], h === top ? 0.04 : 0.03);
    for (let i = 0; i <= n; i++) M.box('metal', 0x8a8a8a, e.a[0] + ((e.b[0] - e.a[0]) * i) / n, e.y, e.a[1] + ((e.b[1] - e.a[1]) * i) / n, 0.035, top, 0.035);
  }
}

export function solidRims(rim: readonly Rim[], S: Solids) {
  for (const e of rim) {
    if (e.pad) { S.box((e.pad.x0 + e.pad.x1) / 2, -0.1, (e.pad.z0 + e.pad.z1) / 2, e.pad.x1 - e.pad.x0, 0.1, e.pad.z1 - e.pad.z0, 0, true); continue; }
    const fit = (y0: number, h: number) => Math.min(h, e.top - e.y - y0);
    const guard = S.guard;
    solidRim([e], {
      box: (x, y0, z, w, h, d, yaw) => S.box(x, e.y + y0, z, w, fit(y0, h), d, yaw),
      wedge: (pts) => S.wedge(pts),
      ...(guard && { guard: (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) => { if (fit(y0, h) > 0.05) guard(x, e.y + y0, z, w, fit(y0, h), d, yaw); } }),
    });
  }
}

export function rimsOn(p: Plan, runs: readonly { up: boolean; room: number; s: Shape }[]) {
  const above = new Map<Rim[], Rim[]>();
  return {
    rimEdges(s: Shape, holes: readonly Rect[], r: PRoom, _keep?: readonly Rect[], _feet?: readonly XZ[]) {
      const over = runs.filter((o) => o.up && o.room === r.i).map((o) => o.s), rim = rimOf(s, holes, over, wallBeside(p, r));
      above.set(rim, over.flatMap((o) => lowRims(o, holes)));
      return rim;
    },
    drawRim: (M: Mesher, rim: Rim[]) => drawRims(M, [...rim, ...(above.get(rim) ?? [])]),
    solidRim: solidRims,
  };
}
