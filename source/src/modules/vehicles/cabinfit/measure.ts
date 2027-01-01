import type { CabinSpace, DepthGrid, SteeringWheel } from '../../characters/api.ts';
import type { P3 } from '../mesh.ts';
import type { Part } from '../model.ts';
import { Bundle, soup } from './rays.ts';

export interface SeatSpot { at: P3; yaw: number; driver: boolean;   name?: 'driver' | number;
    row?: number; exit?: P3 }
export interface Hints { eye?: P3; wheel?: SteeringWheel;   half: number;   rear?: boolean; heavy?: boolean }

const STEP = 0.05, SX = 0.4, Z0 = -1.2, Z1 = 0.6, Y0 = -0.6, Y1 = 1.1, FAR = 99;
const like = (b: Bundle, fill: number): DepthGrid => ({ u0: b.u0, v0: b.v0, step: b.step, nu: b.nu, nv: b.nv, d: new Float32Array(b.nu * b.nv).fill(fill) });
const median = (a: number[], dflt: number) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : dflt);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

function inward(B: Bundle, c: number, h: number, dir: number, gap: number, most: number) {
  const out = B.d[h];
  for (let k = h - dir; k >= B.start[c] && k < B.start[c + 1]; k -= dir) {
    if (Math.abs(B.d[h] - B.d[k]) > gap || Math.abs(out - B.d[k]) > most) break;
    h = k;
  }
  return h;
}
function outer(B: Bundle, c: number, dir: number, from: number, most = Infinity) {
  const a = B.start[c], b = B.start[c + 1];
  if (dir > 0) { for (let h = b - 1; h >= a && B.d[h] > from; h--) if (B.d[h] <= most) return h; }
  else for (let h = a; h < b && B.d[h] < from; h++) if (-B.d[h] <= most) return h;
  return -1;
}
function first(B: Bundle, c: number, dir: number, from: number) {
  const a = B.start[c], b = B.start[c + 1];
  if (dir > 0) { for (let h = a; h < b; h++) if (B.d[h] > from) return h; }
  else for (let h = b - 1; h >= a; h--) if (B.d[h] < from) return h;
  return -1;
}

function close(g: DepthGrid, dir: number, reach: number) {
  const { nu, nv, d } = g, src = d.slice();
  const look = (i: number, j: number, di: number, dj: number) => {
    for (let k = 1; k <= reach; k++) { const a = i + di * k, b = j + dj * k; if (a < 0 || b < 0 || a >= nu || b >= nv) break; const x = src[b * nu + a]; if (Number.isFinite(x)) return x; }
    return Infinity;
  };
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    if (Number.isFinite(src[j * nu + i])) continue;
    const l = look(i, j, -1, 0), r = look(i, j, 1, 0);
    if (l !== Infinity && r !== Infinity) { d[j * nu + i] = dir * Math.min(dir * l, dir * r); continue; }
    const n = look(i, j, 0, -1), s = look(i, j, 0, 1);
    if (n !== Infinity && s !== Infinity) d[j * nu + i] = dir * Math.min(dir * n, dir * s);
  }
}

function tighten(g: DepthGrid, dir: number) {
  const { nu, nv, d } = g, src = d.slice();
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const m = src[j * nu + i] * dir;
    if (m === Infinity) continue;
    let best = m;
    for (let b = Math.max(0, j - 1); b <= Math.min(nv - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(nu - 1, i + 1); a++) {
      const x = src[b * nu + a] * dir;
      if (x < best && x > m - 0.1) best = x;
    }
    d[j * nu + i] = best * dir;
  }
}

function lowestNear(g: DepthGrid) {
  const { nu, nv, d } = g, mid = new Float32Array(d.length), out = new Float32Array(d.length), n = 3;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    let m = Infinity;
    for (let a = Math.max(0, i - n); a <= Math.min(nu - 1, i + n); a++) if (d[j * nu + a] < m) m = d[j * nu + a];
    mid[j * nu + i] = m;
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    let m = Infinity;
    for (let b = Math.max(0, j - n); b <= Math.min(nv - 1, j + n); b++) if (mid[b * nu + i] < m) m = mid[b * nu + i];
    out[j * nu + i] = m;
  }
  return out;
}

