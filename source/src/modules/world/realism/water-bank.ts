import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { seatedBank, slopeAt } from '../terrainfix/water/bed.ts';
import { clamp, lerp, noise, rng, smooth } from '../util.ts';
import { spreadMeadow } from './water-edge-meadow.ts';
import { linedShore } from '../creek/fix-walls.ts';
import { kept, shoreWidth, turfFace, wear } from './water-edge-shore.ts';
import { plantShore } from './water-edge-beds.ts';
import { seedAt, type Body, type Piece, type Waters } from './water-site.ts';

export const FACE = { earth: 0, stone: 1, concrete: 2, sheet: 3 };
export const STRIDE = 9;
export const PLANT = { reed: 0, cattail: 1, sedge: 2 };

export class BankMesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = [];
  aux: number[] = [];
  idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, h: number, fade: number, k: number, face: number) {
    this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.uv.push(u, w); this.aux.push(h, fade, k, face);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number, tx: number, ty: number, tz: number) {
    const p = this.pos, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const d = (uy * vz - uz * vy) * tx + (uz * vx - ux * vz) * ty + (ux * vy - uy * vx) * tz;
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number, tx: number, ty: number, tz: number) { this.tri(a, b, c, tx, ty, tz); this.tri(a, c, d, tx, ty, tz); }
}

export interface BankTile { mesh: BankMesh; stones: number[]; plants: number[];
  blocks: number[] }

const stoniness = (b: Body, x: number, z: number) => {
  if (!kept(b)) return b.edge === 'mown' ? 0 : clamp((b.kind === 'creek' ? 0.4 : b.kind === 'lake' || b.kind === 'garden' ? 0.3 : b.kind === 'ditch' ? 0.05 : 0.1) + (noise(x / 19, z / 19, 41) - 0.5) * 1.3, 0, 1);
  const base = b.kind === 'creek' ? 0.45 : b.kind === 'lake' ? 0.4 : b.kind === 'garden' ? 0.35 : b.kind === 'ditch' ? 0.1 : 0.15;
  return clamp(base + (noise(x / 19, z / 19, 41) - 0.5) * 1.5, 0, 1);
};
export function bankWidth(b: Body, x: number, z: number) {
  if (b.edge === 'mown') return 0.35 + 0.3 * noise(x / 5, z / 5, 42);
  const k = b.kind === 'lake' ? 1.5 : b.kind === 'creek' ? 1.5 : b.kind === 'ditch' ? 1.1 : 1.2;
  return k * (0.35 + 1.0 * smooth(0.3, 0.8, noise(x / 13, z / 13, 43)) + 0.3 * noise(x / 2.3, z / 2.3, 44));
}

interface End { y: number; width: number; lift: number; open: boolean;
  shore?: { turf: number; drape: number } }
const ends = new WeakMap<Waters, Map<number, End>>();

function endAt(W: Waters, p: Piece, x: number, z: number, m: [number, number]): End {
  let c = ends.get(W);
  if (!c || c.size > 60000) ends.set(W, (c = new Map()));
  const key = Math.round(x * 50) * 1e6 + Math.round(z * 50);
  let e = c.get(key);
  if (e) return e;
  const drop = W.surface(p.body, x, z) - W.M.t.at(x, z), old = kept(p.body);
  const want = old ? bankWidth(p.body, x, z) : shoreWidth(p.body, x, z), ml = Math.hypot(m[0], m[1]) || 1;
  let width = 0, open = true;
  for (let d = 0.3; d <= want + 0.6; d += 0.4) {
    if (!W.soft(x - (m[0] / ml) * d, z - (m[1] / ml) * d)) { open = false; break; }
    width = d;
  }
  width = Math.max(0.15, Math.min(want, open ? want : width - 0.1));
  const y = W.surface(p.body, x, z);
  const lip = p.body.edge === 'mown' ? 0.05 : 0.07 + 0.1 * noise(x / 6, z / 6, 45);
  e = { y, width, lift: lip * smooth(0.2, 1.0, width), open };
  if (!old) {
    const worn = wear(p.body, x, z);
    e.lift = (0.01 + 0.07 * worn * noise(x / 6, z / 6, 45)) * smooth(0.2, 0.5, width);
    e.shore = { turf: open ? 1 - worn : 0.3, drape: Number.isNaN(p.body.z.level) ? drop : 0 };
  }
  c.set(key, e);
  return e;
}

