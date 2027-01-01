import * as THREE from 'three/webgpu';
import type { GlassPane, GlassRule } from './frontlod-glass-rules.ts';

export interface Plane { ox: number; oy: number; oz: number; rx: number; rz: number; nx: number; nz: number }
export interface Opening { plane: Plane; u0: number; v0: number; u1: number; v1: number; bars: number; rows: number; rule: GlassRule }
export interface Glazed { open: Opening; pos: number[] }

type B = [number, number, number];
type Poly = B[];
const WHOLE: Poly = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const EPS = 1e-6;
const FACING = 0.8;
const DEPTH = 0.25;

export function planeOf(c: ArrayLike<number>, yaw = 0): Plane {
  const nx = -Math.sin(yaw), nz = -Math.cos(yaw);
  return { ox: c[0], oy: c[1], oz: c[2], rx: nz, rz: -nx, nx, nz };
}

export function opening(p: GlassPane, rule: GlassRule, pivot: ArrayLike<number> = [0, 0, 0]): Opening {
  const k = Math.min(rule.inset ?? 0, p.size[0] * 0.45, p.size[1] * 0.45), w = p.size[0] / 2 - k, h = p.size[1] / 2 - k;
  return { plane: planeOf([p.center[0] - pivot[0], p.center[1] - pivot[1], p.center[2] - pivot[2]], p.yaw), u0: -w, v0: -h, u1: w, v1: h, bars: p.bars ?? rule.bars ?? 1, rows: p.rows ?? rule.rows ?? 1, rule };
}

function split(poly: Poly, f: (b: B) => number): [Poly, Poly] {
  const inn: Poly = [], out: Poly = [], d = poly.map(f);
  for (let i = 0; i < poly.length; i++) {
    const j = (i + 1) % poly.length, a = d[i], b = d[j];
    (a >= 0 ? inn : out).push(poly[i]);
    if ((a >= 0) !== (b >= 0)) {
      const t = a / (a - b), p = poly[i], q = poly[j], m: B = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      inn.push(m); out.push(m);
    }
  }
  return [inn, out];
}
const area = (p: Poly) => { let s = 0; for (let i = 1; i + 1 < p.length; i++) s += (p[i][1] - p[0][1]) * (p[i + 1][2] - p[0][2]) - (p[i + 1][1] - p[0][1]) * (p[i][2] - p[0][2]); return Math.abs(s) / 2; };

function cutRect(poly: Poly, at: (b: B) => [number, number], r: ArrayLike<number>): [Poly | null, Poly[]] {
  const sides = [(b: B) => at(b)[0] - r[0], (b: B) => r[2] - at(b)[0], (b: B) => at(b)[1] - r[1], (b: B) => r[3] - at(b)[1]];
  let inn = poly;
  for (const s of sides) { inn = split(inn, s)[0]; if (inn.length < 3) return [null, [poly]]; }
  const a = area(inn);
  if (a < EPS) return [null, [poly]];
  if (a > area(poly) - EPS) return [poly, []];
  const rest: Poly[] = [];
  let left = poly;
  for (const s of sides) {
    const [i, o] = split(left, s);
    if (o.length >= 3 && area(o) > EPS) rest.push(o);
    left = i;
  }
  return [inn, rest];
}

interface Frag { poly: Poly; open?: Opening; rule?: GlassRule; flip: boolean }

