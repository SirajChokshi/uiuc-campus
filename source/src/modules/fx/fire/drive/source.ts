import type { V3 } from '../../../../core/physics.ts';
import type { Fire, FirePatch, FirePose, FireService, FireSpec } from '../api.ts';
import { flameHeight } from '../core.ts';
import type { FireWorld, LiveFire } from '../layer.ts';
import { driveKind, driveOwner, type DriveKind } from './owners.ts';

const LEASE = 0.15;
const IDLE: Record<DriveKind, number> = { exhaust: 2.5, tyres: 3, boost: 0.1 };

const MOST: Record<DriveKind, number> = { exhaust: 4, tyres: 3, boost: 1 };
const live = new WeakMap<FireService, Record<DriveKind, Set<DriveSource>>>();
const byOwner = new WeakMap<object, DriveSource>();

function ledger(s: FireService) {
  let l = live.get(s);
  if (!l) live.set(s, (l = { exhaust: new Set(), tyres: new Set(), boost: new Set() }));
  return l;
}

export const clamp01 = (v: number) => (v > 0 ? (v < 1 ? v : 1) : 0);

export class DriveSource {
  fire: Fire | null = null;
  readonly spec: FireSpec;
  readonly vel: V3 = { x: 0, y: 0, z: 0 };
  readonly patches: FirePatch[];
  readonly each: number[];
  heat = 0; smoke = 0; steam = 0; soot = 0;
  private kind: DriveKind;
  private service: FireService | null = null;
  private idle = 0;
  private mine = false;

  constructor(kind: DriveKind, spec: Omit<FireSpec, 'owner' | 'patches'>, patches: FirePatch[]) {
    this.kind = kind;
    this.patches = patches;
    this.each = patches.map(() => 0);
    const owner = driveOwner(kind);
    byOwner.set(owner, this);
    this.spec = { ...spec, owner, patches, lease: LEASE, heat: 0, smoke: 0, spread: 1, embers: 0, priority: -10 };
  }

  get burning() { return !!this.fire?.burning; }

  hold(s: FireService, mine: boolean) {
    this.mine = mine;
    if (this.service !== s) { this.end(true); this.service = s; }
    const peak = this.peak(), smoke = this.smoke * peak;
    for (let i = 0; i < this.patches.length; i++) this.patches[i].smoke = this.each[i] / peak;
    if (!this.burning) {
      const set = ledger(s)[this.kind];
      for (const o of set) if (!o.burning) set.delete(o);
      if (set.size >= MOST[this.kind]) {
        let drop: DriveSource | undefined;
        for (const o of set) if (!o.mine && (mine || o.idle > 0)) { drop = o; break; }
        if (!drop) return false;
        drop.end();
      }
      set.add(this);
      this.spec.heat = this.heat; this.spec.smoke = smoke; this.spec.steam = this.steam; this.spec.soot = this.soot;
      this.spec.priority = this.kind === 'boost' ? -1 : mine ? -8 : -10;
      this.fire = s.burn(this.spec);
    }
    this.idle = 0;
    const f = this.fire!;
    f.heat = this.heat; f.smoke = smoke; f.steam = this.steam; f.soot = this.soot;
    f.snap?.();
    f.keep();
    return true;
  }

  rest(dt: number) {
    if (!this.burning) return;
    this.heat = this.smoke = this.steam = 0;
    this.each.fill(0);
    this.fire!.heat = this.fire!.smoke = this.fire!.steam = 0;
    this.fire!.snap?.();
    this.idle += dt;
    if (this.idle > IDLE[this.kind]) this.end(true); else this.fire!.keep();
  }

  end(now = false) {
    if (!this.fire || !this.service) return;
    this.heat = this.smoke = this.steam = 0;
    this.fire.snap?.();
    this.fire.stop(now);
    ledger(this.service)[this.kind].delete(this);
    this.fire = null;
    this.idle = 0;
  }

  private peak() {
    let m = 1e-3;
    for (let i = 0; i < this.each.length; i++) if (this.each[i] > m) m = this.each[i];
    return m;
  }

  apply(f: LiveFire) {
    const heat = this.heat, smoke = this.smoke;
    this.fire?.snap?.();
    let top = 0;
    for (let i = 0; i < f.patches.length; i++) {
      const q = f.patches[i], k = this.each[i] ?? 0;
      q.caught = 1;
      q.heat = heat * k;
      q.smoke = smoke * k;
      q.height = flameHeight(q.spec, f.look.height * (this.spec.height ?? 1), q.heat) * (this.kind === 'boost' ? 0.5 + 0.5 * q.heat : 1);
      if (q.height > top) top = q.height;
    }
    f.height = top;
    f.prewarm = false;
  }
}

export function realFires(s: FireService) {
  const fires = (s as FireService & { world?: FireWorld }).world?.fires;
  let n = 0;
  if (fires) for (let i = 0; i < fires.length; i++) if (!fires[i].ending && !driveKind(fires[i].spec)) n++;
  return n;
}

export function applySources(fires: readonly LiveFire[]) {
  for (let i = 0; i < fires.length; i++) {
    const f = fires[i];
    if (!driveKind(f.spec)) continue;
    const o = byOwner.get(f.spec.owner!);
    if (!o) continue;
    if (f.ending || o.fire?.id !== f.id) { (f as LiveFire & { snap?(): void }).snap?.(); silence(f); } else o.apply(f);
  }
}

function silence(f: LiveFire) {
  for (const q of f.patches) q.heat = q.smoke = q.height = 0;
  f.height = 0;
}

export function clearSources(s: FireService) {
  live.delete(s);
}

export function place(p: FirePose, x: number, y: number, z: number, yaw: number) {
  p.x = x; p.y = y; p.z = z; p.yaw = yaw; p.axes = undefined;
  return true;
}