const levelAt = (e: End, g: number) => (e.shore?.drape ? g + e.shore.drape : e.y);

function section(M: Model, e: End, x: number, z: number, mx: number, mz: number, f: number): [number, number, number] {
  const seated = seatedBank(M, e, x, z, mx, mz, f);
  if (seated) return seated;
  if (e.shore) {
    const o = f < 0 ? f : f * e.width, X = x - mx * o, Z = z - mz * o, g = M.t.at(X, Z), level = levelAt(e, g);
    if (f <= 0) return [X, level + f * 0.3, Z];
    return [X, Math.max(g + 0.03, lerp(Math.max(level + e.lift, g + 0.03), g + 0.03, smooth(0.05, 0.65, f))), Z];
  }
  const o = f < 0 ? f : f * e.width, X = x - mx * o, Z = z - mz * o, g = M.t.at(X, Z);
  if (f <= 0) return [X, e.y + f * 0.12, Z];
  const top = e.y + e.lift, k = smooth(0.1, 1, f);
  return [X, Math.max(g + 0.03, lerp(Math.max(top, g + 0.03), g + 0.03, k)), Z];
}
const ROWS = [-0.6, -0.2, 0.06, 0.25, 0.55, 1], SHORE_ROWS = [-0.6, -0.06, 0.04, 0.3, 0.6, 1];

function earth(out: BankMesh, W: Waters, p: Piece, A: End, B: End) {
  const M = W.M, rows = A.shore ? SHORE_ROWS : ROWS, col = (x: number, z: number, m: [number, number], e: End) => rows.map((f, r) => {
    const [X, y, Z] = section(M, e, x, z, m[0], m[1], f);
    const g = (q: number) => { const s = section(M, e, x, z, m[0], m[1], q); return s[1]; };
    const f0 = rows[Math.max(0, r - 1)], f1 = rows[Math.min(rows.length - 1, r + 1)], len = (f1 < 0 ? f1 : f1 * e.width) - (f0 < 0 ? f0 : f0 * e.width);
    if (e.shore) {
      const sl = ((g(f1) - g(f0)) / Math.max(len, 0.05)) * 0.5, ml = Math.hypot(m[0], m[1]) || 1, nl = Math.hypot(1, sl), G = M.t.at(X, Z);
      const fade = Math.max(0, f) * (e.open ? 1 : 0.75);
      return out.v(X, y, Z, (m[0] / ml) * sl / nl, 1 / nl, (m[1] / ml) * sl / nl, X, Z, y - levelAt(e, G), fade, stoniness(p.body, X, Z) * (1 - e.shore.turf * 0.6), turfFace(e.shore.turf));
    }
    const sl = (g(f1) - g(f0)) / Math.max(len, 0.05), ml = Math.hypot(m[0], m[1]) || 1, nl = Math.hypot(1, sl);
    return out.v(X, y, Z, (m[0] / ml) * sl / nl, 1 / nl, (m[1] / ml) * sl / nl, X, Z, y - e.y, Math.max(0, f) * (e.open ? 1 : 0.75), stoniness(p.body, X, Z), FACE.earth);
  });
  const a = col(p.ax, p.az, p.m0, A), b = col(p.bx, p.bz, p.m1, B);
  for (let r = 0; r < ROWS.length - 1; r++) out.quad(a[r], b[r], b[r + 1], a[r + 1], 0, 1, 0);
}

