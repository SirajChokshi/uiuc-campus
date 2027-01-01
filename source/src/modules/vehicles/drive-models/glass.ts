
import type * as THREE from 'three';
import { RIG, vehicleGeometry } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import { fitPanes, GONE } from '../panes.ts';
import { doorOf, Guide, setGuide } from './guide.ts';

const S = 19, C = 0.015;
const CARS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);

const dataOf = (g: THREE.BufferGeometry) => (g.attributes.position as THREE.InterleavedBufferAttribute | undefined)?.data;
const bufOf = (g: THREE.BufferGeometry) => dataOf(g)!.array as Float32Array;

export function fitGlass(m: Model, role: string) {
  const s = m.spec;
  if (!CARS.has(role) || s.two || m.trailer || m.doorTime || m.doorNotes?.open || s.l > 7 || s.mass > 3200) return;
  const seat = m.seat[2];
  fitLevel(m.lods[0], seat);
  if (m.lods[1] !== m.lods[0]) fitLevel(m.lods[1], seat);
  if (m.stream) { const load = m.stream.load; m.stream.load = async () => { const p = await load(); return p && fitLevel(p, seat); }; }
}

function fitLevel(parts: Part[], seat: number) {
  for (const p of parts) {
    const d = p.glass ? dataOf(p.geo) : undefined;
    if (!d || d.stride !== S || !p.geo.index) continue;
    setGuide(d, new Guide(seat));
    const b = d.array as Float32Array;
    if (!reaches(b, seat)) continue;
    fitPanes(p.geo);
    const I = p.geo.index.array as Uint16Array | Uint32Array;
    const sheets = [sheetOf(b, I, GONE.left, seat), sheetOf(b, I, GONE.right, seat)];
    const cuts = sheets.map((q, i) => (q ? pillar(parts, q, i ? 1 : -1, seat) : NaN));
    for (const i of [0, 1]) if (sheets[i] && Number.isNaN(cuts[i]) && fits(sheets[i]!, cuts[1 - i])) cuts[i] = cuts[1 - i];
    if (!cuts.some(Number.isFinite)) continue;
    const out = slice(b, I, sheets.map((q, i) => (q && Number.isFinite(cuts[i]) ? { bit: q.bit, z: cuts[i] } : null)));
    p.geo = out.geo;
    setGuide(dataOf(out.geo)!, new Guide(seat, out.halves));
  }
  return parts;
}

function reaches(b: Float32Array, seat: number) {
  let fore = false, aft = false;
  for (let o = 0; o < b.length; o += S) {
    if (Math.abs(b[o]) < 0.4 || b[o + 1] < 0.85 || Math.abs(b[o + 3]) < 0.5 || doorOf(b, o)) continue;
    if (b[o + 2] < seat - 0.2) fore = true; else if (b[o + 2] > seat + 0.8) aft = true;
    if (fore && aft) return true;
  }
  return false;
}

interface Sheet { bit: number; z0: number; z1: number; y0: number; y1: number; x: number }
const fits = (q: Sheet, z: number) => z - q.z0 > 0.5 && q.z1 - z > 0.3;

function sheetOf(b: Float32Array, I: ArrayLike<number>, bit: number, seat: number): Sheet | null {
  const q = { bit, z0: 9, z1: -9, y0: 9, y1: -9, x: 9 };
  for (let t = 0; t < I.length; t++) {
    const o = I[t] * S;
    if (b[o + 9] !== bit) continue;
    if (doorOf(b, o)) return null;
    q.z0 = Math.min(q.z0, b[o + 2]); q.z1 = Math.max(q.z1, b[o + 2]);
    q.y0 = Math.min(q.y0, b[o + 1]); q.y1 = Math.max(q.y1, b[o + 1]);
    q.x = Math.min(q.x, Math.abs(b[o]));
  }
  return q.z1 - q.z0 > 1.4 && q.z0 < seat - 0.2 && q.z1 > seat + 0.8 ? q : null;
}

function raster(d: Float32Array, nz: number, ny: number, z0: number, y0: number, b: Float32Array, A: number, B: number, D: number, side: number) {
  const az = (b[A + 2] - z0) / C, bz = (b[B + 2] - z0) / C, cz = (b[D + 2] - z0) / C;
  const lo = Math.min(az, bz, cz), hi = Math.max(az, bz, cz);
  if (hi < 0 || lo > nz) return;
  const ay = (b[A + 1] - y0) / C, by = (b[B + 1] - y0) / C, cy = (b[D + 1] - y0) / C;
  const ylo = Math.min(ay, by, cy), yhi = Math.max(ay, by, cy);
  if (yhi < 0 || ylo > ny) return;
  const i0 = Math.max(0, Math.floor(lo)), i1 = Math.min(nz - 1, Math.floor(hi)), j0 = Math.max(0, Math.floor(ylo)), j1 = Math.min(ny - 1, Math.floor(yhi));
  const ax = b[A] * side, bx = b[B] * side, cx = b[D] * side;
  if (i0 === i1 && j0 === j1) { const k = j0 * nz + i0; d[k] = Math.max(d[k], ax, bx, cx); return; }
  const det = (bz - az) * (cy - ay) - (cz - az) * (by - ay);
  if (Math.abs(det) < 1e-9) return;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const pz = i + 0.5 - az, py = j + 0.5 - ay, u = (pz * (cy - ay) - (cz - az) * py) / det, w = ((bz - az) * py - pz * (by - ay)) / det;
    if (u < -0.05 || w < -0.05 || u + w > 1.05) continue;
    const x = ax + (bx - ax) * u + (cx - ax) * w, k = j * nz + i;
    if (x > d[k]) d[k] = x;
  }
}

