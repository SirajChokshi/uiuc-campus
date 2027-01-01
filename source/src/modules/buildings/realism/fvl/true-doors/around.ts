
import { absent } from '../../../fields.ts';
import { fitShade, hoodOf, panesNear, recessFrame } from '../../../fixes/clearance.ts';
import { lampSpot } from '../../../fixes/fv3-doorlamp.ts';
import { rampLanding, rampOf } from '../../../fixes/fv3-ramps.ts';
import { porchFit, porchSpan } from '../../../fixes/porch-fit.ts';
import { closedAwning } from '../../../lead-facades/door-covers.ts';
import { sharedPorch } from '../../../lead-facades/shared-porch.ts';
import { at, edgeAB, pt2, shade, SURF as S, MeshBuf, type P3, type Surf } from '../../../mesh.ts';
import type { Door, Model } from '../../../model.ts';
import { onTerrace } from '../../../named.ts';
import type { Edge } from '../../../poly.ts';
import type { Facts } from './facts.ts';
import type { Plan } from './plan.ts';

type Shape = NonNullable<Facts['roof']>;
const surf = (c: number, s: number = S.plain): Surf => ({ c, s });
const DARK = 0x2e3033, GLOW = surf(0xffc98a, S.lamp), GLASS = surf(0x5a7078, S.glass);
const near = (a: number, b: number) => Math.abs(a - b) < 2e-3;

interface Roof {
  s0: number; s1: number; y: number; th: number; d: number; shape: Shape; cloth: boolean; glass: boolean;
  awning: boolean;
  keep: boolean;
  face: Surf; top: Surf; was: Surf; under?: Surf; rise: number;
}
interface Flight { a: number; b: number; land: number; had: boolean; at: number[]; surf: Surf }
interface Lamp { s: number; y: number; out: number; hang?: number }
export interface Around { roof?: Roof; flight?: Flight; lamps: Lamp[] }

function roofSurf(o: Door, f: Facts, was: Surf): { face: Surf; top: Surf } {
  const st = o.wall.style, c = f.roofTint;
  switch (f.roofMatter) {
    case 'fabric': { const k = surf(c ?? was.c); return { face: k, top: k }; }
    case 'glass': return { face: surf(c ?? 0x3c4044, S.metal), top: GLASS };
    case 'shingle': return { face: surf(c ?? (st.trim.s === S.metal ? 0xe4e0d6 : st.trim.c)), top: surf(c ?? 0x55524e, S.shingle) };
    case 'concrete': { const k = surf(c ?? 0xb0aba2, S.concrete); return { face: k, top: k }; }
    case 'stone': { const k = surf(c ?? 0xcfc6b0, S.dressed); return { face: k, top: k }; }
    case 'copper': { const k = surf(c ?? 0x6f9a88, S.copper); return { face: k, top: k }; }
    case 'metal': { const k = surf(c ?? 0x3c4044, S.metal); return { face: k, top: k }; }
    case 'wood': { const k = surf(c ?? 0x7a5a40, S.wood); return { face: k, top: k }; }
    case undefined: {
      const k = c === undefined ? was : surf(c, was.s);
      const pitched = f.roof === 'gable' || f.roof === 'hip' || f.roof === 'shed';
      return { face: k, top: pitched && c === undefined && was.s !== S.metal ? surf(0x55524e, S.shingle) : k };
    }
    default: { const never: never = f.roofMatter; void never; return { face: was, top: was }; }
  }
}