export function cutGlass(g: THREE.BufferGeometry, rules: { rule: GlassRule; opens?: Opening[]; keeps: Opening[] }[], twoSided: boolean, out: Glazed[]): THREE.BufferGeometry | null | undefined {
  const P = g.attributes.position.array as Float32Array, U = g.attributes.uv?.array as Float32Array | undefined, I = g.index!.array;
  const kept: number[] = [], grown: { t: number; b: B }[] = [];
  const base = P.length / 3;
  const groups = new Map<Opening, Glazed>(), loose = new Map<GlassRule, { pos: number[]; n: number[] }[]>();
  let hit = false;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const ia = I[t], ib = I[t + 1], ic = I[t + 2];
    const mix = (A: Float32Array, k: number, c: number, b: B) => A[ia * k + c] * b[0] + A[ib * k + c] * b[1] + A[ic * k + c] * b[2];
    const ax = P[ia * 3], ay = P[ia * 3 + 1], az = P[ia * 3 + 2];
    const ex = P[ib * 3] - ax, ey = P[ib * 3 + 1] - ay, ez = P[ib * 3 + 2] - az, fx = P[ic * 3] - ax, fy = P[ic * 3 + 1] - ay, fz = P[ic * 3 + 2] - az;
    let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-10) { kept.push(ia, ib, ic); continue; }
    nx /= l; ny /= l; nz /= l;
    const pos = (b: B) => [mix(P, 3, 0, b), mix(P, 3, 1, b), mix(P, 3, 2, b)];
    const uv = (b: B): [number, number] => [mix(U!, 2, 0, b), mix(U!, 2, 1, b)];
    const meets = (o: Opening) => {
      const q = o.plane, c = nx * q.nx + nz * q.nz;
      if (Math.abs(c) < FACING || (c < 0 && !twoSided && !o.rule.drop)) return 0;
      const d = (ax + (ex + fx) / 3 - q.ox) * q.nx + (az + (ez + fz) / 3 - q.oz) * q.nz;
      return Math.abs(d) <= (o.rule.depth ?? DEPTH) ? Math.sign(c) : 0;
    };
    const inPane = (o: Opening) => (b: B): [number, number] => { const q = o.plane; return [(mix(P, 3, 0, b) - q.ox) * q.rx + (mix(P, 3, 2, b) - q.oz) * q.rz, mix(P, 3, 1, b) - q.oy]; };
    const box = (o: Opening) => [o.u0, o.v0, o.u1, o.v1];

    let free: Poly[] = [WHOLE];
    const taken: (Frag)[] = [];
    for (const { rule, opens, keeps } of rules) {
      if (!free.length) break;
      let got: (Frag)[] = [], left: Poly[] = free;
      const take = (at: (b: B) => [number, number], r: ArrayLike<number>, flip: boolean, open?: Opening) => {
        const next: Poly[] = [];
        for (const p of left) { const [i, o] = cutRect(p, at, r); if (i) got.push({ poly: i, open, flip }); next.push(...o); }
        left = next;
      };
      if (opens) { for (const o of opens) { const s = meets(o); if (s) take(inPane(o), box(o), s < 0, o); } }
      else if (rule.drop || Math.abs(ny) < 0.6) {
        if (rule.uv) { if (U) for (const r of rule.uv) take(uv, r, false); }
        else { got = free.map((poly) => ({ poly, flip: false })); left = []; }
      }
      if (opens && rule.uv && got.length) {
        const both: typeof got = [];
        for (const f of got) {
          let rest = [f.poly];
          if (U) for (const r of rule.uv) rest = rest.flatMap((p) => { const [i, o] = cutRect(p, uv, r); if (i) both.push({ ...f, poly: i }); return o; });
          left.push(...rest);
        }
        got = both;
      }
      const spare = (at: (b: B) => [number, number], r: ArrayLike<number>) => {
        got = got.flatMap((f) => { const [i, o] = cutRect(f.poly, at, r); if (i) left.push(i); return o.map((poly) => ({ ...f, poly })); });
      };
      if (got.length) {
        for (const k of keeps) if (Math.abs(nx * k.plane.nx + nz * k.plane.nz) >= FACING) spare(inPane(k), box(k));
        if (U) for (const r of rule.keepUv ?? []) spare(uv, r);
      }
      for (const f of got) taken.push({ ...f, rule });
      free = left;
    }
    if (!taken.length) { kept.push(ia, ib, ic); continue; }
    hit = true;
    for (const p of free) for (let i = 1; i + 1 < p.length; i++) for (const b of [p[0], p[i], p[i + 1]]) { kept.push(base + grown.length); grown.push({ t, b }); }
    for (const { poly, open, rule, flip } of taken) {
      if (rule!.drop) continue;
      const tri: number[] = [];
      for (let i = 1; i + 1 < poly.length; i++) tri.push(...pos(poly[0]), ...pos(poly[flip ? i + 1 : i]), ...pos(poly[flip ? i : i + 1]));
      if (open) {
        let s = groups.get(open);
        if (!s) { groups.set(open, (s = { open, pos: [] })); out.push(s); }
        for (const v of tri) s.pos.push(v);
      } else {
        let s = loose.get(rule!);
        if (!s) loose.set(rule!, (s = []));
        s.push({ pos: tri, n: [nx, 0, nz] });
        if (twoSided) {
          const back: number[] = [];
          for (let i = 0; i < tri.length; i += 9) back.push(...tri.slice(i, i + 3), ...tri.slice(i + 6, i + 9), ...tri.slice(i + 3, i + 6));
          s.push({ pos: back, n: [-nx, 0, -nz] });
        }
      }
    }
  }
  if (!hit) return;
  for (const [rule, list] of loose) out.push(...gather(list, rule));
  if (!kept.length) return null;
  const res = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const k = a.itemSize, src = a.array as Float32Array, dst = new Float32Array((base + grown.length) * k);
    dst.set(src.subarray(0, base * k));
    grown.forEach(({ t, b }, i) => { for (let c = 0; c < k; c++) dst[(base + i) * k + c] = src[I[t] * k + c] * b[0] + src[I[t + 1] * k + c] * b[1] + src[I[t + 2] * k + c] * b[2]; });
    res.setAttribute(name, new THREE.BufferAttribute(dst, k));
  }
  res.setIndex(kept);
  res.computeBoundingBox();
  return res;
}

const FOLD = 0.6, JOIN = 0.06;

