
import * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import type { Ctx } from '../../../core/types.ts';
import { carry, type Screen } from './inwalk-blend-screen.ts';

interface Keeper {
  grab(draw?: () => void): boolean | void;
  over(o: { share?: number; move?: THREE.Matrix4; alone?: boolean; middle?: number; hold?: boolean }): boolean | void;
  warm?(): Promise<unknown>;
  free(): void;
}
interface Keeping { readonly usable: boolean; keep(): Keeper }
interface Hold { readonly ready: Promise<boolean>; readonly left?: number; hurry(): void; targets?(on: boolean): Promise<boolean> | void; release(): void }
interface Door {
  readonly usable: boolean; readonly why?: string | null;
  prepare?(o: { hurry?: boolean; targets?: boolean }): Hold;
  keep?(): Keeper;
}
interface Step { readonly usable?: boolean; readonly walls?: unknown; hold?(o: { hurry?: boolean; targets?: boolean }): Hold }
interface Hooks { __door?: Door; __doorgen?: Keeping; __instep?: Step }
const hooks = globalThis as Hooks;

const door = () => { const d = hooks.__door; return d && (d.usable || d.why === 'starting') ? d : undefined; };
const keeping = (): (() => Keeper) | null => {
  const g = hooks.__doorgen, d = hooks.__door;
  if (g) return g.usable ? () => g.keep() : null;
  return d?.usable && d.keep ? () => d.keep!() : null;
};

export const apart = (ctx: Ctx) => !!(ctx.services.env as { movers?: unknown } | undefined)?.movers || !!hooks.__doorgen;

export const wallsApart = () => hooks.__instep?.walls;

export class KeptApart implements Screen {
  private cam: THREE.PerspectiveCamera;
  private k: Keeper | null = null;
  private seen = new THREE.Matrix4(); private moved = new THREE.Matrix4(); private by = new THREE.Matrix4(); private move = new THREE.Matrix4();
  constructor(cam: THREE.PerspectiveCamera) { this.cam = cam; }

  private get keeper() {
    if (!this.k) { const make = keeping(); if (make) { this.k = make(); void this.k.warm?.()?.catch?.(() => {}); } }
    return this.k;
  }
  keep(draw: () => void) {
    const k = this.keeper;
    if (!k) { draw(); return false; }
    if (k.grab(draw) === false) return false;
    this.cam.updateMatrixWorld();
    this.seen.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse);
    this.moved.copy(this.seen);
    return true;
  }
  slide(x: number, z: number, y = 0) { this.moved.multiplyMatrices(this.seen, this.by.makeTranslation(-x, -y, -z)); }
  shift(m: THREE.Matrix4) { this.seen.multiply(this.by.copy(m).invert()); this.moved.copy(this.seen); }
  lift(y: number) { this.seen.multiply(this.by.makeTranslation(0, -y, 0)); this.moved.multiply(this.by); }
  over(share: number, depth: number, alone = false) {
    this.cam.updateMatrixWorld();
    return !!this.k && this.k.over({ share, move: carry(this.move, this.cam, this.moved, depth), alone, middle: 0.5, hold: alone }) !== false;
  }
  warm() { void this.keeper; }
  free() { this.k?.free(); }
}

export function missingIn(renderer: object, roots: readonly THREE.Object3D[]) {
  const p = pacingOf(renderer);
  if (!p) return 0;
  let n = 0;
  for (const r of roots) r.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && p.waited(o)) n++; });
  return n;
}

const TARGETS = 2.5;
const STAYS = 5, AWAY = 16;

export class Claim {
  private make: ((o: { hurry?: boolean; targets?: boolean }) => Hold) | null = null;
  private hold: Hold | null = null;
  private more: Hold | null = null;
  private up = false; private full = false; private wants = false; private hurried = false; private turn = 0;

  constructor(hurry = false) {
    const d = door(), s = hooks.__instep;
    if (d?.prepare) this.make = (o) => d.prepare!(o);
    else if (s?.usable && s.hold) this.make = (o) => s.hold!(o);
    if (!this.make) return;
    this.hurried = hurry;
    try { this.hold = this.make({ hurry, targets: false }); } catch (e) { console.warn('[inwalk] indoor renderer', e); this.make = null; return; }
    void Promise.resolve(this.hold.ready).then((ok) => { this.up = true; if (!ok) this.release(); }, () => this.release());
    if (hurry) this.near(0);
  }
  get on() { return !!this.hold; }

  near(eta: number) {
    const h = this.hold;
    if (!h || this.wants || eta > TARGETS) return;
    this.wants = true;
    let p: Promise<boolean> | void;
    if (h.targets) p = h.targets(true) ?? h.ready;
    else { this.more = this.make!({ hurry: this.hurried, targets: true }); p = this.more.ready; }
    const turn = ++this.turn, end = () => { if (turn === this.turn) this.full = true; };
    void Promise.resolve(p).then(end, end);
  }
  off(t: number, d: number) {
    const h = this.hold;
    if (!h || !this.wants || (t <= STAYS && d <= AWAY)) return;
    this.wants = this.full = this.hurried = false; this.turn++;
    if (h.targets) void Promise.resolve(h.targets(false)).catch(() => {});
    else { this.more?.release(); this.more = null; }
  }
  hurry() {
    if (!this.hold) return;
    this.hurried = true;
    this.near(0);
    this.hold.hurry(); this.more?.hurry();
  }
  get pending() { return !!this.hold && (!this.up || (this.wants && !this.full)); }
  get left() { return this.pending ? Math.max(this.hold!.left ?? 0, this.more?.left ?? 0) : 0; }

  release() {
    const h = this.hold, m = this.more;
    this.hold = this.more = null;
    m?.release(); h?.release();
  }
}