function roofOf(M: Model, o: Door, f: Facts): Roof | undefined {
  if (!f.roof && !f.roofMatter && f.roofTint === undefined) return undefined;
  if (o.kind !== 'canopy' && o.kind !== 'awning') return undefined;
  const head = o.ground + o.rise + o.h, docs = Array.isArray(M.b.signs) ? M.b.signs : [];
  const hung = o.main && docs.some((g) => g?.mount === 'canopy' || g?.mount === 'canopy_top');
  let s0: number, s1: number, y: number, th: number, d: number, was: Surf, under: Surf | undefined, awning: boolean, keep: boolean;
  if (o.shade) {
    const k = fitShade(M, o);
    ({ s0, s1, y } = k); d = k.depth; th = k.fascia; was = k.surf; under = k.under; awning = k.kind === 'awning';
    keep = !awning && (hung || th > 0.5);
    if (k.curved) return undefined;
  } else if (o.kind === 'awning') {
    s0 = o.s - o.w / 2 - 0.4; s1 = o.s + o.w / 2 + 0.4; y = head - 0.1; th = 0.3; d = o.depth; was = surf(o.wall.style.awning); awning = true; keep = false;
  } else {
    const k = hoodOf(M, o) as ReturnType<typeof hoodOf> & { cs?: Surf };
    if (k.colonnade) return undefined;
    s0 = o.s - k.hw; s1 = o.s + k.hw; y = k.cy; th = k.th; d = k.d; was = k.cs ?? surf(0x3c4044, S.metal); awning = false;
    keep = hung || th > 0.5 || (!absent(M.b, 'columns') && d > 1.8 && o.w > 2.5 && M.seed % 2 === 1);
  }
  if (awning && docs.some((g) => g?.mount === 'canopy' || g?.mount === 'canopy_top')) return undefined;
  const cloth = f.roofMatter === 'fabric' || (awning && !f.roofMatter);
  const { face: plainFace, top } = roofSurf(o, cloth ? { ...f, roofMatter: 'fabric' } : f, was);
  const face = f.fasciaTint === undefined ? plainFace : surf(f.fasciaTint);
  let shape: Shape = f.roof ?? (awning ? 'shed' : 'flat');
  const w = s1 - s0, base = keep ? y + th : awning ? y + th : y + Math.min(th, 0.14);
  let room = M.masses[o.mass].y1 - base - 0.1;
  for (const p of panesNear(M, o, { s0, s1, y0: base, y1: base + 1.5 })) if (p.y1 > base + 0.05) room = Math.min(room, p.y0 - p.lip - base);
  const want = shape === 'gable' ? Math.min(0.9, w * 0.3) : shape === 'hip' ? 0.5 : shape === 'shed' ? Math.min(0.5, d * 0.3) : Math.min(0.8, w * 0.28);
  const rise = Math.min(want, awning ? Math.max(room, Math.min(0.9, d * 0.42)) : room);
  if (shape !== 'flat' && rise < 0.2) {
    if (!f.roofMatter && f.roofTint === undefined) return undefined;
    shape = awning ? 'shed' : 'flat';
  }
  if (keep && shape === 'flat' && face.c === was.c && face.s === was.s) return undefined;
  return { s0, s1, y, th, d, shape, cloth, glass: f.roofMatter === 'glass', awning, keep, face, top, was, under, rise };
}

function flightOf(M: Model, o: Door, f: Facts): Flight | undefined {
  if (!f.rail || o.rise < 0.25 || o.kind === 'porch' || o.cols) return undefined;
  if (M.terraces && onTerrace(M.terraces, pt2(o.wall.e, o.s, 1), o.ground + o.rise)) return undefined;
  let x: number, land: number;
  switch (o.kind) {
    case 'flush': x = 0.4; land = 0.8; break;
    case 'stoop': x = 0.4; land = Math.min(1.2, o.depth); break;
    case 'recess': x = recessFrame(M, o); land = 1; break;
    case 'awning': x = 0.4; land = 1; break;
    case 'arch': case 'surround': x = 1; land = 1.2; break;
    case 'canopy': x = 0.6; land = 1.2; break;
    case 'portico': x = (o.span - o.w) / 2 + 0.2; land = o.depth + 0.2; break;
    default: return undefined;
  }
  const a = o.s - o.w / 2 - x, b = o.s + o.w / 2 + x, had = Math.ceil(o.rise / 0.17) >= 4 && b - a < 8;
  if (had && f.rail === 'two' && f.railTint === undefined) return undefined;
  if (o.ramp && o.rise > 0.1 && !o.wall.arc) {
    const e = o.seat ? edgeAB(pt2(o.wall.e, 0, o.seat), pt2(o.wall.e, o.wall.e.len, o.seat)) : o.wall.e;
    land = rampOf(M, o, e, a, b, land)?.land ?? land;
  }
  const inset = b - a >= 8 ? Math.max(0.1, (b - a) / 2 - 1.5) : 0.1;
  return { a, b, land, had, at: f.rail === 'one' ? [o.s] : [a + inset, b - inset], surf: surf(f.railTint ?? DARK, S.metal) };
}