const GIVE = 0.08, GIVE_ENDS = 0.1;
const LINING = 0.08, LINED_GAP = 0.006;

function topOf(Y: Bundle, f: number, o: number) {
  let t = f;
  while (t + 1 < o && Y.d[t + 1] - Y.d[t] < 0.25 && Y.d[o] - Y.d[t + 1] > 0.08) t++;
  return Y.d[t];
}
function headrest(Y: Bundle, c: number, f: number, o: number) {
  const t = topOf(Y, f, o);
  if (Y.glass[f] || t - Y.d[f] > 0.3) return false;
  let n = f; while (Y.d[n] < t) n++;
  if (Y.d[n + 1] - t < 0.1) return false;
  const j = Math.floor(c / Y.nu);
  for (const d of [-1, 1]) {
    let gone = false;
    for (let q = 1; q <= 6; q++) {
      const jj = j + d * q; if (jj < 0 || jj >= Y.nv) break;
      const cc = jj * Y.nu + (c % Y.nu), g = first(Y, cc, 1, Y.d[f] - 0.08);
      if (g < 0 || Y.d[g] > t + 0.05) { gone = true; break; }
    }
    if (!gone) return false;
  }
  return true;
}
function shelves(Y: Bundle, level: number) {
  const c = Y.cell(0, 0.05), o = outer(Y, c, 1, 0.5);
  if (o < 0 || Y.d[o] - level < 0.22) return false;
  const f = first(Y, c, 1, level - 0.1);
  for (const z of [-0.1, 0.05, 0.2]) {
    const cc = Y.cell(0, z), g = first(Y, cc, 1, level - 0.1);
    if (g < 0 || f < 0 || g + 1 >= Y.start[cc + 1] || Y.d[g + 1] - Y.d[g] < 0.22) return false;
  }
  return true;
}