function gather(list: { pos: number[]; n: number[] }[], rule: GlassRule): Glazed[] {
  const size = (p: number[]) => { let s = 0; for (let i = 0; i < p.length; i += 9) s += Math.hypot((p[i + 4] - p[i + 1]) * (p[i + 8] - p[i + 2]) - (p[i + 5] - p[i + 2]) * (p[i + 7] - p[i + 1]), (p[i + 5] - p[i + 2]) * (p[i + 6] - p[i]) - (p[i + 3] - p[i]) * (p[i + 8] - p[i + 2]), (p[i + 3] - p[i]) * (p[i + 7] - p[i + 1]) - (p[i + 4] - p[i + 1]) * (p[i + 6] - p[i])); return s; };
  const items = list.map((q) => { const l = Math.hypot(q.n[0], q.n[2]) || 1; return { pos: q.pos, nx: q.n[0] / l, nz: q.n[2] / l, w: size(q.pos) }; }).sort((a, b) => b.w - a.w);
  const walls: { nx: number; nz: number; sx: number; sz: number; items: typeof items }[] = [];
  for (const q of items) {
    let w = walls.find((k) => k.nx * q.nx + k.nz * q.nz > FOLD);
    if (!w) walls.push((w = { nx: q.nx, nz: q.nz, sx: 0, sz: 0, items: [] }));
    w.sx += q.nx * q.w; w.sz += q.nz * q.w; w.items.push(q);
  }
  const out: Glazed[] = [];
  for (const w of walls) {
    const plane = planeOf([0, 0, 0], Math.atan2(-w.sx, -w.sz));
    type Box = { u0: number; v0: number; u1: number; v1: number; d0: number; d1: number; pos: number[] };
    const boxes: Box[] = w.items.map(({ pos }) => {
      const b: Box = { u0: Infinity, v0: Infinity, u1: -Infinity, v1: -Infinity, d0: Infinity, d1: -Infinity, pos };
      for (let k = 0; k < pos.length; k += 3) {
        const u = pos[k] * plane.rx + pos[k + 2] * plane.rz, d = pos[k] * plane.nx + pos[k + 2] * plane.nz, v = pos[k + 1];
        b.u0 = Math.min(b.u0, u); b.u1 = Math.max(b.u1, u); b.v0 = Math.min(b.v0, v); b.v1 = Math.max(b.v1, v); b.d0 = Math.min(b.d0, d); b.d1 = Math.max(b.d1, d);
      }
      return b;
    }).sort((a, b) => a.u0 - b.u0);
    const sets: Box[] = [];
    for (let b of boxes) {
      b = { ...b, pos: b.pos.slice() };
      for (let i = sets.length - 1; i >= 0; i--) {
        const s = sets[i];
        if (b.u0 > s.u1 + JOIN || b.v0 > s.v1 + JOIN || s.v0 > b.v1 + JOIN || b.d0 > s.d1 + DEPTH || s.d0 > b.d1 + DEPTH) continue;
        s.u0 = Math.min(s.u0, b.u0); s.u1 = Math.max(s.u1, b.u1); s.v0 = Math.min(s.v0, b.v0); s.v1 = Math.max(s.v1, b.v1); s.d0 = Math.min(s.d0, b.d0); s.d1 = Math.max(s.d1, b.d1);
        for (const v of b.pos) s.pos.push(v);
        sets.splice(i, 1); b = s; i = sets.length;
      }
      sets.push(b);
    }
    for (const s of sets) {
      const mid = (s.d0 + s.d1) / 2;
      for (let k = 0; k < s.pos.length; k += 3) { const d = mid - (s.pos[k] * plane.nx + s.pos[k + 2] * plane.nz); s.pos[k] += plane.nx * d; s.pos[k + 2] += plane.nz * d; }
      out.push({ open: { plane, u0: s.u0, v0: s.v0, u1: s.u1, v1: s.v1, bars: rule.bars ?? 1, rows: rule.rows ?? 1, rule }, pos: s.pos });
    }
  }
  return out;
}

export function stacked(s: Glazed): Glazed[] {
  const o = s.open, rows = Math.max(1, Math.round(o.rows));
  if (rows === 1) return [s];
  const h = (o.v1 - o.v0) / rows, out: Glazed[] = [];
  for (let r = 0; r < rows; r++) {
    const v0 = o.v0 + r * h, v1 = v0 + h, pos: number[] = [];
    for (let t = 0; t < s.pos.length; t += 9) {
      const y = (b: B) => (s.pos[t + 1] * b[0] + s.pos[t + 4] * b[1] + s.pos[t + 7] * b[2]) - o.plane.oy;
      const [p] = cutRect(WHOLE, (b) => [0, y(b)], [-1, v0, 1, v1]);
      if (p) for (let i = 1; i + 1 < p.length; i++) for (const b of [p[0], p[i], p[i + 1]]) for (let c = 0; c < 3; c++) pos.push(s.pos[t + c] * b[0] + s.pos[t + 3 + c] * b[1] + s.pos[t + 6 + c] * b[2]);
    }
    if (pos.length) out.push({ open: { ...o, v0, v1, rows: 1 }, pos });
  }
  return out;
}