function lampsOf(M: Model, o: Door, P: Plan, R: Roof | undefined): Lamp[] {
  const f = P.f, y = o.ground + o.rise, head = y + o.h, open = o.kind === 'flush' || o.kind === 'stoop';
  if (!f.lamp || o.kind === 'vestibule' || o.kind === 'store' || o.kind === 'garage') return [];
  const paired = o.kind === 'arch' || o.kind === 'surround' || o.kind === 'portico';
  if (f.lamp === 'hang') {
    if (o.kind === 'arch') return [{ s: o.s, y: head + Math.min(0.1, o.w * 0.1), out: 0.3, hang: head + o.w / 2 }];
    if (R) return [{ s: o.s, y: R.y - 0.45, out: R.d * 0.6, hang: R.y }];
    if (P.cover) return [{ s: o.s, y: P.cover.y - (f.cover === 'curved' ? -0.1 : 0.45), out: P.cover.d * 0.6, hang: f.cover === 'curved' ? P.peak : P.cover.y }];
    if (o.shade) { const k = fitShade(M, o); return [{ s: o.s, y: k.y - 0.45, out: Math.min(1.2, k.depth * 0.6), hang: k.y }]; }
    if (o.kind === 'canopy') { const k = hoodOf(M, o); return [{ s: o.s, y: k.cy - 0.45, out: Math.min(1.2, k.d * 0.6), hang: k.cy }]; }
    if (o.kind === 'recess') return [{ s: o.s, y: head - 0.35, out: o.depth * 0.6, hang: head }];
    if (o.cols && !o.cols.arc && o.kind === 'portico') { const t = y + Math.max(o.cols.h, o.h + 0.2); return t - head > 0.3 ? [{ s: o.s, y: t - 0.6, out: Math.min(1.2, o.depth * 0.5), hang: t }] : []; }
    return [];
  }
  if (f.lamp === 'over') {
    if (!open) return [];
    const F = P.frame;
    if (F?.crown) return [{ s: o.s, y: P.peak - F.crown, out: F.d + 0.12 }];
    const lo = Math.max(head + 0.12, P.peak) + 0.1;
    if (lo + 0.4 > M.masses[o.mass].y1 || panesNear(M, o, { s0: o.s - 0.2, s1: o.s + 0.2, y0: lo, y1: lo + 0.4 }).length) return [];
    return [{ s: o.s, y: lo, out: 0 }];
  }
  if (paired) return [];
  let ly = y + 1.8;
  if (o.kind === 'porch') { const r = o.wall.runs.find((k) => o.s >= k.s0 && o.s <= k.s1) ?? o.wall.runs[0], G = sharedPorch(M, o), [pa, pb] = G?.span ?? porchSpan(o, r); ly = Math.min(ly, (G?.fit ?? porchFit(M, o, pa, pb)).ceiling - 0.5); }
  if (o.shade) ly = Math.min(ly, fitShade(M, o).y - 0.45);
  const F = P.frame;
  if (f.lamp === 'pair' && F && F.w >= 0.2) return [-1, 1].map((k) => ({ s: k < 0 ? P.A - F.w / 2 : P.Z + F.w / 2, y: ly, out: F.d }));
  const gap = Math.max(o.w / 2 + (o.kind === 'recess' ? recessFrame(M, o) + 0.25 : 0.45), P.half + 0.28);
  const out: Lamp[] = [];
  for (const k of f.lamp === 'pair' ? [-1, 1] : [1]) {
    const s = lampSpot(M, o, o.s + k * gap, ly);
    if (s !== undefined && Math.sign(s - o.s) === k && Math.abs(s - o.s) >= P.half + 0.1) out.push({ s, y: ly, out: 0 });
  }
  return f.lamp === 'pair' && out.length < 2 ? [] : out;
}

