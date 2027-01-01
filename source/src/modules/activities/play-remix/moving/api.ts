import { planAllowedVariant, plannedAllowed } from '../../peaceful-missions/jobs/variants.ts';
import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { FxKind } from '../../../fx/api.ts';
import type { Markers } from '../../fx.ts';
import type { Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import type { Rng, Roads, Stop } from '../../packs/jobs/roads.ts';
import type { CargoKind } from '../../packs/jobs/rules.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { PilotHint } from '../job.ts';


export type Setting = 'home' | 'library' | 'lab' | 'arts' | 'sports' | 'food' | 'shop' | 'green' | 'hall';

export interface Needs {
    maxSpeed?: number;
    minSpeed?: number;
    fade?: number;
    rate?: number;
    fragile?: number;
    loose?: number;
    tip?: string;
}

export interface Cargo extends CargoKind {
    short: string;
    size: 1 | 2 | 3;
    look: Look;
    tags: string[];
  needs: Needs;
    from?: Setting[]; to?: Setting[];
    knock: [string, string];
    puff: [FxKind, string];
}

export interface Part { prop: string; at?: [number, number, number]; k?: number; yaw?: number;   stretch?: [number, number, number] }
export type Look = string | Part[];

export const BED = 3;


export interface PlanCtx {
  roads: Roads;
    from: XZ;
    came: XZ;
    home: XZ;
    near: number; far: number;
  level: number;
    step: number;
  rng: Rng;
    avoid: XZ[];
    rough: boolean;
    variant?: string;
  before: readonly Round[];
}

export interface Drop {
  to: Stop;
    label: string;
    bonus?: number;
    tip?: number;
  color?: string;
    time?: number;
}

export interface Item {
  cargo: Cargo;
    name: string; look: Appearance;
  from: Stop; to: Stop;
    leg: number;
    due?: number;
  dueAboard?: boolean;
    late?: 'sour' | 'lose';
    optional?: boolean;
    group?: string;
    rides?: boolean;
    bonus?: number; tip?: number;
    tipAbove?: number;
    also?: Drop[];
    needs?: Needs;
    ask?: string; line?: string; happy?: string; glum?: string;
    hidden?: boolean;
  color?: string;
}

export interface Round<D = unknown> {
  kind: string; variant: string;
    title: string;
    pitch: string;
  items: Item[];
    time: number;
    par: number;
    bed?: number;
    end?: Stop;
    data: D;
}

export interface Dressing {
  things?: { look: Look; at: XZ; yaw?: number; k?: number;   r?: number; tall?: number;   road?: boolean }[];
  folk?: { at: XZ; face: XZ; look?: Appearance; anim?: Anim; or?: Anim }[];
    drops?: Stop[];
}

export type Slot = 'open' | 'mid' | 'finale';

export interface KindDef<D = any> {
    id: string;
    slots: Slot[];
  variants?: readonly string[];
    minLevel?: number;
    cargo?: Cargo[]; share?: boolean;
  plan(c: PlanCtx): Round<D> | null;
    dress?(r: Round<D>, roads: Roads, low: boolean): Dressing;
    patches?: boolean;
  play?(h: Host, r: Round<D>): Live;
  trial?(r: Round<D>, level: number): Trial[];
}
export const kind = <D>(d: KindDef<D>) => {
  const k = d as KindDef<unknown>;
  const plan = k.plan.bind(k), play = k.play?.bind(k);
  return {
    ...k,
    plan: (c: PlanCtx) => planAllowedVariant('jobs-moving', k.id, k.variants ?? [], c.variant, (variant) => plan(variant === c.variant ? c : { ...c, variant })),
    ...(play ? { play: (h: Host, r: Round) => (plannedAllowed('jobs-moving', r) ? play(h, r) : {}) } : {}),
  };
};

export interface Trial {
  name: string;
    time: number;
    condition: number;
    bonus: number;
    tip?: number;
}


export type ItemState = 'hidden' | 'waiting' | 'aboard' | 'done' | 'lost' | 'gone';

export interface Piece {
  readonly item: Item; readonly cargo: Cargo; readonly needs: Needs;
  readonly state: ItemState;
    readonly condition: number;
    readonly to: Stop;
    readonly due: number | undefined;
  readonly late: boolean;
    readonly aboard: number;
    readonly model: THREE.Object3D | undefined;
    readonly giver: Figure | null; readonly taker: Figure | null;
    readonly lean: number;
}

export interface Motion {
    speed: number;
    accel: number; lateral: number;
    rough: number;
    lean: number;
  braced: boolean;
    driven: number;
}

export interface Mark {
  at: XZ; label: string;
    r?: number;
    how?: 'pass' | 'stop';
  color?: string; icon?: Icon;
    gate?: { yaw: number; width: number };
    lead?: string;
    pilot?: boolean;
  hit(m: Mark): void;
}

export interface Way { path: Path; color: string; width?: number }

export interface SpillOpts {
    prop?: string;
  label?: string;
    worth?: number;
    at?: XZ;
    drift?: XZ;
    life?: number;
    chase?: boolean;
  line?: string;
  got?(): void; missed?(): void;
}
export interface Spill { readonly p: XZ; readonly age: number; readonly live: boolean }

export interface Act { label: string; run(): void;   pilot?: boolean }

export interface Host {
  readonly sh: Shift<unknown>;
  readonly roads: Roads; readonly level: number; readonly rng: Rng;
  readonly here: XZ; readonly motion: Motion;
  readonly pieces: readonly Piece[];
    readonly t: number; readonly left: number;
    readonly room: number;
    readonly busy: boolean;
    readonly style: string;

  hurt(p: Piece, amount: number, why?: string): void;
    jolt(k: number): void;
    credit(k: number, why?: string): void;
    tip(share: number, why: string, note?: string): void;
  addTime(sec: number): void;
    chose(what: string): void;

    offer(i: Item | Piece): Piece;
    withdraw(p: Piece): void;
    lose(p: Piece, why: string): void;
    redirect(p: Piece, to: Stop): void;
    alsoTo(p: Piece, d: Drop): () => void;
  setDue(p: Piece, sec: number | undefined): void;
  setNeeds(p: Piece, n: Needs): void;
    lock(p: Piece, on: boolean): void;
  load(p: Piece): void; deliver(p: Piece): void;

  mark(m: Mark): () => void;
  way(w: Way): () => void;
  spill(p: Piece, o?: SpillOpts): Spill;
  readonly spills: readonly Spill[];
    put(prop: Look, at: XZ, yaw?: number, k?: number): THREE.Object3D;
    stands?(o: THREE.Object3D): boolean;
    readonly staged?: boolean;
    cleanup(fn: () => void): void;
    finish(): void;
}

export interface Live {
  begin?(): void;
  tick?(dt: number): void;
    refuse?(p: Piece): string | undefined;
  loaded?(p: Piece): void;
    delivered?(p: Piece, d?: Drop): void;
  late?(p: Piece): void;
  lost?(p: Piece): void;
  crashed?(force: number): void;
    strain?(p: Piece): number;
    goal?(): { text: string; at?: XZ } | undefined;
    hint?(): string | undefined;
    bars?(): Bar[];
    act?(): Act | undefined;
    pilot?(): PilotHint | undefined;
    prefer?(): Piece | undefined;
    aim?(p: Piece): Drop | undefined;
    patches?: boolean;
  paint?(fx: Markers): void;
    score?(base: number): number;
    over?(): boolean | undefined;
    probe?(): void;
  end?(): void;
}