export function measure(parts: Part[], s: SeatSpot, index: number, h: Hints): CabinSpace {
  const along = soup(parts, s, [-SX - 0.01, -9, -FAR], [SX + 0.01, 9, FAR]), across = soup(parts, s, [-9, -9, Z0 - 0.01], [9, 9, Z1 + 0.01]);
  const Y = new Bundle(along, 0, 2, 1, -SX, SX, Z0, Z1, STEP), Z = new Bundle(along, 0, 1, 2, -SX, SX, Y0, Y1, STEP), X = new Bundle(across, 2, 1, 0, Z0, Z1, Y0, Y1, STEP);
  const top = like(Y, Infinity), bottom = like(Y, -Infinity), L = like(X, -Infinity), R = like(X, Infinity), F = like(Z, -Infinity), B = like(Z, Infinity);
  const cosT = Math.cos(s.yaw), straight = Math.abs(cosT) > 0.5, off = straight ? s.at[0] * Math.sign(cosT) : 0;
  const side = straight && Math.abs(off) > 0.15 ? Math.sign(off) : 0;

  const lows: number[] = [];
  let seen = 0, covered = 0;
  for (let i = 0; i < Y.nu; i++) for (let j = 0; j < Y.nv; j++) {
    const x = Y.u0 + i * STEP, z = Y.v0 + j * STEP, o = outer(Y, j * Y.nu + i, 1, 0.5);
    if (Math.abs(x) > 0.13) continue;
    if (z > -0.03 && z < 0.23) { seen++; if (o >= 0) covered++; }
    if (o >= 0 && z > -0.23 && z < -0.03) { const f = first(Y, j * Y.nu + i, 1, 0.55); lows.push(Y.d[f >= 0 ? f : o]); }
  }
  const open = covered < seen * 0.5;
  if (!open) for (const z of [-0.4, 0, 0.2, 0.3]) for (const x of [-0.1, 0, 0.1]) {
    const c = Y.cell(x, z), o = outer(Y, c, 1, 0.5);
    if (o >= 0) lows.push(Y.d[first(Y, c, 1, 0.55)]);
  }
  const sorted = lows.slice().sort((a, b) => a - b), high = sorted[Math.floor(sorted.length * 0.8)] ?? 0.9;
  const level = median(lows.filter((v) => v > high - 0.25), 0.9);
  const spare = { top: like(Y, Infinity), bottom: like(Y, -Infinity), left: like(X, -Infinity), right: like(X, Infinity), front: like(Z, -Infinity), back: like(Z, Infinity) };
  const lining = open ? null : new Float32Array(top.d.length).fill(Infinity);
  const shelf = !open && shelves(Y, level);
  for (let c = 0; c < top.d.length; c++) {
    const z = Y.v0 + Math.floor(c / Y.nu) * STEP, o = outer(Y, c, 1, 0.3), a = Y.start[c], w = h.wheel;
    if (a < Y.start[c + 1] && Y.d[a] < -0.05) { bottom.d[c] = Y.d[a] + 0.015; spare.bottom.d[c] = Y.d[a] + 0.015; }
    if (o < 0) continue;
    if (open && (z > -0.25 || Y.d[o] < 0.4)) continue;
    if (open && w && Math.hypot(Y.u0 + (c % Y.nu) * STEP - w.at[0], Y.d[o] - w.at[1], z - w.at[2]) < w.r + 0.08) continue;
    let f = first(Y, c, 1, level - 0.15);
    if (!open && z > -0.6 && Y.d[o] > 0.6) {
      if (shelf) f = first(Y, c, 1, Y.d[o] - 0.16);
      while (f >= 0 && f < o && Y.d[f] < Y.d[o] - 0.16 && headrest(Y, c, f, o)) f = first(Y, c, 1, topOf(Y, f, o) + 1e-4);
    }
    const k = f >= 0 && !open && z > -0.6 ? f : inward(Y, c, o, 1, 0.08, 0.1);
    top.d[c] = Math.min(Y.d[k] - 0.01, Y.d[o] - 0.015);
    spare.top.d[c] = open ? top.d[c] : Math.max(top.d[c], Math.min(Y.d[o], Y.d[k] + 0.04) - 0.01);
    if (lining && z > -0.45) lining[c] = Y.d[first(Y, c, 1, Math.max(0.3, Y.d[o] - LINING))] - LINED_GAP;
  }
  if (!open) { close(top, 1, 5); close(spare.top, 1, 5); }
  const pan = median([...bottom.d].filter(Number.isFinite), -0.6), shell = lowestNear(bottom);
  const raw = spare.bottom.d.slice();
  for (let c = 0; c < bottom.d.length; c++) {
    if (bottom.d[c] > shell[c] + 0.22) bottom.d[c] = shell[c];
    if (raw[c] === -Infinity) continue;
    const i = c % Y.nu, j = Math.floor(c / Y.nu);
    let low = raw[c];
    for (let d = 1; d <= 3; d++) for (const q of [i - d >= 0 ? c - d : c, i + d < Y.nu ? c + d : c, j - d >= 0 ? c - d * Y.nu : c, j + d < Y.nv ? c + d * Y.nu : c]) if (raw[q] > -Infinity) low = Math.min(low, raw[q]);
    if (raw[c] - low > 0.2) spare.bottom.d[c] = low;
  }
  close(bottom, -1, 4); close(spare.bottom, -1, 4);
  for (let c = 0; c < bottom.d.length; c++) if (spare.bottom.d[c] === Infinity) spare.bottom.d[c] = pan;
  for (let c = 0; c < bottom.d.length; c++) {
    bottom.d[c] = Math.max(Number.isFinite(bottom.d[c]) ? Math.min(bottom.d[c], Math.max(pan, -0.12)) : pan, -s.at[1] + 0.04);
    spare.bottom.d[c] = Math.max(Number.isFinite(spare.bottom.d[c]) ? Math.min(spare.bottom.d[c], Math.max(pan, -0.06)) : pan, -s.at[1] + 0.03);
  }

  let belt = Infinity;
  const skins = [new Float32Array(L.d.length).fill(NaN), new Float32Array(L.d.length).fill(NaN)];
  for (let c = 0; c < L.d.length; c++) {
    const z = X.u0 + (c % X.nu) * STEP, y = X.v0 + Math.floor(c / X.nu) * STEP;
    for (let dir = -1; dir <= 1; dir += 2) {
      const edge = straight ? h.half - off * dir : FAR, g = dir < 0 ? L : R, o = outer(X, c, dir, dir * 0.12, edge + 0.06);
      if (o < 0) { if (outer(X, c, dir, dir * 0.12) >= 0) g.d[c] = dir * (edge - 0.04); continue; }
      if (X.glass[o] && dir === (side || 1) && Math.abs(z) < 0.3 && y > 0.12 && y < belt && X.d[o] * dir > 0.2) belt = y;
      skins[dir < 0 ? 0 : 1][c] = X.d[o] * dir;
      (dir < 0 ? spare.left : spare.right).d[c] = dir * (X.d[o] * dir - 0.012);
      const k = inward(X, c, o, dir, 0.16, 0.16);
      g.d[c] = dir * Math.min(X.d[k] * dir - 0.01, X.d[o] * dir - 0.02);
    }
  }
  if (!(belt < 0.85)) belt = 0.42;

  for (const [g, dir] of [[L, -1], [R, 1]] as const) {
    const at = skins[dir < 0 ? 0 : 1], skin = at.filter((v) => v < Infinity).sort();
    const far = skin[Math.floor(skin.length * 0.8)] ?? 0;
    for (let c = 0; c < g.d.length; c++) {
      const v = at[c], w = h.wheel;
      const rim = w && v < w.at[0] * dir + w.r + 0.05 && Math.abs(X.u0 + (c % X.nu) * STEP - w.at[2]) < w.r + 0.12 && Math.abs(X.v0 + Math.floor(c / X.nu) * STEP - w.at[1]) < w.r + 0.12;
      if (v < 0.25 || (v < far - 0.4 && straight) || rim) g.d[c] = dir * Infinity;
    }
    close(g, dir, 4);
    const have: number[] = [];
    for (let dz = -0.3; dz <= 0.3; dz += 0.1) { const v = g.d[X.cell(dz, 0.1)]; if (Number.isFinite(v)) have.push(v); }
    const near = median(have, straight ? dir * (h.half + 0.06) - off : dir * 1.5);
    const fill = dir * Math.max(have.length > 3 ? 0.3 : 0.4, Math.abs(near));
    for (let c = 0; c < g.d.length; c++) if (!Number.isFinite(g.d[c])) g.d[c] = fill;
  }

  for (let c = 0; c < F.d.length; c++) {
    const y = Z.v0 + Math.floor(c / Z.nu) * STEP;
    for (const [g, dir] of [[F, -1], [B, 1]] as const) {
      const o = outer(Z, c, dir, dir * (dir > 0 && y > 0.5 ? -0.3 : 0.1));
      if (o < 0 || (open && dir > 0 && y > 0.3)) continue;
      if (Z.d[o] * dir < 0.2 && !(dir > 0 && y > 0.5)) continue;
      const k = inward(Z, c, o, dir, 0.1, 0.2);
      let lim = dir * Math.min(Z.d[k] * dir - 0.01, Z.d[o] * dir - 0.02);
      let skin = Z.d[o] * dir;
      if (!open) for (let q = first(Z, c, dir, dir * 0.15); q >= 0 && q >= Z.start[c] && q < Z.start[c + 1]; q += dir) if (Z.glass[q]) { lim = dir * Math.min(dir * lim, dir * Z.d[q] - 0.01); skin = Math.min(skin, dir * Z.d[q]); break; }
      g.d[c] = lim;
      (dir < 0 ? spare.front : spare.back).d[c] = dir * Math.max(lim * dir, Math.min(skin - 0.012, lim * dir + GIVE_ENDS));
    }
  }
  if (!open) { close(F, -1, 3); close(B, 1, 3); }

  const under: number[] = [];
  for (let z = -0.7; z <= -0.4; z += 0.05) for (const x of [-0.1, 0, 0.1]) {
    const c = Y.cell(x, z);
    const f = first(Y, c, -1, -0.12);
    if (f >= 0) under.push(Y.d[f]);
  }
  const floor = clamp(Math.max(median(under, -0.42), pan + 0.03) + 0.01, Math.max(-0.48, -s.at[1] + 0.06), -0.14);
  const stops: number[] = [], knees: number[] = [];
  for (let dy = 0.1; dy <= 0.2; dy += 0.05) for (const x of [-0.1, 0, 0.1]) { const f = first(Z, Z.cell(x, floor + dy), -1, -0.35); if (f >= 0) stops.push(Z.d[f]); }
  for (const y of [0.15, 0.2, 0.25]) for (const x of [-0.1, 0.1]) { const f = first(Z, Z.cell(x, y), -1, -0.3); if (f >= 0) knees.push(Z.d[f]); }
  let reach = median(stops, -1.1) + 0.23;
  if (h.rear) reach = clamp(reach, -0.56, -0.5);
  reach = clamp(reach, -0.8, -0.42);
  const backs: number[] = [];
  for (const y of [0.3, 0.35, 0.4]) for (const x of [-0.05, 0, 0.05]) { const f = first(Z, Z.cell(x, y), 1, 0.12); if (f >= 0 && Z.d[f] < 0.55) backs.push(Z.d[f]); }

  const pads: number[] = [];
  for (let z = -0.1; z <= 0.051; z += 0.05) for (const x of [-0.05, 0, 0.05]) { const f = first(Y, Y.cell(x, z), -1, 0.06); if (f >= 0 && Y.d[f] > -0.16) pads.push(Y.d[f]); }
  const cushion = pads.length > 6 ? median(pads, 0) : undefined;

  let backrest: DepthGrid | undefined;
  if (s.driver && h.heavy && backs.length > 3) {
    backrest = { u0: -0.25, v0: 0.15, step: 0.05, nu: 11, nv: 15, d: new Float32Array(165).fill(Infinity) };
    for (let j = 0; j < 15; j++) for (let i = 0; i < 11; i++) {
      const f = first(Z, Z.cell(-0.25 + i * 0.05, 0.15 + j * 0.05), 1, 0.1);
      if (f >= 0 && Z.d[f] < 0.6) backrest.d[j * 11 + i] = Z.d[f];
    }
  }

  let legroom: CabinSpace['legroom'];
  if (s.driver && h.heavy && h.wheel) {
    const w = h.wheel, n = Math.hypot(...w.axis), ax = w.axis.map((v) => v / n);
    const wheel = (x: number, y: number, z: number) => {
      const dx = x - w.at[0], dy = y - w.at[1], dz = z - w.at[2], along = dx * ax[0] + dy * ax[1] + dz * ax[2], off = Math.sqrt(Math.max(0, dx * dx + dy * dy + dz * dz - along * along));
      return (off < w.r + 0.05 && Math.abs(along) < 0.08) || (off < 0.09 && along < 0.08 && along > -0.4);
    };
    const grid = (u0: number, nu: number, fill: number): DepthGrid => ({ u0, v0: -0.45, step: 0.05, nu, nv: 17, d: new Float32Array(nu * 17).fill(fill) });
    legroom = { left: grid(-0.85, 15, -Infinity), right: grid(-0.85, 15, Infinity), front: grid(-0.4, 17, -Infinity) };
    const scan = (B: Bundle, c: number, dir: number, from: number, skip: (d: number) => boolean) => {
      for (let f = first(B, c, dir, from); f >= B.start[c] && f < B.start[c + 1] && f >= 0; f += dir) if (!skip(B.d[f])) return B.d[f];
      return dir * Infinity;
    };
    for (let j = 0; j < 17; j++) {
      const y = -0.45 + j * 0.05;
      for (let i = 0; i < 15; i++) {
        const z = -0.85 + i * 0.05, c = X.cell(z, y), skip = (x: number) => wheel(x, y, z);
        legroom.left.d[j * 15 + i] = scan(X, c, -1, -0.2, skip);
        legroom.right.d[j * 15 + i] = scan(X, c, 1, 0.2, skip);
      }
      for (let i = 0; i < 17; i++) {
        const x = -0.4 + i * 0.05;
        legroom.front.d[j * 17 + i] = scan(Z, Z.cell(x, y), -1, -0.32, (z) => wheel(x, y, z));
      }
    }
  }

  tighten(top, 1); tighten(L, -1); tighten(R, 1); tighten(F, -1); tighten(B, 1); tighten(bottom, -1); tighten(spare.bottom, -1);
  if (h.wheel) for (let c = 0; c < L.d.length; c++) {
    const z = X.u0 + (c % X.nu) * STEP, y = X.v0 + Math.floor(c / X.nu) * STEP, w = h.wheel;
    if (z < w.at[2] - 0.15 || Math.abs(y - w.at[1]) > w.r + 0.15) continue;
    for (const [g, dir] of [[L, -1], [R, 1]] as const) {
      const want = w.at[0] * dir + w.r + 0.09, now = g.d[c] * dir;
      if (now >= want) continue;
      const o = outer(X, c, dir, dir * 0.12, straight ? h.half - off * dir + 0.06 : FAR);
      g.d[c] = dir * Math.max(now, o < 0 ? want : Math.min(want, X.d[o] * dir - 0.01));
    }
  }
  const out: CabinSpace = { driver: s.driver, index, top, bottom, left: L, right: R, front: F, back: B, open, belt, floor, reach, side,
    knee: clamp(median(knees, -0.8), -0.8, -0.4), rest: backs.length > 3 ? median(backs, 0.3) : undefined, backrest, heavy: h.heavy, legroom, eye: h.eye, wheel: h.wheel, cushion };
  const looser = (g: DepthGrid, q: DepthGrid, dir: number, give: number): DepthGrid => {
    for (let c = 0; c < q.d.length; c++) q.d[c] = dir * Math.max(g.d[c] * dir, Number.isFinite(q.d[c]) && Number.isFinite(g.d[c]) ? Math.min(q.d[c] * dir, g.d[c] * dir + give) : g.d[c] * dir);
    return { ...q, smooth: true };
  };
  out.spare = { ...out, top: looser(top, spare.top, 1, 1), bottom: { ...spare.bottom, smooth: true }, left: looser(L, spare.left, -1, GIVE), right: looser(R, spare.right, 1, GIVE),
    front: looser(F, spare.front, -1, 1), back: looser(B, spare.back, 1, 1) };
  if (lining) {
    const roof = out.spare.top;
    let differs = false;
    for (let c = 0; c < lining.length; c++) {
      lining[c] = Math.max(top.d[c], Math.min(roof.d[c], lining[c]));
      if (lining[c] < roof.d[c] - 0.002) differs = true;
    }
    if (differs) out.spare.lining = { ...roof, d: lining };
  }
  return out;
}

export function merge(a: CabinSpace, b: CabinSpace): CabinSpace {
  if (a.open !== b.open) return b;
  const both = (g: DepthGrid, o: DepthGrid, dir: number): DepthGrid => ({ ...o, d: o.d.map((x, i) => (dir * g.d[i] < dir * x && Math.abs(x - g.d[i]) < 0.1 ? g.d[i] : x)) });
  return { ...b, spare: a.spare && b.spare ? merge(a.spare, b.spare) : b.spare, top: both(a.top, b.top, 1), bottom: both(a.bottom, b.bottom, -1), left: both(a.left, b.left, -1), right: both(a.right, b.right, 1), front: both(a.front, b.front, -1), back: both(a.back, b.back, 1), ...(b.lining && { lining: a.lining ? both(a.lining, b.lining, 1) : b.lining }) };
}