export function aroundOf(M: Model, o: Door, P: Plan): Around {
  const roof = roofOf(M, o, P.f);
  return { roof, flight: flightOf(M, o, P.f), lamps: lampsOf(M, o, P, roof) };
}


function lamp(m: MeshBuf, e: Edge, L: Lamp, f: Facts) {
  const { s, y, out } = L, body = surf(f.lampTint ?? DARK, S.metal), hung = L.hang !== undefined;
  const o0 = hung ? out - 0.09 : out + 0.06, o1 = o0 + 0.18, mid = (o0 + o1) / 2;
  m.paint(body);
  if (hung) m.beam(at(e, s, y + 0.3, out), at(e, s, L.hang!, out), 0.03);
  else m.ebox(e, s - 0.04, s + 0.04, y + 0.05, y + 0.3, out, o0 + 0.02);
  if (f.lampKind === 'globe') {
    const [x, , z] = at(e, s, 0, mid + (hung ? 0 : 0.06));
    m.cyl(x, y, z, 0.06, 0.06, 0.06, 8, false);
    m.paint(GLOW).cyl(x, y + 0.06, z, 0.07, 0.14, 0.1, 8, false); m.cyl(x, y + 0.16, z, 0.14, 0.07, 0.12, 8, true);
    return;
  }
  if (f.lampKind === 'tube') {
    const [x, , z] = at(e, s, 0, mid);
    m.cyl(x, y - 0.05, z, 0.09, 0.09, 0.06, 8, false); m.cyl(x, y + 0.36, z, 0.09, 0.09, 0.06, 8, true);
    m.paint(GLOW).cyl(x, y + 0.01, z, 0.08, 0.08, 0.35, 8, false);
    return;
  }
  if (f.lampKind === 'lantern') {
    const [x, , z] = at(e, s, 0, mid);
    m.ebox(e, s - 0.07, s + 0.07, y - 0.04, y, o0 + 0.02, o1 - 0.02, 0);
    m.cyl(x, y + 0.28, z, 0.17, 0.03, 0.14, 4, true);
    for (const [i, j] of [[-1, o0], [1, o0], [-1, o1], [1, o1]]) m.beam(at(e, s + i * 0.08, y, j), at(e, s + i * 0.1, y + 0.28, j), 0.025);
    m.paint(GLOW).ebox(e, s - 0.08, s + 0.08, y, y + 0.28, o0 + 0.01, o1 - 0.01, 3);
    return;
  }
  m.ebox(e, s - 0.1, s + 0.1, y + 0.3, y + 0.36, out, o1 + 0.03);
  m.paint(GLOW).ebox(e, s - 0.08, s + 0.08, y, y + 0.3, o0, o1, 0);
}

function rails(m: MeshBuf, e: Edge, o: Door, F: Flight) {
  const n = Math.ceil(o.rise / 0.17), r = o.rise / n, t = 0.32, g = o.ground, land = rampLanding(e, F.a, F.b, F.land);
  const up = (p: P3): P3 => [p[0], p[1] + 0.9, p[2]];
  m.paint(F.surf);
  for (const s of F.at) {
    const p0 = at(e, s, g + r, land + Math.max(0.3, n - 1.5) * t), p1 = at(e, s, g + o.rise, land);
    m.beam(p0, up(p0), 0.05); m.beam(p1, up(p1), 0.05); m.beam(up(p0), up(p1), 0.05);
    if (F.had && land > 0.3 && !o.ramp) m.beam(up(p1), at(e, s, g + o.rise + 0.9, 0.1), 0.05);
  }
}

function skin(m: MeshBuf, p: P3[], n: P3, top: Surf, under: Surf) {
  m.paint(top).faceTo(p, n[0], n[1], n[2]);
  m.paint(under).faceTo(p.map(([x, y, z]): P3 => [x - n[0] * 0.01, y - n[1] * 0.01, z - n[2] * 0.01]), -n[0], -n[1], -n[2]);
}

