import type { V3 } from '../../../core/physics.ts';
import type { Fire, FireService, FireSpec, RGB } from './api.ts';

export interface LegacyOpts {
  count?: number; dir?: V3; scale?: number; rgb?: RGB; velocity?: V3; radius?: number; rate?: number; duration?: number;
  steam?: boolean; rooted?: boolean; alpha?: number; linger?: number; trail?: V3; floor?: number; stream?: boolean;
  fire?: Partial<FireSpec>;
}

const sootOf = (c?: RGB) => (c ? Math.max(0, Math.min(1, 1 - (c[0] + c[1] + c[2]) / 0.9)) : 0.6);
const hueOf = (c?: RGB) => (c && Math.max(...c) - Math.min(...c) > 0.15 ? c : undefined);
const sizeOf = (o: LegacyOpts) => Math.min(Math.max(o.scale ?? 1, 0.05), 20);
const isFlameTint = (c?: RGB) => !!c && !(c[0] > 0.8 && c[1] > 0.3 && c[1] < 0.55 && c[2] < 0.2);

export function legacySpec(kind: 'fire' | 'smoke', at: V3 | (() => V3 | null), o: LegacyOpts): FireSpec {
  const k = sizeOf(o), r = o.radius ?? 0.45 * k, d = Math.max(0.1, r * 2);
  const spec: FireSpec = {
    fuel: kind === 'fire' && isFlameTint(o.rgb) ? 'flare' : 'trash',
    pose: typeof at === 'function' ? (p) => { const q = at(); if (!q) return false; p.x = q.x; p.y = q.y; p.z = q.z; p.yaw = 0; return true; } : { x: at.x, y: at.y, z: at.z, yaw: 0 },
    patches: [{ at: { x: 0, y: 0, z: 0 }, width: d, length: d, height: (k / Math.sqrt(d)) * (o.rooted ? 0.8 : 1) }],
    floor: o.floor, velocity: o.velocity, linger: o.linger,
  };
  if (kind === 'fire') {
    if (isFlameTint(o.rgb)) spec.tint = o.rgb;
    spec.smoke = 0.3;
    spec.heat = Math.max(0.3, Math.min(1, (o.rate ?? 36) / 36));
    spec.height = Math.max(1, Math.min(1.3, Math.sqrt((o.rate ?? 36) / 36)));
  } else {
    spec.heat = 0; spec.smoke = Math.min(1.2, 0.8 * (o.alpha ?? 1) * ((o.rate ?? 12) / 12)); spec.soot = sootOf(o.rgb);
    spec.tint = hueOf(o.rgb);
    spec.patches = [{ at: { x: 0, y: 0, z: 0 }, width: d, length: d, ...(o.dir ? { out: o.dir } : {}) }];
  }
  if (o.steam) { spec.steam = 1; spec.smoke = 0; }
  return { ...spec, ...o.fire };
}

export interface LegacyStream { kind: string; at: V3 | (() => V3 | null); o: LegacyOpts; rate: number; strength: number; dead: boolean }

export class LegacyStreams {
  private fires = new Map<LegacyStream, { fire: Fire; heat: number; smoke: number; scale: number }>();

  sync(s: FireService, list: readonly LegacyStream[]) {
    for (const [e, f] of this.fires) if (e.dead || !f.fire.burning) { f.fire.stop(); this.fires.delete(e); }
    for (const e of list) {
      if (e.dead || (e.kind !== 'fire' && e.kind !== 'smoke')) continue;
      let f = this.fires.get(e);
      if (!f) {
        const spec = legacySpec(e.kind, e.at, { ...e.o, rate: e.rate });
        this.fires.set(e, (f = { fire: s.burn(spec), heat: spec.heat ?? 1, smoke: spec.smoke ?? 1, scale: sizeOf(e.o) }));
      }
      const k = Math.max(0, e.strength);
      f.fire.heat = Math.min(1, f.heat * k);
      f.fire.spec.height = (e.o.fire?.height ?? (e.kind === 'fire' ? Math.max(1, Math.min(1.3, Math.sqrt(e.rate / 36))) : 1)) * Math.max(1, Math.min(1.6, k));
      f.fire.spec.linger = e.o.linger;
      f.fire.smoke = Math.min(1.5, f.smoke * k);
      if (e.o.dir && e.kind === 'smoke' && e.o.velocity) {
        f.fire.clear = Math.max(0, Math.min(1, (1 - (e.o.alpha ?? 1)) * 4));
        f.fire.spec.lean = e.o.dir;
      }
      const r = sizeOf(e.o) / f.scale;
      if (Math.abs(r - 1) > 0.05 && !e.o.fire?.patches) {
        f.scale = sizeOf(e.o);
        f.fire.reshape(legacySpec(e.kind, e.at, e.o).patches!);
      }
    }
  }
  clear() { this.fires.clear(); }
}

export function legacyBurst(s: FireService, kind: 'fire' | 'smoke', at: V3, o: LegacyOpts) {
  const k = sizeOf(o), radius = o.radius ?? 0.9 * k, n = o.count === undefined ? 1 : Math.max(0.2, Math.min(2, o.count / (kind === 'fire' ? 16 : 12)));
  if (kind === 'fire') s.burst(at, { radius, dir: o.dir, velocity: o.velocity, tint: isFlameTint(o.rgb) ? o.rgb : undefined, density: n, floor: o.floor, fuel: o.fire?.fuel ?? 'fuel' });
  else s.smoke(at, { radius, dir: o.dir, velocity: o.velocity, soot: o.fire?.soot ?? sootOf(o.rgb), tint: o.fire?.tint ?? hueOf(o.rgb), steam: o.fire?.steam, density: (o.alpha ?? 1) * Math.sqrt(n) * (o.fire?.smoke ?? 1), linger: o.fire?.linger ?? o.linger, floor: o.floor });
}
