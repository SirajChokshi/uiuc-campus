import type * as THREE from 'three/webgpu';
import { partEncounter } from '../../companions/encounters.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { depart } from '../../nplay/exeunt.ts';
import type { Kerb } from '../../packs/encounters/layout.ts';
import { Stage, xz, type Person } from '../../packs/encounters/stage.ts';
import type { PackHost } from '../../packs.ts';
import { questWorld, type QuestSet, type QuestWorld } from '../index.ts';
import { track, unseen } from './early.ts';

export type Fate = 'waiting' | 'fixed' | 'left';

const PREFIX = 'stranded:';
const SAME = 25;

export const keyFor = (k: Pick<Kerb, 'park'>) => `${PREFIX}${Math.round(k.park[0])},${Math.round(k.park[1])}`;

export const passable = (k: Pick<Kerb, 'road'>) => k.road.width >= (k.road.oneway ? 7 : 9);

export class Scene<B extends { k: Kerb }> {
  readonly st: Stage;
  readonly key: string;
  readonly b: B;
  set!: QuestSet;
  car: Vehicle | null = null;
  driver: Person | null = null;
  signs: THREE.Object3D[] = [];
  fate: Fate = 'waiting';
  memo: Record<string, any> = {};
  onRest: (fate: Fate) => void = () => {};
  live = false;
  reused = false;
  layout = '';
  early = false;
  private forgone = false;
  get rested() { return this.age; }
  forgo() { this.early = false; this.forgone = true; this.fate = 'left'; this.st.hush(); }
  private w: QuestWorld;
  private gone: THREE.Object3D[] = [];
  private leaving = new Set<Person>();
  private age = 0;
  private look = 0;
  private linger = 0;

  constructor(host: PackHost, b: B) {
    this.b = b; this.key = keyFor(b.k); this.w = questWorld(host.ctx);
    this.st = new Stage(host);
  }

  get alive() { return !this.st.gone && (!this.car || this.st.alive(this.car)); }
  get open() {
    const d = this.driver;
    return this.fate === 'waiting' && !this.live && this.alive && !!this.car && dist(xz(this.car), this.b.k.park) < 4
      && !!d && this.st.people.includes(d) && !d.hidden && !d.actor?.vehicle && !this.leaving.has(d);
  }

  tidy() { this.gone.push(...this.signs.splice(0)); }

  discard(o: THREE.Object3D | null) { if (o?.parent) this.gone.push(o); }

  sendOff(p: Person | null, delay = 0) {
    partEncounter(p);
    if (!p || this.leaving.has(p)) return;
    this.leaving.add(p);
    this.st.after(delay, () => {
      if (!this.st.people.includes(p)) return;
      if (p.actor) {
        const a = p.actor;
        p.actor = null; p.stop();
        this.st.people = this.st.people.filter((q) => q !== p);
        this.leaving.delete(p);
        this.w.letGo(a);
        return;
      }
      depart(this.st, p, Math.random);
    });
  }

  hold(set: QuestSet) {
    this.reused = !!this.car; this.early = false;
    this.set = set; this.live = true; this.age = 0; this.linger = 0;
    set.root.add(this.st.root);
    set.data.scene = this;
  }

  rest(linger = 0) {
    if (!this.live) return;
    this.live = false; this.age = 0; this.linger = linger;
    this.onRest(this.fate);
  }

  idle(dt: number) {
    if (this.live || this.st.gone) return;
    this.age += dt;
    if (this.age < 30 || this.leaving.size || (this.st.people.length && dist(this.st.host.here, this.b.k.park) < 80)) this.st.update(dt);
    if ((this.look -= dt) > 0) return;
    this.look = 0.5;
    if (this.forgone) { if (unseen(this)) this.drop(); return; }
    if (this.gone.length) this.gone = this.gone.filter((o) => { if (this.w.seen([o.position.x, o.position.z], 1)) return true; o.removeFromParent(); return false; });
    for (const p of this.leaving) {
      if (!this.st.people.includes(p)) { this.leaving.delete(p); continue; }
      if (!this.w.seen(p.pos, 1)) { this.leaving.delete(p); this.st.drop(p); }
      else if (!p.moving && this.age > this.linger) depart(this.st, p, Math.random);
    }
    const v = this.car;
    if (v && this.fate !== 'waiting' && this.age > this.linger && (this.fate === 'fixed' || !passable(this.b.k)) && !this.w.seen(xz(v), 3)
      && !this.st.people.some((p) => p.actor?.vehicle !== v && this.w.seen(p.pos, 1))) this.drop();
  }

  drop() {
    if (this.st.gone) return;
    for (const v of this.st.cars) if (this.st.alive(v)) this.st.ctx.services.traffic?.release(v);
    this.st.clear();
  }
}

const sceneOf = <B extends { k: Kerb }>(s: QuestSet) => (s.key.startsWith(PREFIX) ? (s.get<Scene<B>>('scene') ?? undefined) : undefined);

export function waitingNear<B extends { k: Kerb }>(ctx: Ctx, at: XZ, r: number, fits: (b: B) => boolean): B | null {
  let best: B | null = null, low = r;
  for (const s of questWorld(ctx).sets) {
    const sc = sceneOf<B>(s);
    if (!sc?.open || sc.early || !fits(sc.b)) continue;
    const d = dist(sc.b.k.park, at);
    if (d < low) { low = d; best = sc.b; }
  }
  return best;
}

export const occupied = (ctx: Ctx, at: XZ) => questWorld(ctx).sets.some((s) => { const sc = sceneOf(s); return !!sc?.alive && dist(sc.b.k.park, at) < SAME; });

export function standing<B extends { k: Kerb }>(ctx: Ctx, b: B): Scene<B> | undefined {
  const s = questWorld(ctx).find(keyFor(b.k)), sc = s && sceneOf<B>(s);
  return sc && sc.b === b && sc.open ? sc : undefined;
}

function take<B extends { k: Kerb }>(ctx: Ctx, b: B, layout: string, make: () => Scene<B>) {
  const set = questWorld(ctx).take({ key: keyFor(b.k), area: { at: b.k.park, r: 12 }, layout, own: true });
  const sc = set.keep<Scene<B>>('scene', {
    build: make,
    reuse: (old) => old.b === b && old.open,
    alive: (s) => s.alive,
    drop: (s) => s.drop(),
    idle: (s, dt) => s.idle(dt),
    at: b.k.park, size: 4, blocks: false,
  });
  set.clear({ parked: true }, { at: b.k.park, r: 10 });
  return { set, sc };
}

export function keepScene<B extends { k: Kerb }>(shell: Stage, b: B, layout: string, linger: () => number = () => 12): Scene<B> {
  const { set, sc } = take(shell.ctx, b, layout, () => new Scene(shell.host, b));
  sc.hold(set);
  sc.layout = layout;
  track(shell, sc);
  (shell as Stage & { kept?: Stage }).kept = sc.st;
  shell.update = (dt) => sc.st.update(dt);
  const clear = shell.clear.bind(shell);
  shell.clear = () => {
    if (shell.gone) return;
    sc.rest(linger());
    if (sc.set.held) sc.set.done(sc.fate !== 'waiting');
    clear();
  };
  return sc;
}

export function claim<B extends { k: Kerb }>(sc: Scene<B>) { sc.set = take(sc.st.ctx, sc.b, sc.layout, () => sc).set; }