function roof(m: MeshBuf, e: Edge, R: Roof, lod: number) {
  const { s0, s1, y, d, rise, face, top } = R, c = (s0 + s1) / 2, hw = (s1 - s0) / 2;
  const P = (s: number, h: number, o: number) => at(e, s, h, o);
  const under = R.glass ? GLASS : surf(shade(face.c, 0.7));
  const n = lod ? 6 : 12;
  if (R.keep) m.paint(R.face).ebox(e, s0, s1, y, y + R.th, 0, d);
  if (R.shape === 'flat') {
    if (R.keep) return;
    if (!R.glass) { m.paint(face).ebox(e, s0, s1, y, y + R.th, 0, d); return; }
    m.paint(face);
    m.ebox(e, s0, s1, y, y + 0.1, d - 0.08, d, 0); m.ebox(e, s0, s0 + 0.08, y, y + 0.1, 0, d, 0); m.ebox(e, s1 - 0.08, s1, y, y + 0.1, 0, d, 0);
    skin(m, [P(s0, y + 0.06, 0), P(s1, y + 0.06, 0), P(s1, y + 0.06, d), P(s0, y + 0.06, d)], [0, 1, 0], GLASS, GLASS);
    return;
  }
  if (R.awning && R.shape === 'shed' && !R.glass) { closedAwning(m, e, s0, s1, y + R.th + Math.min(0.9, d * 0.42), y + R.th, y, d, top, under); return; }
  const t = R.keep ? y + R.th : R.cloth ? y + Math.min(R.th, 0.25) : y + Math.min(R.th, 0.14);
  if (!R.keep) {
    if (R.cloth && R.shape === 'dome') {   }
    else if (R.cloth) skin(m, [P(s0, y, d), P(s1, y, d), P(s1, t, d), P(s0, t, d)], [e.nx, 0, e.nz], face, under);
    else if (!R.glass) m.paint(face).ebox(e, s0, s1, y, t, 0, d);
    else if (R.shape !== 'shed') { m.paint(face).ebox(e, s0, s1, t - 0.08, t, d - 0.08, d, 0); m.ebox(e, s0, s0 + 0.08, t - 0.08, t, 0, d, 0); m.ebox(e, s1 - 0.08, s1, t - 0.08, t, 0, d, 0); }
  }
  const side = (k: number): P3 => [e.tx * k, 0, e.tz * k], front: P3 = [e.nx, 0, e.nz];
  switch (R.shape) {
    case 'gable':
      for (const k of [-1, 1]) skin(m, [P(c + k * (hw + 0.06), t, 0), P(c + k * (hw + 0.06), t, d + 0.06), P(c, t + rise, d + 0.06), P(c, t + rise, 0)], [0, 1, 0], top, under);
      skin(m, [P(s0, t, d), P(s1, t, d), P(c, t + rise, d)], front, face, under);
      break;
    case 'hip': {
      const k = Math.max(0.05, hw - d * 0.8);
      skin(m, [P(s0, t, d), P(s1, t, d), P(c + k, t + rise, 0), P(c - k, t + rise, 0)], [0, 1, 0], top, under);
      for (const i of [-1, 1]) skin(m, [P(c + i * hw, t, 0), P(c + i * hw, t, d), P(c + i * k, t + rise, 0)], [0, 1, 0], top, under);
      break;
    }
    case 'shed':
      skin(m, [P(s0, t + rise, 0), P(s1, t + rise, 0), P(s1, t, d), P(s0, t, d)], [0, 1, 0], top, under);
      if (R.glass) {
        m.paint(face);
        const k = Math.max(2, Math.round(hw * 2));
        for (let i = 0; i <= k; i++) { const s = s0 + (2 * hw * i) / k; m.beam(P(s, t + rise, 0), P(s, t, d), 0.07); }
        m.beam(P(s0, t, d), P(s1, t, d), 0.09);
      } else for (const i of [-1, 1]) skin(m, [P(c + i * hw, t, 0), P(c + i * hw, t, d), P(c + i * hw, t + rise, 0)], side(i), face, under);
      break;
    case 'curved': {
      const arc = Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = (Math.PI * i) / n; return [c + hw * Math.cos(a), t + rise * Math.sin(a)]; });
      for (let i = 0; i < n; i++) skin(m, [P(arc[i][0], arc[i][1], 0), P(arc[i + 1][0], arc[i + 1][1], 0), P(arc[i + 1][0], arc[i + 1][1], d), P(arc[i][0], arc[i][1], d)], [0, 1, 0], top, under);
      skin(m, arc.map(([s, h]) => P(s, h, d)), front, face, under);
      break;
    }
    case 'dome': {
      const Q = (i: number, j: number) => { const a = (Math.PI * i) / n, b = ((Math.PI / 2) * j) / 4; return P(c + hw * Math.cos(a) * Math.cos(b), t + rise * Math.sin(b), d * Math.sin(a) * Math.cos(b)); };
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < 4; j++) skin(m, j === 3 ? [Q(i, j), Q(i + 1, j), Q(i, 4)] : [Q(i, j), Q(i + 1, j), Q(i + 1, j + 1), Q(i, j + 1)], [0, 1, 0], top, under);
        const A = Q(i, 0), B = Q(i + 1, 0);
        skin(m, [[A[0], y, A[2]], [B[0], y, B[2]], B, A], [e.nx, 0, e.nz], face, under);
      }
      break;
    }
    default: { const never: never = R.shape; void never; }
  }
}

