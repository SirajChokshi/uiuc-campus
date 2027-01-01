import type { Plan } from '../interior/bake.ts';
import { DUSK, NEAR, leans } from '../roomlight/mood.ts';
import { S, SLOTS, layBeams, out2, pool, scallop, type Site, type Source } from './beams.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const KNOTS = 7, FIRST = 0.06, LAST = 0.9;
const GAP = (LAST - FIRST) / (KNOTS - 1);
export function between(v: ArrayLike<number>, t: number) {
  const x = clamp((t - FIRST) / GAP, 0, KNOTS - 1), i = Math.min(KNOTS - 2, Math.floor(x));
  return v[i] + (v[i + 1] - v[i]) * (x - i);
}

const LAMP = 0.5, FILL = 0.07, BACK = LAMP * 0.42 * 0.26;
const lobe = (f: number) => clamp(0.64 + 0.8 * f, 0.3, 1.2);
const wash = (hf: number) => 0.84 + 0.26 * smooth(0, 0.6, hf);

const DEPTH = Array.from({ length: KNOTS }, (_, i) => FIRST + i * GAP), STEPS = KNOTS;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export interface Lit extends Site {
  lamp: Float32Array; day: Float32Array;
}

export interface Baked { upper: Float32Array; lower: Float32Array; lamp: Float32Array }

