import type { Lamp, Plan, Space } from '../interior/bake.ts';
import type { Grid } from '../roomlight/shape.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const SLOTS = 4;

export const S = {
  pool0: 0.05, pool1: 0.72,
  crown: 0.035, crownMax: 0.12,
  arch: 0.72, soft0: 0.13, soft1: 0.32,
  fall: 0.5,
  far0: 2.2, far1: 4.5,
  deep: 5.5,
  wallLo: 0.72, wallHi: 0.86,
  floorLo: 0.64, floorHi: 1.2,
  bodyLo: 0.8, bodyHi: 0.5,
};

export function strength(kind: string, warm: number) {
  if (/^(corridor|concourse|hall|lobby)$/.test(kind)) return 1;
  if (/^(elevator|mechanical|storage|reserved|stands)$/.test(kind)) return 0;
  if (kind === 'stairs') return 0.5;
  if (/^(lab|computer_lab|open_office|kitchen_pro|clinic|restroom|gym|fitness)$/.test(kind)) return 0.65;
  if (/^(classroom|lecture)$/.test(kind)) return 0.85;
  return warm >= 0.55 ? 1 : 0.9;
}

export interface Source { x: number; z: number; y: number; rx: number; rz: number; ex: number; ez: number; soft: number; room: number }

export function out2(f: Source, x: number, z: number) {
  const a = Math.max(0, Math.abs(x - f.x) - f.ex) / f.rx, b = Math.max(0, Math.abs(z - f.z) - f.ez) / f.rz;
  return a * a + b * b;
}
export const pool = (u: number) => 1 - smooth(S.pool0, S.pool1, u);
export function scallop(along: number, across: number, t: number, u: number, wide = 1) {
  const reach = (1 - smooth(S.far0, S.far1, across)) * smooth(-0.5, 0.3, across) * (1 - smooth(0.8, 1, u));
  if (wide < 0) return 0.7 * reach * (1 - smooth(0.05, 0.75, Math.hypot(along, t * 0.9)));
  const crown = Math.min(S.crownMax, S.crown * Math.max(across, 0)), s = clamp((t - crown) / (1 - crown), 0, 1);
  const edge = S.arch * Math.sqrt(s), soft = (S.soft0 + (S.soft1 - S.soft0) * s) * wide;
  return (1 - smooth(edge - soft, edge + soft, along)) * smooth(0, 0.2, s) * (1 - S.fall * smooth(0.15, 1, s))
    * reach;
}

export interface Site extends Grid {
  cells: Int32Array[];
  box: Float32Array;
  x0: number; z0: number;
  sees(r: number, ax: number, az: number, bx: number, bz: number): boolean;
  spread(A: Float32Array, metres: number): Float32Array;
}

export interface Beams { list: Source[]; near: Float32Array; mix: Float32Array }

function gather(lamps: Lamp[]): Lamp[] {
  const out: Lamp[] = [];
  for (const f of lamps) {
    const o = out.find((q) => Math.hypot(q.x - f.x, q.z - f.z) < (f.round ? 1.8 : 1.3) && Math.abs(q.y - f.y) < 1);
    if (!o) { out.push({ ...f }); continue; }
    const x0 = Math.min(o.x - o.hw, f.x - f.hw), x1 = Math.max(o.x + o.hw, f.x + f.hw), z0 = Math.min(o.z - o.hd, f.z - f.hd), z1 = Math.max(o.z + o.hd, f.z + f.hd);
    o.x = (x0 + x1) / 2; o.z = (z0 + z1) / 2; o.hw = (x1 - x0) / 2; o.hd = (z1 - z0) / 2; o.y = Math.min(o.y, f.y); o.round = o.round && f.round;
  }
  return out;
}

const on = (s: Space) => !s.neutral && !s.skylit && (s.beam ?? 0) > 0;
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const HEIGHTS = [0.2, 0.4, 0.6, 0.8];