function wall(out: BankMesh, M: Model, p: Piece, ya: number, yb: number, sheet: boolean) {
  const L = Math.hypot(p.bx - p.ax, p.bz - p.az), dx = (p.bx - p.ax) / L, dz = (p.bz - p.az) / L;
  const ribs = Math.max(1, Math.round(L / 0.9)), face = sheet ? FACE.sheet : FACE.concrete;
  const PH = [0, 0.34, 0.5, 0.84], n = sheet ? ribs * 4 : 1, H = sheet ? 0.45 : 0.3;
  const prof = sheet ? [[0, -0.3], [0, H], [0.06, H], [0.06, 0.0], [1.0, -1]] : [[-0.05, -0.3], [-0.05, H - 0.04], [-0.01, H], [0.3, H], [0.34, H - 0.04], [0.34, -0.4], [0.9, -1]];
  const at = (s: number, k: number) => {
    const t = sheet ? (s === n ? 1 : (Math.floor(s / 4) + PH[s % 4]) / ribs) : s, bend = sheet && k < 4 && (s % 4 === 2 || s % 4 === 3) ? 0.14 : 0;
    const [o0, h] = prof[k], o = o0 + bend, y0 = lerp(ya, yb, t);
    const x = lerp(p.ax, p.bx, t) - lerp(p.m0[0], p.m1[0], t) * o, z = lerp(p.az, p.bz, t) - lerp(p.m0[1], p.m1[1], t) * o;
    return [x, h === -1 ? M.t.at(x, z) + 0.02 : h < -0.35 ? Math.min(y0 + h, M.t.at(x, z) - 0.1) : y0 + h, z, y0, t];
  };
  const u0 = p.ax * dx + p.az * dz;
  for (let k = 0; k < prof.length - 1; k++) {
    const dov = prof[k + 1][0] - prof[k][0], dh = prof[k + 1][1] - prof[k][1], back = k === prof.length - 2;
    const fo = back ? 0.2 : -dh, fu = back ? 1 : dov, fl = Math.hypot(fo, fu) || 1;
    for (let s = 0; s < n; s++) {
      const q = [at(s, k), at(s + 1, k), at(s + 1, k + 1), at(s, k + 1)];
      let nx = (-p.nx * fo) / fl, ny = fu / fl, nz = (-p.nz * fo) / fl;
      if (sheet && !back) {
        const ux = q[1][0] - q[0][0], uz = q[1][2] - q[0][2], vx = q[3][0] - q[0][0], vy = q[3][1] - q[0][1], vz = q[3][2] - q[0][2];
        const cx = -uz * vy, cy = uz * vx - ux * vz, cz = ux * vy;
        const cl = (Math.hypot(cx, cy, cz) || 1) * (cx * nx + cy * ny + cz * nz < 0 ? -1 : 1);
        nx = cx / cl; ny = cy / cl; nz = cz / cl;
      }
      const id = q.map((v, c) => back
        ? out.v(v[0], v[1], v[2], nx, ny, nz, v[0], v[2], v[1] - v[3] + 0.2, c < 2 ? 0.3 : 1, 0.3, FACE.earth)
        : out.v(v[0], v[1], v[2], nx, ny, nz, u0 + v[4] * L, v[1] + (c < 2 ? prof[k][0] : prof[k + 1][0]), v[1] - v[3], 0, 0, face));
      out.quad(id[0], id[1], id[2], id[3], nx, ny, nz);
    }
  }
}

export function terrace(M: Model, w: Barrier, out: number[], waterAt: (x: number, z: number) => number) {
  for (let i = 0; i < w.pts.length - 1; i++) {
    const [ax, az] = w.pts[i], [bx, bz] = w.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const dx = (bx - ax) / L, dz = (bz - az) / L, yaw = Math.atan2(-dz, dx), R = rng(Math.floor(seedAt(ax, az, 9) * 2 ** 31));
    const rows = Math.max(1, Math.round(w.h / 0.45)), ch = w.h / rows;
    for (let r = 0; r < rows; r++) for (let s = 0; s < L - 0.01;) {
      let len = Math.min(L - s, (s === 0 && r % 2 ? 0.6 : 1.1) + R() * 1.0);
      if (L - s - len < 0.45) len = L - s;
      const m = s + len / 2, x = ax + dx * m, z = az + dz * m, g = M.t.at(x, z), sink = r ? 0 : 0.45, h = ch + sink;
      out.push(x, g + r * ch - sink, z, yaw + (R() - 0.5) * 0.02, len + 0.05, h + (r === rows - 1 ? R() * 0.05 : 0.03), 0.55 + R() * 0.15 + (rows - 1 - r) * 0.12, R(), waterAt(x, z));
      s += len;
    }
  }
}