export function bakeBeams(g: Lit, plan: Plan): Baked {
  const { list, near, mix } = layBeams(g, plan);
  const n = g.room.length, A = g.lamp, upper = new Float32Array(n * 4), lower = new Float32Array(n * 4), lamp = A.slice();
  const reach = Math.max(g.cell * 1.1, 0.35);
  const full = reach + Math.max(0.35, g.cell), fade = full + Math.max(0.35, g.cell);

  const dist = new Float32Array(n).fill(1e9), wall = new Float32Array(n * 4);
  const lit = plan.rooms.map((_, r) => g.cells[r].length > 0 && mix[g.cells[r][0] * 4 + 1] > 0);
  const roomAt = (x: number, z: number) => { const k = g.idx(x, z); return k < 0 ? -1 : g.room[k]; };
  const open = plan.gaps.filter((q) => q.open && q.b >= 0);
  const probe = Math.max(g.cell, 0.3);
  plan.rooms.forEach((R, own) => {
    for (const ring of R.poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, az] = ring[j], [bx, bz] = ring[i], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.05) continue;
      const tx = (bx - ax) / len, tz = (bz - az) / len;
      if (!lit[own]) {
        const mx = (ax + bx) / 2, mz = (az + bz) / 2, l = roomAt(mx - tz * probe, mz + tx * probe), r = roomAt(mx + tz * probe, mz - tx * probe);
        if (!lit[l] && !lit[r]) continue;
      }
      const gaps = open.filter((q) => Math.abs((q.x - ax) * tz - (q.z - az) * tx) < 0.6 && (q.x - ax) * tx + (q.z - az) * tz > -q.w && (q.x - ax) * tx + (q.z - az) * tz < len + q.w);
      g.each(Math.min(ax, bx) - fade, Math.min(az, bz) - fade, Math.max(ax, bx) + fade, Math.max(az, bz) + fade, (k, x, z) => {
        const r = g.room[k];
        if (r < 0 || !lit[r]) return;
        const s = (x - ax) * tx + (z - az) * tz, c = (z - az) * tx - (x - ax) * tz, d = Math.abs(c);
        if (d >= fade || s < -g.cell || s > len + g.cell) return;
        const rank = d + 2 * Math.max(0, -s, s - len);
        if (rank >= dist[k]) return;
        const sg = c < 0 ? -1 : 1, nx = -tz * sg, nz = tx * sg, e = clamp(s, 0, len), fx = ax + tx * e, fz = az + tz * e;
        if (roomAt(fx - nx * probe, fz - nz * probe) === r) return;
        for (const q of gaps) if (Math.abs((fx - q.x) * q.nx + (fz - q.z) * q.nz) < 0.6 && Math.abs((fx - q.x) * q.nz - (fz - q.z) * q.nx) < q.w / 2) return;
        dist[k] = rank;
        wall[k * 4] = fx; wall[k * 4 + 1] = fz; wall[k * 4 + 2] = nx; wall[k * 4 + 3] = nz;
      });
    }
  });

  const target = new Float64Array(STEPS);
  const src: Source[] = [];
  const gatherAt = (k: number) => { src.length = 0; for (let s = 0; s < SLOTS; s++) { const id = near[k * 4 + s]; if (id) src.push(list[id - 1]); } };

  for (let k = 0; k < n; k++) {
    const o = k * 4, share = mix[o];
    if (share <= 0.01) continue;
    const a = A[o], fillA = A[o + 3];
    if (a < 1e-3) continue;
    const H = Math.max(2, plan.rooms[g.room[k]].h), deep = Math.min(H, S.deep), x = g.cx(k), z = g.cz(k);
    const eve = leans(g.day[o + 3]), direct = a * LAMP * (1 + (NEAR - 1) * eve), fill = fillA * FILL * (1 + (DUSK - 1) * eve);
    const flat = 1 + (fillA / a - 1) * 0.6 * share;
    gatherAt(k);

    let E = 0;
    for (const f of src) E += pool(Math.sqrt(out2(f, x, z))) * (f.soft < 0 ? 0.6 : 1);
    const fl = 1 + ((S.floorLo + S.floorHi * Math.min(E, 1.5)) * mix[o + 1] - 1) * share;
    upper[o] = Math.max(0, fl * flat + ((fill * 1.1) / direct) * (fl - 1)) - 1;

    const soft = (fill * 0.95 + a * BACK) / direct, vx = A[o + 1], vz = A[o + 2];
    const w = 1 - smooth(full, fade, dist[k]);

    let bm = 1, bx = vx, bz = vz;
    if (w < 1) {
      const y = Math.min(1.1, H * 0.4), sw = soft / wash(y / H);
      let c = 0, ux = 0, uz = 0;
      for (let d = 0; d < 4; d++) {
        const dx = DIRS[d][0], dz = DIRS[d][1], px = x - dx * reach, pz = z - dz * reach;
        let e = 0;
        for (const f of src) {
          const u2 = out2(f, px, pz);
          if (u2 >= 1) continue;
          const lx = f.x - px, lz = f.z - pz, drop = f.y - y, ly = Math.max(drop, 0.3);
          e += (1 - smooth(0.2, 1, Math.sqrt(u2))) * clamp(((dx * lx + dz * lz) / Math.sqrt(lx * lx + ly * ly + lz * lz)) * 0.8 + 0.35, 0, 1) * smooth(-0.2, 0.3, drop);
        }
        const all = 1 + (S.bodyLo + S.bodyHi * Math.min(e, 1.3) - 1) * share;
        const t = Math.max(0, lobe(dx * vx + dz * vz) * all * flat + sw * (all - 1));
        c += t / 4; ux += (t * dx) / 2; uz += (t * dz) / 2;
      }
      bm = Math.max(c, 0.05) / 0.64;
      bx = ux / (0.8 * bm); bz = uz / (0.8 * bm);
      const l = Math.hypot(bx, bz), most = Math.max(0.6, Math.hypot(vx, vz));
      if (l > most) { bx *= most / l; bz *= most / l; }
      lamp[o + 1] = bx + (vx - bx) * w; lamp[o + 2] = bz + (vz - bz) * w;
    }
    if (w <= 0) { upper.fill(bm - 1, o + 1, o + 4); lower.fill(bm - 1, o, o + 4); continue; }

    const fx = wall[o], fz = wall[o + 1], nx = wall[o + 2], nz = wall[o + 3];
    const l0 = lobe(nx * vx + nz * vz), l1 = lobe(nx * lamp[o + 1] + nz * lamp[o + 2]);
    const gw = mix[o + 2] * share;
    const mult = (E: number, ws: number) => {
      const all = 1 - share + (S.wallLo + S.wallHi * Math.min(E, 1.4)) * gw;
      const m = Math.max(0, l0 * all * flat + (soft / ws) * (all - 1)) / l1;
      return bm + (m - bm) * w;
    };
    target.fill(0);
    let any = false;
    for (const f of src) {
      const u = Math.sqrt(out2(f, fx, fz));
      if (u >= 1) continue;
      const dx = f.x - fx, dz = f.z - fz, across = dx * nx + dz * nz;
      if (across <= -0.5 || across >= S.far1) continue;
      const qx = (Math.sign(dx) * Math.max(0, Math.abs(dx) - f.ex)) / f.rx, qz = (Math.sign(dz) * Math.max(0, Math.abs(dz) - f.ez)) / f.rz;
      const along = Math.abs(qz * nx - qx * nz), span = Math.min(f.y, S.deep);
      for (let i = 0; i < STEPS; i++) {
        const drop = f.y - (H - DEPTH[i] * deep), e = scallop(along, across, drop / span, u, f.soft) * (f.soft < 0 ? 1 : smooth(-0.2, 0.3, drop));
        if (e > 0) { target[i] += e; any = true; }
      }
    }
    if (!any) { const v = mult(0, wash(1 - (0.5 * deep) / H)) - 1; upper.fill(v, o + 1, o + 4); lower.fill(v, o, o + 4); continue; }
    for (let i = 0; i < STEPS; i++) {
      const v = mult(target[i], wash(1 - (DEPTH[i] * deep) / H)) - 1;
      if (i < 3) upper[o + 1 + i] = v; else lower[o + i - 3] = v;
    }
  }
  return { upper, lower, lamp };
}
