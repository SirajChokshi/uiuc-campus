import type { XZ } from '../../../core/data.ts';
import { wrapAngle } from '../../../core/geo.ts';
import type { Chauffeur, ChauffeurAsk, ChauffeurDrive, ChauffeurPlan, KerbStop } from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';

export type Ask = Omit<ChauffeurAsk, 'from' | 'yaw' | 'v'>;
export type Start = ReturnType<Chauffeur['starts']>[number];

const FACING = 1.3;
export const WAIT = 15;
export const CLOSER = { least: 45, most: 140 };

const sane = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
export const spot = (k: { x: number; z: number }): XZ => [k.x, k.z];
export const faces = (p: ChauffeurPlan, yaw: number | undefined) => yaw === undefined || Math.abs(wrapAngle(p.stop.yaw - yaw)) < FACING;
export const ask = (to: XZ, near: XZ, arrive?: number): Ask => (arrive === undefined ? { to, near } : { to, near, arrive });

export function safely<T>(f: () => T | null | undefined): T | null {
  try { return f() ?? null; } catch (e) { console.warn('[cabby] chauffeur', e); return null; }
}

export function sound(d: ChauffeurDrive) {
  const l = safely(() => d.left());
  return !!l && Number.isFinite(l.metres) && Number.isFinite(l.seconds);
}

export function leftOf(d: ChauffeurDrive) {
  const l = safely(() => d.left());
  return { metres: sane(l?.metres ?? 0), seconds: sane(l?.seconds ?? 0) };
}

export function ahead(path: readonly XZ[], at: XZ): XZ[] {
  let best = 0, low = Infinity;
  for (let i = 0; i < path.length; i++) { const d = dist(path[i], at); if (d < low) { low = d; best = i; } }
  return [at, ...path.slice(best + 1)];
}

export const standsAt = (v: Vehicle, k: KerbStop | null | undefined): k is KerbStop => !!k && Math.hypot(v.position.x - k.x, v.position.z - k.z) < 16 && Math.abs(wrapAngle(v.yaw - k.yaw)) < 0.6;

export class Plans {
  private kept = new Map<string, { from: XZ; v?: Vehicle; at: number; plan: ChauffeurPlan | null }>();

  get(C: Chauffeur, from: XZ, a: Ask, now: number, v?: Vehicle): ChauffeurPlan | null {
    const k = `${Math.round(a.to[0])},${Math.round(a.to[1])},${Math.round(a.near?.[0] ?? 0)},${Math.round(a.near?.[1] ?? 0)}`, o = this.kept.get(k);
    if (o && o.v === v && now - o.at < 20 && dist(o.from, from) < (v ? 30 : 10)) return o.plan;
    const plan = safely(() => C.plan(v ? { ...a, from, yaw: v.yaw, v } : { ...a, from }));
    if (this.kept.size > 60) this.kept.clear();
    this.kept.set(k, { from: [from[0], from[1]], v, at: now, plan });
    return plan;
  }

  clear() { this.kept.clear(); }
}