function pillar(parts: Part[], q: Sheet, side: number, seat: number) {
  const z0 = seat - 0.2, nz = Math.ceil(1.2 / C), ny = Math.ceil((q.y1 - q.y0) / C) + 1;
  const glass = new Float32Array(nz * ny), body = new Float32Array(nz * ny);
  for (const p of parts) {
    if (p.skin?.alphaTest || dataOf(p.geo)?.stride !== S || !p.geo.index) continue;
    const b = bufOf(p.geo), I = p.geo.index.array;
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t] * S;
      if (b[A] * side < q.x - 0.05) continue;
      if (p.glass ? b[A + 9] !== q.bit : b[A + 18] !== RIG.fixed && b[A + 18] !== RIG.door) continue;
      raster(p.glass ? glass : body, nz, ny, z0, q.y0, b, A, I[t + 1] * S, I[t + 2] * S, side);
    }
  }
  const hid = new Float32Array(nz);
  for (let i = 0; i < nz; i++) {
    let j0 = -1, j1 = -1;
    for (let j = 0; j < ny; j++) if (glass[j * nz + i] > 0) { if (j0 < 0) j0 = j; j1 = j; }
    if (j1 - j0 < 6) { hid[i] = -1; continue; }
    let n = 0, h = 0;
    for (let j = Math.ceil(j0 + (j1 - j0) * 0.3); j <= j0 + (j1 - j0) * 0.7; j++) {
      const k = j * nz + i;
      if (!glass[k]) continue;
      n++;
      if (body[k] > glass[k]) h++;
    }
    hid[i] = n ? h / n : -1;
  }
  const want = seat + 0.35;
  let best = NaN;
  for (let i = 1; i < nz; i++) {
    if (hid[i] < 0.6 || hid[i - 1] < 0 || hid[i - 1] >= 0.6) continue;
    let e = i;
    while (e < nz && hid[e] >= 0.6) e++;
    if (e === nz || hid[e] < 0) break;
    const z = z0 + ((i + e) / 2) * C;
    if ((e - i) * C < 0.3 && z > seat + 0.05 && z < seat + 0.75 && fits(q, z) && !(Math.abs(best - want) < Math.abs(z - want))) best = z;
    i = e;
  }
  return best;
}

function slice(b: Float32Array, I: ArrayLike<number>, cuts: ({ bit: number; z: number } | null)[]) {
  const buf = Array.from(b), idx: number[] = [], halves = new Array<number>(b.length / S).fill(0);
  const moved = new Map<number, number>(), edges = new Map<number, [number, number]>();
  const add = (v: number[], half: number) => { buf.push(...v); halves.push(half); return halves.length - 1; };
  const behind = (v: number) => {
    let w = moved.get(v);
    if (w === undefined) moved.set(v, (w = add(Array.from(b.subarray(v * S, v * S + S)), 2)));
    return w;
  };
  const on = (v: number, w: number, z: number) => {
    const lo = Math.min(v, w), hi = Math.max(v, w), key = lo * 4194304 + hi;
    let e = edges.get(key);
    if (e) return e;
    const A = lo * S, B = hi * S, f = (z - b[A + 2]) / (b[B + 2] - b[A + 2]), p: number[] = [];
    for (let k = 0; k < S; k++) p.push(k < 6 ? b[A + k] + (b[B + k] - b[A + k]) * f : b[A + k]);
    p[2] = z;
    const l = Math.hypot(p[3], p[4], p[5]) || 1;
    p[3] /= l; p[4] /= l; p[5] /= l;
    edges.set(key, (e = [add(p, 1), add(p, 2)]));
    return e;
  };
  const live = cuts.filter((c) => c !== null);
  for (let i = 0; i < halves.length; i++) if (live.some((c) => c.bit === b[i * S + 9])) halves[i] = 1;
  for (let t = 0; t < I.length; t += 3) {
    const T = [I[t], I[t + 1], I[t + 2]];
    const c = live.find((c) => T.some((v) => b[v * S + 9] === c.bit));
    if (!c) { idx.push(T[0], T[1], T[2]); continue; }
    if (T.some((v) => b[v * S + 9] !== c.bit)) {
      for (const v of T) idx.push(b[v * S + 9] === c.bit && b[v * S + 2] >= c.z ? behind(v) : v);
      continue;
    }
    const fore: number[] = [], back: number[] = [];
    for (let k = 0; k < 3; k++) {
      const v = T[k], w = T[(k + 1) % 3], dv = b[v * S + 2] - c.z, dw = b[w * S + 2] - c.z;
      if (dv <= 0) fore.push(v);
      if (dv >= 0) back.push(behind(v));
      if ((dv < 0 && dw > 0) || (dv > 0 && dw < 0)) { const e = on(v, w, c.z); fore.push(e[0]); back.push(e[1]); }
    }
    for (const P of [fore, back]) for (let k = 2; k < P.length; k++) idx.push(P[0], P[k - 1], P[k]);
  }
  return { geo: vehicleGeometry(Float32Array.from(buf), halves.length > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx)), halves: Uint8Array.from(halves) };
}
