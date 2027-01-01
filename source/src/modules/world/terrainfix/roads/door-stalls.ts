import type { Stall, Zone } from '../../areas.ts';
import type { Model } from '../../model.ts';
import { Grid } from '../../util.ts';
import { DOORSTEPS } from './doorsteps.ts';

export type Doorstep = number[];

export interface Kept { x: number; z: number; nx: number; nz: number; hw: number; hd: number }

export const doorsteps: { table: Record<string, Doorstep[]> } = { table: DOORSTEPS };

const SLACK = 0.15;

export function keptOf(row: Doorstep): Kept[] {
  const [x, z, nx, nz] = row, out: Kept[] = [];
  for (let i = 4; i + 3 < row.length; i += 4) {
    const u = (row[i] + row[i + 1]) / 2, v = (row[i + 2] + row[i + 3]) / 2;
    out.push({ x: x - nz * u + nx * v, z: z + nx * u + nz * v, nx, nz, hw: (row[i + 1] - row[i]) / 2, hd: (row[i + 3] - row[i + 2]) / 2 });
  }
  return out;
}

export function onKept(k: Kept, s: Pick<Stall, 'x' | 'z' | 'yaw' | 'w' | 'l'>) {
  const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw), dx = s.x - k.x, dz = s.z - k.z;
  const c = Math.abs(fx * k.nx + fz * k.nz), d = Math.abs(fx * k.nz - fz * k.nx), hw = s.w / 2, hl = s.l / 2;
  return Math.abs(dx * k.nx + dz * k.nz) < k.hd + hl * c + hw * d - SLACK
    && Math.abs(dz * k.nx - dx * k.nz) < k.hw + hl * d + hw * c - SLACK
    && Math.abs(dx * fx + dz * fz) < hl + k.hd * c + k.hw * d - SLACK
    && Math.abs(dz * fx - dx * fz) < hw + k.hd * d + k.hw * c - SLACK;
}

export class Doorsteps {
  private grid = new Grid<Kept>(16);
  constructor(rows: Iterable<Doorstep>) {
    for (const r of rows) for (const k of keptOf(r)) this.grid.add(k, k.x - Math.hypot(k.hw, k.hd), k.z - Math.hypot(k.hw, k.hd), k.x + Math.hypot(k.hw, k.hd), k.z + Math.hypot(k.hw, k.hd));
  }
  blocks(s: Pick<Stall, 'x' | 'z' | 'yaw' | 'w' | 'l'>) { return this.grid.some(s.x, s.z, Math.hypot(s.w, s.l) / 2, (k) => onKept(k, s)); }
  clear(list: Stall[]) { return list.some((s) => this.blocks(s)) ? list.filter((s) => !this.blocks(s)) : list; }
}

const active = new WeakMap<object, Doorsteps>();

export function freeStalls(owner: object, z: Zone, list: Stall[]) {
  const D = active.get(owner);
  return D && list.length ? (z.stalls = D.clear(list)) : list;
}

export function freePainted(owner: object, list: Stall[]) {
  return active.get(owner)?.clear(list) ?? list;
}

export function clearDoorsteps(M: Model, table: Record<string, Doorstep[]> = doorsteps.table) {
  const rows: Doorstep[] = [];
  for (const b of M.input.buildings) if (b && Object.hasOwn(table, b.id)) rows.push(...table[b.id]);
  if (!rows.length) return;
  const D = new Doorsteps(rows);
  active.set(M.F, D);
  for (const z of M.zones.list) {
    const was = z.stalls;
    if (z.stalls?.length) z.stalls = D.clear(z.stalls);
    if (z.painted?.length) z.painted = z.painted === was ? z.stalls : D.clear(z.painted);
  }
}
