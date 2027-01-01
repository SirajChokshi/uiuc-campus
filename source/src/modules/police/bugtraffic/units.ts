import { newOfficer, settle } from '../people-cops/persona.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BodyInfo, GiveWay, SpawnOpts, Vehicle, VehicleKind } from '../../vehicles/api.ts';
import type { Driver, DriveGoal } from '../driver.ts';

export type Role = 'patrol' | 'interceptor' | 'heavy';

export interface Spec { kind: VehicleKind; color: string; like: RegExp; avoid: RegExp; pace: number; accel: number; grip: number; crew: number; damage: number;   plant: number; line: string; toast: string }

export const SPECS: Record<Exclude<Role, 'patrol'>, Spec> = {
  interceptor: { kind: 'sports', color: '#15171c', like: /coupe|muscle|sporty/, avoid: /convertible|roadster|open|retro|classic/, pace: 1.15, accel: 1.3, grip: 1.12, crew: 1, damage: 1.2, plant: 0,
    line: 'Interceptor unit rolling. Nobody outruns this one.', toast: 'A police interceptor has joined the chase' },
  heavy: { kind: 'van', color: '#1b2233', like: /fullsize|passenger|twelve/, avoid: /compact|small|minivan/, pace: 0.9, accel: 0.75, grip: 0.85, crew: 3, damage: 0.4, plant: 14,
    line: 'Response van is on the way with a full squad.', toast: 'A heavy police response van is coming' },
};

export const QUOTA: Record<Exclude<Role, 'patrol'>, number[]> = { interceptor: [0, 0, 0, 1, 1, 2], heavy: [0, 0, 0, 0, 1, 1] };

export function pickModel(list: readonly BodyInfo[], s: Spec): string | undefined {
  const ok = list.filter((m) => !m.tags.some((t) => s.avoid.test(t)));
  const score = (m: BodyInfo) => m.tags.filter((t) => s.like.test(t)).length;
  return [...ok].sort((a, b) => score(b) - score(a))[0]?.id ?? list[0]?.id;
}

export function nextRole(level: number, out: Role[], cap: number): Role {
  if (level < 3 || !out.length) return 'patrol';
  const n = (r: Role) => out.filter((o) => o === r).length;
  if (out.length - n('patrol') >= Math.max(1, cap - 2)) return 'patrol';
  if (n('heavy') < QUOTA.heavy[level] && (n('interceptor') || out.length >= 2)) return 'heavy';
  if (n('interceptor') < QUOTA.interceptor[level]) return 'interceptor';
  return 'patrol';
}

interface Unit { v: Vehicle; d: Driver; mode: string; crew: number; flank: boolean }
export interface UnitHost { readonly level: number; cars: Unit[]; q: { cars: number }; say(who: string, text: string, force?: boolean): void }

const roles = new WeakMap<object, Role>();

export function tuneUnit(c: { v: object; d: Driver; flank?: boolean }, g: DriveGoal) {
  const r = roles.get(c.v);
  if (!r || r === 'patrol') return;
  const s = SPECS[r];
  g.speed *= s.pace;
  if (g.accel) g.accel *= s.accel;
  if (g.grip) { g.grip *= s.grip; c.d.bite = Math.max(15, g.grip * 1.2); }
  c.flank = r === 'interceptor';
}

export class Units {
  private ctx: Ctx;
  private h: UnitHost;
  private models = new Map<Role, string | undefined>();
  private told = new Set<Role>();
  private dress: (v: Vehicle, r: Exclude<Role, 'patrol'>) => void;
  readonly flash: () => void;

  constructor(ctx: Ctx, h: UnitHost, dress: (v: Vehicle, r: Exclude<Role, 'patrol'>) => void, flash: () => void = () => {}) {
    this.ctx = ctx; this.h = h; this.dress = dress; this.flash = flash;
    ctx.events.on('police:level', ({ level }) => {
      if (!level) this.told.clear();
      else if (level >= 2) for (const r of ['interceptor', 'heavy'] as const) this.model(r);
    });
  }

  role(v: Vehicle): Role { return roles.get(v) ?? 'patrol'; }

  private model(r: Exclude<Role, 'patrol'>) {
    if (!this.models.has(r)) {
      const V = this.ctx.services.vehicles, s = SPECS[r], id = pickModel(V.models?.(s.kind) ?? [], s);
      this.models.set(r, id);
      if (id) void V.loadModel?.(s.kind, id)?.catch(() => false);
    }
    return this.models.get(r);
  }

  spawn(mode: string, x: number, z: number, yaw: number, o: SpawnOpts): Vehicle {
    const S = this.ctx.services, V = S.vehicles;
    const out = this.h.cars.filter((c) => c.mode === 'chase' || c.mode === 'search' || c.mode === 'parked').map((c) => this.role(c.v));
    const r = mode === 'chase' && S.player?.mode !== 'foot' ? nextRole(this.h.level, out, this.h.q.cars) : 'patrol';
    if (r === 'patrol') return V.spawn('police', x, z, yaw, o);
    const s = SPECS[r], v = V.spawn(s.kind, x, z, yaw, { ...o, color: s.color, modelId: this.model(r) });
    roles.set(v, r);
    if (S.characters) S.characters.setDriver?.(v, settle(S.characters, newOfficer(S.characters, v.id * 7919)));
    V.setDamageRules?.(v, { scale: s.damage });
    V.setLocked?.(v, true, { hidden: true });
    this.dress(v, r);
    return v;
  }

  fit(c: Unit) {
    const r = this.role(c.v);
    if (r === 'patrol') return;
    const s = SPECS[r];
    c.crew = s.crew;
    const give = c.v.giveWay;
    if (give && s.plant) c.v.giveWay = ((hit) => hit.jolt >= s.plant && give(hit)) satisfies GiveWay;
    if (!this.told.has(r)) { this.told.add(r); this.ctx.services.hud?.toast(s.toast, 3); this.h.say('Dispatch', s.line, true); }
  }
}