function lowDeck(W: Waters, p: Piece, x: number, z: number) {
  for (const { st, k } of W.M.L.cover.at(x, z)) {
    if (!st.e.bridge || !st.prof) continue;
    const h = st.e.line.probe(k, x, z), pad = st.e.cls === 'rail' ? 3 : st.e.hw + 0.3;
    if (h.d < pad) return W.M.L.deck(st, h.s) < W.surface(p.body, x, z) + (p.body.edge === 'sheet' || p.body.edge === 'concrete' ? 0.6 : 0.25);
  }
  return false;
}

export function bankTile(W: Waters, i: number, j: number, density: number, blocked: (x: number, z: number, r: number) => boolean): BankTile | null {
  const ps = W.pieces(i, j);
  if (!ps.length) return null;
  const M = W.M, mesh = new BankMesh(), stones: number[] = [], plants: number[] = [], blocks: number[] = [];
  for (const p of ps) {
    if (linedShore(p.body)) continue;
    const b = p.body, L = Math.hypot(p.bx - p.ax, p.bz - p.az), R = rng(Math.floor(seedAt(p.ax, p.az, 7) * 2 ** 31));
    const mx = (p.ax + p.bx) / 2, mz = (p.az + p.bz) / 2;
    const g = M.ground(mx, mz, -1e9);
    if (g.st || lowDeck(W, p, p.ax, p.az) || lowDeck(W, p, p.bx, p.bz)) continue;
    const edge = b.edge;
    if (edge === 'concrete' || edge === 'sheet') {
      const ya = W.surface(b, p.ax, p.az), yb = W.surface(b, p.bx, p.bz);
      if (M.ground(mx - p.nx * 0.6, mz - p.nz * 0.6, -1e9).st || M.F.inBuilding(mx, mz)) continue;
      wall(mesh, M, p, ya, yb, edge === 'sheet');
      continue;
    }
    const A = endAt(W, p, p.ax, p.az, p.m0), B = endAt(W, p, p.bx, p.bz, p.m1);
    earth(mesh, W, p, { ...A, width: edge === 'stone' ? Math.min(A.width, 0.8) : A.width }, { ...B, width: edge === 'stone' ? Math.min(B.width, 0.8) : B.width });
    if (!density) continue;
    const spot = (o: number): [number, number, number, number] => {
      const t = R(), x = lerp(p.ax, p.bx, t), z = lerp(p.az, p.bz, t), nx = lerp(p.m0[0], p.m1[0], t), nz = lerp(p.m0[1], p.m1[1], t), e = { y: lerp(A.y, B.y, t), width: lerp(A.width, B.width, t), lift: lerp(A.lift, B.lift, t), open: A.open, shore: A.shore };
      const [X, y, Z] = o < 0 ? [x + nx * -o, e.y, z + nz * -o] : o <= e.width ? section(M, e, x, z, nx, nz, o / e.width) : [x - nx * o, slopeAt(M, x - nx * o, z - nz * o) ?? M.t.at(x - nx * o, z - nz * o), z - nz * o];
      return [X, y, Z, e.y];
    };
    const clear = (x: number, z: number, o: number, r: number) => (o < 0 ? W.wet(x, z) && !M.ground(x, z, -1e9).st && M.ground(x, z).y - M.t.at(x, z) < 0.9 : W.soft(x, z)) && !blocked(x, z, r);
    const room = Math.min(A.width, B.width), reachIn = Math.min(1.4, b.width * (b.flow ? 0.14 : 0.22));
    if (edge === 'stone') {
      if (noise(mx / 14, mz / 14, 51) > 0.42) {
        let s = 0;
        while (s < L - 0.2) {
          const len = Math.min(L - s, 0.6 + R() * 0.8), t = (s + len / 2) / L, o = 0.12 + R() * 0.15;
          const x = lerp(p.ax, p.bx, t) - p.nx * o, z = lerp(p.az, p.bz, t) - p.nz * o, y = lerp(A.y, B.y, t);
          if (!blocked(x, z, 0.3) && !M.ground(x, z, -1e9).st) blocks.push(x, y - 0.1, z, Math.atan2(p.nx, p.nz) + (R() - 0.5) * 0.12, len + 0.04, 0.22 + R() * 0.3, 0.4 + R() * 0.3, R(), y);
          s += len + (R() < 0.2 ? 0.5 : 0.02);
        }
      } else for (let k = 0; k < 2 * density * L; k++) {
        const o = lerp(-0.3, 1.2, R()), [x, y, z, wy] = spot(o);
        if (clear(x, z, o, 0.3)) plants.push(x, y - 0.04, z, R() * 6.28, 0.6 + R() * 0.5, 1, PLANT.sedge, R(), wy);
      }
      continue;
    }
    if (edge === 'mown') {
      for (let k = Math.floor(L * density * 2.2 * smooth(0.25, 0.7, noise(mx / 6, mz / 6, 57)) + R()); k > 0 && room > 0.3; k--) { const o = R() * 0.2, [x, y, z, wy] = spot(o); if (clear(x, z, o, 0.2)) plants.push(x, y - 0.03, z, R() * 6.28, 0.3 + R() * 0.25, 1, PLANT.sedge, R(), wy); }
      continue;
    }
    const p0 = plants.length, s0 = stones.length;
    const st = stoniness(b, mx, mz), clump = noise(mx / 5, mz / 5, 52);
    const ns = L * density * (0.12 + 3.0 * st * smooth(0.4, 0.8, clump));
    for (let k = Math.floor(ns + R()); k > 0; k--) {
      const big = R() ** 3, size = 0.07 + 0.42 * big * (b.kind === 'ditch' ? 0.5 : 1) + (b.kind === 'garden' && R() < 0.15 ? 0.25 : 0);
      const o = lerp(-reachIn * 0.6, Math.min(room, 1.6) * 0.8, R() ** 0.8), [x, y, z, wy] = spot(o);
      if (clear(x, z, o, size)) stones.push(x, (o < 0 ? wy - 0.04 : y) - size * 0.15, z, R() * 6.28, size * (0.8 + 0.5 * R()), 0.55 + R() * 0.5, Math.floor(R() * 4), R(), wy);
    }
    if (!kept(b)) { plantShore(plants, p, { R, L, room, density, stony: st, spot, clear }); spreadMeadow(W, p, plants, p0, stones, s0, R, blocked); continue; }
    const stand = noise(mx / 17, mz / 17, 53) + (noise(mx / 4, mz / 4, 54) - 0.5) * 0.3 - st * 0.25;
    const reedy = b.kind === 'creek' ? 0.55 : b.kind === 'garden' ? 0.55 : 0.45;
    if (stand > reedy) {
      const kind = b.kind !== 'creek' && noise(mx / 30, mz / 30, 55) > 0.5 ? PLANT.cattail : PLANT.reed;
      for (let k = Math.floor(L * density * 3.6 * smooth(reedy - 0.05, reedy + 0.15, stand) + R()); k > 0; k--) {
        const o = lerp(-reachIn, Math.min(room + 0.6, 2.2), Math.min(1, (R() + R() + 0.2) / 1.8)), [x, y, z, wy] = spot(o);
        if (clear(x, z, o, 0.4) && (o < 0 || room > 0.4)) plants.push(x, y - 0.06, z, R() * 6.28, (o < 0 ? 0.85 : 1) * (0.65 + R() * 0.6) * (b.kind === 'creek' ? 0.8 : 1), 1, R() < 0.25 ? PLANT.sedge : kind, R(), wy);
      }
    }
    for (let k = Math.floor(L * density * (0.6 + 3.4 * smooth(0.3, 0.7, noise(mx / 7, mz / 7, 56))) * (1.2 - st * 0.7) * (A.shore ? 0.8 + A.shore.turf * 0.5 : 1) + R()); k > 0; k--) {
      if (room < 0.3) break;
      const o = A.shore ? Math.max(room, 0.8) * (0.02 + 0.9 * R() ** 1.6) : room * (0.05 + 0.8 * R() ** 1.3), [x, y, z, wy] = spot(o);
      if (clear(x, z, o, 0.25)) plants.push(x, y - 0.05, z, R() * 6.28, 0.55 + R() * 0.75, 1, PLANT.sedge, R(), wy);
    }
  }
  return { mesh, stones, plants, blocks };
}