export function layBeams(g: Site, plan: Plan): Beams {
  const n = g.room.length, near = new Float32Array(n * 4), mix = new Float32Array(n * 4), list: Source[] = [];
  const byRoom = plan.rooms.map((): Lamp[] => []);
  for (const f of plan.lamps) if (!f.unseen && byRoom[f.room] && on(plan.rooms[f.room])) byRoom[f.room].push(f);

  const cover = new Float32Array(n), E = new Float32Array(n), W = new Float32Array(n), count = new Uint8Array(n);
  const face = new Int8Array(n).fill(-1);
  const high = new Float32Array(plan.rooms.length), gainF = new Float32Array(plan.rooms.length), gainW = new Float32Array(plan.rooms.length);
  const sight = (f: Source, pad: number) => {
    const X = f.rx * pad + f.ex, Z = f.rz * pad + f.ez, seen: number[] = [];
    g.each(f.x - X, f.z - Z, f.x + X, f.z + Z, (k, x, z) => { if (out2(f, x, z) < pad * pad && g.sees(f.room, x, z, f.x, f.z)) seen.push(k); }, f.room);
    return Int32Array.from(seen);
  };

  plan.rooms.forEach((R, r) => {
    const cells = g.cells[r];
    if (!byRoom[r].length || !cells.length) return;
    const lamps = gather(byRoom[r]);
    const mine: Source[] = [];
    for (const f of lamps) {
      const k = g.idx(f.x, f.z);
      if (k < 0 || g.room[k] !== r) continue;
      const lx = f.x - g.x0, lz = f.z - g.z0, B = g.box;
      const wall = [B[k * 4 + 2] - lx, lx - B[k * 4], B[k * 4 + 3] - lz, lz - B[k * 4 + 1]];
      const ex = f.round ? 0 : Math.max(0, f.hw - 0.3) * 0.7, ez = f.round ? 0 : Math.max(0, f.hd - 0.3) * 0.7;
      const next = [99, 99, 99, 99];
      let closest = 99;
      for (const q of lamps) {
        if (q === f) continue;
        const dx = q.x - f.x, dz = q.z - f.z;
        closest = Math.min(closest, Math.hypot(dx, dz));
        if (Math.abs(dz) < 1.2 && Math.abs(dx) > 0.5) { const i = dx > 0 ? 0 : 1; next[i] = Math.min(next[i], Math.abs(dx)); }
        if (Math.abs(dx) < 1.2 && Math.abs(dz) > 0.5) { const i = dz > 0 ? 2 : 3; next[i] = Math.min(next[i], Math.abs(dz)); }
      }
      const free = clamp(f.y, 2.4, S.deep) * 1.1;
      const axis = (i: number, e: number) => {
        const pitch = Math.min(next[i], next[i + 1]), side = Math.max(wall[i], wall[i + 1]);
        if (pitch > side && side < 4) return Math.max(1.5, Math.max(side * 1.5, 2.4) - e);
        const p = pitch < 99 ? pitch : closest < 99 ? closest : free / 0.85;
        return Math.max(1.2, clamp(p * 0.85, 2, free * 1.4) - e);
      };
      mine.push({ x: f.x, z: f.z, y: f.y, rx: axis(0, ex), rz: axis(2, ez), ex, ez, soft: f.round ? -1 : 1 + 0.6 * smooth(0.25, 0.6, Math.max(f.hw, f.hd)) + 0.6 * smooth(4, 7, f.y), room: r });
    }
    if (!mine.length) return;

    const pad = 1 + g.cell * 0.5, pad2 = pad * pad, seen = mine.map((f) => sight(f, 1.8));
    const each = (i: number, lim: number, fn: (k: number, u2: number, x: number, z: number) => void) => {
      const f = mine[i];
      for (const k of seen[i]) { const x = g.cx(k), z = g.cz(k), u2 = out2(f, x, z); if (u2 < lim) fn(k, u2, x, z); }
    };
    for (let round = 0; round < 10; round++) {
      for (const k of cells) count[k] = 0;
      mine.forEach((_, i) => each(i, pad2, (k) => { if (count[k] < 255) count[k]++; }));
      let over = false;
      mine.forEach((f, i) => {
        let hit = false;
        each(i, pad2, (k) => { if (count[k] > SLOTS) hit = true; });
        if (hit) { f.rx *= 0.9; f.rz *= 0.9; over = true; }
      });
      if (!over) break;
    }
    for (const k of cells) {
      if (g.room[k - 1] !== r) face[k] = 0; else if (g.room[k + 1] !== r) face[k] = 1;
      else if (g.room[k - g.w] !== r) face[k] = 2; else if (g.room[k + g.w] !== r) face[k] = 3;
    }

    mine.forEach((f, i) => {
      const id = list.push(f);
      each(i, pad2, (k, u2, x, z) => {
        const o = k * 4;
        let s = 0;
        while (s < SLOTS && near[o + s]) s++;
        if (s === SLOTS) return;
        near[o + s] = id;
        const u = Math.sqrt(u2);
        E[k] += pool(u) * (f.soft < 0 ? 0.6 : 1);
        if (face[k] < 0) return;
        const [nx, nz] = WAYS[face[k]], dx = f.x - x, dz = f.z - z, across = dx * nx + dz * nz + g.cell / 2;
        const along = nx ? Math.max(0, Math.abs(dz) - f.ez) / f.rz : Math.max(0, Math.abs(dx) - f.ex) / f.rx;
        for (const t of HEIGHTS) W[k] += scallop(along, across, t, u, f.soft) / HEIGHTS.length;
      });
      each(i, 1.8 * 1.8, (k, u2) => { cover[k] = Math.max(cover[k], 1 - smooth(1.05, 1.8, Math.sqrt(u2))); });
    });

    let sf = 0, sw = 0, wf = 0, ww = 0;
    for (const k of cells) {
      const c = cover[k];
      if (c <= 0) continue;
      sf += c * (S.floorLo + S.floorHi * E[k]); wf += c;
      if (face[k] >= 0) { sw += c * (S.wallLo + S.wallHi * W[k]); ww += c; }
    }
    gainF[r] = clamp(wf / Math.max(sf, 1e-3), 0.7, 1.3);
    high[r] = 1 - 0.6 * smooth(5, 9, mine.reduce((s, f) => s + f.y, 0) / mine.length);
    gainW[r] = ww > 0.5 ? clamp(ww / sw, 0.75, 1.35) : 1.1;
  });

  const soft = g.spread(cover, 0.8), rim = Math.ceil((Math.max(g.cell * 1.1, 0.35) + 0.6) / g.cell);
  for (let k = 0; k < n; k++) {
    const r = g.room[k];
    if (r < 0 || !gainF[r]) continue;
    const o = k * 4;
    mix[o] = clamp(soft[k], 0, 1) * plan.rooms[r].beam! * high[r];
    mix[o + 1] = gainF[r]; mix[o + 2] = gainW[r];
    let w = 0;
    for (let s = 1; s <= rim && !w; s++) for (const [a, b] of WAYS) if (g.room[k + a * s + b * s * g.w] !== r) { w = s < rim ? 1 : 0.5; break; }
    mix[o + 3] = w;
  }
  return { list, near, mix };
}