const HELD = ['ebox', 'beam', 'faceTo', 'wall'] as const;
const held = new WeakMap<MeshBuf, () => void>();

export function beginAround(m: MeshBuf, e: Edge, o: Door, P: Plan, A: Around, lod: number) {
  endAround(m);
  if (!lod) {
    for (const L of A.lamps) lamp(m, e, L, P.f);
    if (A.flight) rails(m, e, o, A.flight);
  }
  const R = A.roof, F = lod ? undefined : A.flight;
  if ((!R && !F?.had) || Object.getPrototypeOf(m) !== MeshBuf.prototype || HELD.some((k) => Object.prototype.hasOwnProperty.call(m, k))) return;
  const proto = { ebox: m.ebox, beam: m.beam, faceTo: m.faceTo, wall: m.wall };
  const free = (on: boolean) => { for (const k of HELD) { if (on) (m as unknown as Record<string, unknown>)[k] = mine[k]; else delete (m as Partial<MeshBuf>)[k]; } };
  let drawn = false;
  const redraw = () => { if (drawn) return; drawn = true; free(false); roof(m, e, R!, lod); free(true); };
  const along = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, out = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
  const mine = {
    ebox(f: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open?: number) {
      if (R && !R.awning && f === e && near(s0, R.s0) && near(s1, R.s1) && near(y0, R.y) && near(o1, R.d)) { redraw(); return; }
      if (R && drawn && !R.keep && (R.glass || R.cloth) && m.surf === S.lamp && near(y1, R.y)) return;
      proto.ebox.call(m, f, s0, s1, y0, y1, o0, o1, open);
    },
    beam(p: P3, q: P3, w: number) {
      if (w === 0.05 && m.col === DARK) {
        if (F?.had && p[1] < o.ground + o.rise + 1 && q[1] < o.ground + o.rise + 1 && near(along(p), along(q)) && (near(along(p), F.a + 0.1) || near(along(p), F.b - 0.1))) return;
        if (R && drawn && !R.keep && R.shape !== 'flat' && p[1] >= R.y) return;
      }
      proto.beam.call(m, p, q, w);
    },
    faceTo(p: P3[], dx: number, dy: number, dz: number) {
      if (R && R.awning && (m.col === R.was.c || m.col === (R.under?.c ?? shade(R.was.c, 0.7))) && p[0][1] > R.y - 0.05 && p[0][1] < R.y + R.th + 1 && along(p[0]) > R.s0 - 0.1 && along(p[0]) < R.s1 + 0.1 && out(p[0]) < R.d + 0.1) { redraw(); return; }
      proto.faceTo.call(m, p, dx, dy, dz);
    },
    wall(f: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, k?: number, y1b?: number, y0b?: number) {
      if (R?.awning && f === e && near(s0, R.s0) && near(s1, R.s1) && near(k ?? 0, R.d)) return;
      proto.wall.call(m, f, s0, s1, y0, y1, u0, v0, k, y1b, y0b);
    },
  };
  free(true);
  held.set(m, () => free(false));
}

export function endAround(m: MeshBuf) {
  const f = held.get(m);
  if (f) { held.delete(m); f(); }
}
