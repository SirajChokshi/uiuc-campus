
import type { FloorSurvey, FurnitureItem, RoomInfo } from '../../../interiors/api.ts';
import type { Grid } from '../roomlight/shape.ts';
import type { Lamp, P2, Plan, Space } from './bake.ts';

export interface Way { x: number; z: number; reach: number; k: number }
export interface Extra { low: (Lamp & { gain: number })[]; ways: Way[];   halls: number[] }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const finite = (...v: unknown[]) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const point = (p: unknown): p is P2 => Array.isArray(p) && finite(p[0], p[1]);
const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);

const MOODS: Record<string, { warm: number; level?: (v: number) => number; pool?: (v: number) => number }> = {
  warm: { warm: 0.95 },
  neutral: { warm: 0.1 },
  cool: { warm: -0.45 },
  dim: { warm: 0.9, level: (v) => Math.min(v, 0.62), pool: (v) => Math.max(v, 1.3) },
  bright: { warm: 0.15, level: (v) => Math.max(v, 1.2), pool: (v) => Math.min(v, 0.75) },
};
const CIRCULATION = /^(corridor|lobby|hall|concourse)$/;
const HALLS = /^(corridor|lobby|hall|concourse|stairs|elevator|mailroom)$/;
const LOW = /(^lamp$|(floor|table|desk|banker|reading|bedside)_?lamp)/i;

export function dress(rooms: Space[], infos: RoomInfo[]): Set<number> {
  const done = new Set<number>(), at = new Map(infos.map((r, i) => [r.room.id, r]));
  infos.forEach((r, i) => {
    const S = rooms[i];
    if (S.neutral) return;
    let m: string | undefined = r.room.space?.light;
    if (!m && !CIRCULATION.test(r.kind) && r.doors?.some((d) => {
      const q = d.to == null ? undefined : at.get(d.to);
      return q?.room.space?.light === 'dim' && d.kind === 'open' && d.width > 2.5 && r.area < q.area * 1.5 && (!r.room.tenant || r.room.tenant === q.room.tenant);
    })) m = 'dim';
    const mood = m && Object.hasOwn(MOODS, m) ? MOODS[m] : undefined;
    if (mood) {
      S.warm = mood.warm;
      if (mood.level) S.level = mood.level(S.level);
      if (mood.pool) S.pool = mood.pool(S.pool ?? 1);
      done.add(i);
    }
  });
  return done;
}

function lowLamp(it: FurnitureItem): [number, number] | null {
  if (!it?.at || typeof it.kind !== 'string' || !LOW.test(it.kind)) return null;
  const h = it.size?.[1] ?? 1.6;
  return h >= 1 ? [h * 0.85, 1] : [1.1, 0.75];
}

export function gather(plan: Plan, infos: RoomInfo[], way: FloorSurvey['ways'] | undefined, toLocal: (p: P2) => P2) {
  const extra: Extra = { low: [], ways: [], halls: infos.map((r, i) => (HALLS.test(r.kind) && !plan.rooms[i].neutral && plan.rooms[i].level >= 0.8 ? 1 : 0)) };
  infos.forEach((r, i) => {
    if (plan.rooms[i].neutral) return;
    for (const it of list(r.furniture)) {
      const l = lowLamp(it);
      if (!l || !point(it.at)) continue;
      const [x, z] = toLocal(it.at);
      extra.low.push({ x, z, y: l[0], hw: 0.15, hd: 0.15, room: i, gain: l[1] });
    }
  });
  if (extra.halls.includes(1)) for (const w of list(way)) {
    if (!point(w?.at) || w.kind === 'ramp') continue;
    const [x, z] = toLocal(w.at), out = w.kind === 'exit' || w.kind === 'door';
    extra.ways.push({ x, z, reach: out ? 6 : 5, k: out ? 1 : 0.6 });
  }
  if (extra.low.length || extra.ways.length) plan.extra = extra;
}

export function accent(g: Grid, rooms: Space[], { low, ways, halls }: Extra, A: Float32Array, R: Float32Array, from: (x: number, z: number) => void, sees: (r: number, k: number, x: number, z: number) => boolean) {
  const n = g.room.length;
  if (ways.length) {
    const lead = new Float32Array(n);
    for (const w of ways) {
      const e = w.reach;
      g.each(w.x - e, w.z - e, w.x + e, w.z + e, (k, x, z) => {
        if (!halls[g.room[k]] || lead[k] >= w.k) return;
        const q = clamp((1 - Math.hypot(x - w.x, z - w.z) / e) / 0.7, 0, 1);
        lead[k] = Math.max(lead[k], w.k * q * q * (3 - 2 * q));
      });
    }
    for (let k = 0; k < n; k++) if (lead[k] > 0) {
      const o = k * 4, up = 1 + 0.2 * lead[k];
      A[o] *= up; A[o + 3] *= up; R[o + 1] *= 1 - 0.4 * lead[k];
    }
  }
  if (!low.length) return;
  const add = new Float32Array(n), vx = new Float32Array(n), vz = new Float32Array(n);
  for (const f of low) {
    const wide = Math.max(f.y * 0.95, 0.95, g.cell * 1.2), reach = Math.min(5, wide * 3.6), d2h = wide * wide, inv = 1 / (reach * reach);
    from(f.x, f.z);
    g.each(f.x - reach, f.z - reach, f.x + reach, f.z + reach, (k, x, z) => {
      const dx = f.x - x, dz = f.z - z, r2 = dx * dx + dz * dz;
      if (r2 * inv >= 1 || !sees(f.room, k, x, z)) return;
      const q = d2h / (d2h + r2), e = f.gain * q * q * (1 - r2 * inv), l = Math.sqrt(r2 + 2);
      add[k] += e; vx[k] += (e * dx) / l; vz[k] += (e * dz) / l;
    }, f.room);
  }
  for (let k = 0; k < n; k++) {
    if (add[k] < 0.005) continue;
    const o = k * 4, v = 1.2 * Math.tanh(add[k] / 0.75);
    const was = A[o], more = v * 0.9 * Math.max(rooms[g.room[k]].level, 0.8), all = was + more;
    A[o] = all; A[o + 3] += 0.8 * more;
    A[o + 1] = (A[o + 1] * was + ((vx[k] / add[k]) * 1.8 * more)) / all;
    A[o + 2] = (A[o + 2] * was + ((vz[k] / add[k]) * 1.8 * more)) / all;
    R[o + 1] += (Math.max(R[o + 1], 1.1) - R[o + 1]) * Math.min(1, v * 1.4);
  }
}
