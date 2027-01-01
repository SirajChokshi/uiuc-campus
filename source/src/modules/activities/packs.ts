import type { QuestWorld } from './play-world/api.ts';
import type { XZ } from '../../core/data.ts';
import type { Interaction } from '../../core/interactions.ts';
import type { Ctx, GameEvents } from '../../core/types.ts';
import type { IndoorGuide, IndoorShop, IndoorTarget, Medal, Objective, Reputation } from './api.ts';
import type { HudService, Marker, MenuItem } from '../hud/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../vehicles/api.ts';
import type { Markers } from './fx.ts';
import type { Icon } from './icons.ts';
import { COLORS, type Activity, type Kind, type Plan, type PlannerCtx, type Ritual, type Step } from './plan.ts';
import { rngFrom, type Shop, type Sites } from './sites.ts';
import type { Economy } from './store.ts';

export interface PackWorld {
  sites: Sites;
  pc: PlannerCtx;
  existing: readonly Activity[];
  big: boolean;
  ctx?: Ctx;
}

export interface PackKind {
  color: string;
  icon: Icon;
  fits?(v: VehicleKind): boolean;
}

export interface PackActivity {
  id: string;
  kind: string;
  name: string;
  description: string;
  at: XZ;
  reward: number;
  plan(from: XZ, attempt: number, rng: () => number): Plan | null;
  start?: 'marker' | 'anywhere';
  available?(host: PackHost): boolean;
  meet?: boolean;
  suggest?: number | false;
}

export interface Pack {
  kinds?: Record<string, PackKind>;
  build?(world: PackWorld): PackActivity[];
  patch?(list: Activity[], world: PackWorld): void;
  setup?(host: PackHost): void;
  update?(dt: number, host: PackHost): void;
  app?: PackApp;
  shop?(shops: Shop[], host: PackHost): MenuItem[];
  indoors?(host: PackHost, link: CounterLink): IndoorCounters | null;
}

export interface CounterLink {
  label(shops: Shop[]): string;
  open(shops: Shop[]): void;
  rite(): Ritual | undefined;
  perform(r: Ritual): void;
  step(): Step | undefined;
  color(): string;

}
export interface IndoorCounters {
  enter(shops: Shop[]): (() => void) | null;
  placed(): boolean;
  describe(step: Step, o: Objective): void;
  guided?(): IndoorGuide | null;
  listed?(): readonly IndoorShop[];
  leadTo?(to: IndoorTarget | null): boolean;
  canLead?(): boolean;
  draw(fx: Markers): void;
}

export interface PackApp {
  label: string | ((host: PackHost) => string);
  detail?: string | ((host: PackHost) => string);
  available?(host: PackHost): boolean;
  open(host: PackHost): void;
}

export const definePack = (p: Pack) => p;

export const packKinds = new Map<string, PackKind>();
export const leanings = new Map<string, number | false>();

export function installPacks(packs: readonly Pack[], list: Activity[], sites: Sites, pc: PlannerCtx, ctx?: Ctx) {
  const b = sites.data.manifest.bounds, big = (b.maxX - b.minX) * (b.maxZ - b.minZ) > 4e6;
  const world: PackWorld = { sites, pc, existing: list, big, ctx };
  for (const pack of packs) {
    try {
      for (const [k, v] of Object.entries(pack.kinds ?? {})) packKinds.set(k, v);
      pack.patch?.(list, world);
      for (const a of pack.build?.(world) ?? []) {
        const sample = a.plan(a.at, -1, rngFrom(a.id));
        if (!sample?.steps.length || list.some((o) => o.id === a.id)) continue;
        const anywhere = a.start === 'anywhere';
        const plan: Activity['plan'] = (from, n, rng) => {
          try {
            const p = a.plan(from, n, rng);
            if (p && (!p.steps.length || !p.steps[0])) return null;
            return p && a.meet ? { ...p, script: { ...p.script, meet: true } } : p;
          } catch (e) { console.warn(`[activities] ${a.id}`, e); return null; }
        };
        list.push({ id: a.id, kind: a.kind as Kind, name: a.name, description: a.description, color: packKinds.get(a.kind)?.color ?? COLORS[a.kind as Kind] ?? '#8fd14f',
          timed: !!sample.time || sample.steps.some((s) => s.time), at: anywhere ? sites.spawn : sites.claim(a.at, 14), reward: Math.round(a.reward), done: false, plan,
          dynamic: anywhere, ...(anywhere ? { themed: true } : {}), pack: true, available: a.available });
        if (a.suggest !== undefined) leanings.set(a.id, a.suggest);
      }
    } catch (e) { console.error('[activities] pack', e); }
  }
}

export interface PackHost {
  ctx: Ctx;
  sites: Sites;
  eco: Economy;
  readonly hud: HudService;
  readonly here: XZ;
  readonly car: Vehicle | null;
  readonly indoors: boolean;
  readonly hour: number;
  readonly active: Activity | null;
  readonly activities: readonly Activity[];
  ground(p: XZ, dy?: number): { x: number; y: number; z: number };
  completions(id: string): number;
  say(who: string, text: string): void;
  hush(): void;
  start(id: string, travel?: boolean): void;
  readonly reputation: Reputation;
  medal(id: string): Medal | undefined;
  addReputation(points: number, reason: string): void;
}

export interface Gauge { name: string;   value: number }
export interface GaugePanel { title: string; gauges: Gauge[];   aside?: string; line?: string; note?: string }

export interface Session extends PackHost {
  readonly activity: Activity;
  readonly plan: Plan;
  readonly step: Step;
  readonly color: string;
  readonly icon: Icon;
  readonly ride: Vehicle | null;
  readonly elapsed: number;
  readonly stepTime: number;
  readonly along: number;
  time: number | undefined;
  bonus: number;
  note: string;
  score: number | undefined;
  award: Medal | null | undefined;
  rep: number | undefined;
  gauges: GaugePanel | null;
  readonly retried: boolean;
  data: Record<string, any>;
  readonly live: boolean;

  fail(why: string): void;
  win(): void;
  goto(index: number): void;
  cleanup(fn: () => void): void;
  cleanupStep(fn: () => void): void;
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void): void;
  prompt(i: Interaction): () => void;
  marker(m: Marker): () => void;
  spawn(kind: VehicleKind, at: XZ, yaw: number, opts?: SpawnOpts): Vehicle | null;
  hold(v: Vehicle): void;
  teleport(at: XZ, yaw?: number, y?: number): Promise<void>;
}

export interface StepScript {
  enter?(s: Session): void;
  tick?(s: Session, dt: number): boolean | void;
  draw?(s: Session, fx: Markers): void;
  hide?(): boolean;
  indoors?: boolean;
  exit?(s: Session): void;
}

export interface PlanScript {
  skate?: boolean | string;
  stage?(w: QuestWorld, h: PackHost, ahead: boolean, plan: Plan): void;
  begin?(s: Session): void;
  tick?(s: Session, dt: number): void;
  draw?(s: Session, fx: Markers): void;
  enter?(s: Session): void;
  meet?: boolean;
  end?(s: Session, success: boolean): void;
  police?: boolean;
  traffic?: number;
  crowd?: number;
  fragile?: boolean;
  countdown?: number;
  timeout?: string;
  retry?: boolean;
  fastTravel?: boolean;
  holdsTravel?: boolean;
  par?: number;
}
