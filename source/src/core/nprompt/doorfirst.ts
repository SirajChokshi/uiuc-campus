import type { Interaction } from '../interactions.ts';
import { blocked } from '../peaceful-keys/block.ts';
import type { V3 } from '../physics.ts';

type XZ = readonly [number, number];
type Judge = { reaches?(from: V3, to: V3, o?: object, key?: object): boolean };
type Aimed = Interaction & { reach?: { face?: XZ } | false };

export interface HomeUse { kind: string; item: Interaction; at: V3; target: XZ }

export interface Doorstep {
  yaw(): number | null;
  outdoors(): boolean;
  home(): readonly HomeUse[] | null;
  add(i: Interaction): unknown;
}

const GIVE = -0.1, FIRST = 0.1;
const NEAR = 2.6, AHEAD = 0.6, SLACK = 0.2;
const SIDE = 1.1;

const offers = new WeakMap<Interaction, () => XZ>();
export function optional<T extends Interaction>(i: T, at: () => XZ): T { offers.set(i, at); return i; }

const label = (i: Interaction) => (typeof i.label === 'function' ? i.label() : i.label);
const pos = (i: Interaction) => (typeof i.at === 'function' ? i.at() : i.at!);
const gap = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
const within = (i: Interaction, me: V3) => {
  if (i.at) { const p = pos(i); if (gap(p, me) > (i.radius ?? 2.5) || Math.abs(p.y - me.y) > 2.5) return false; }
  return (!i.enabled || i.enabled()) && !blocked(i);
};
const open = (judge: Judge, me: V3, i: Aimed) => !i.at || i.reach === false || !judge.reaches || judge.reaches(me, pos(i), i.reach, i);

export class DoorFirst {
  private who: Doorstep;
  private moved = new Map<Interaction, number>();
  private held: Interaction | null = null;
  private spare: Interaction | null = null;
  private lent = false;

  constructor(who: Doorstep) { this.who = who; }

  private rank(i: Interaction, to: number) { this.moved.set(i, i.priority ?? 0); i.priority = to; }
  private base(i: Interaction) { return this.moved.get(i) ?? i.priority ?? 0; }

  arrange(items: Iterable<Interaction>, me: V3, judge: Judge) {
    for (const [i, r] of this.moved) i.priority = r;
    this.moved.clear();
    this.spare = null;
    const yaw = this.who.yaw();
    let held: Interaction | null = null;
    if (yaw !== null) {
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const face = (x: number, z: number) => { const dx = x - me.x, dz = z - me.z, n = Math.hypot(dx, dz); return n < 1e-3 ? 1 : (dx * fx + dz * fz) / n; };
      const home = this.who.home();
      if (home) held = this.atHome(home, me, fx, fz, face, judge);
      else if (this.who.outdoors()) held = this.outside(items, me, fx, fz, face, judge);
    }
    this.held = held;
  }

  private outside(items: Iterable<Interaction>, me: V3, fx: number, fz: number, face: (x: number, z: number) => number, judge: Judge) {
    let door: Aimed | null = null, best = -Infinity;
    const giving: Interaction[] = [];
    for (const i of items as Iterable<Aimed>) {
      if (i.action && i.action !== 'interact') continue;
      const r = i.priority ?? 0;
      if (r === 0) {
        if (typeof i.label !== 'string' || !i.at || typeof i.at === 'function' || Math.abs(i.at.x - me.x) > 3.5 || Math.abs(i.at.z - me.z) > 3.5 || !i.label.startsWith('Enter ')) continue;
        const slack = i === this.held ? SLACK : 0, d = gap(i.at, me);
        if (d > NEAR + slack) continue;
        const out = i.reach && i.reach.face, f = out && d < 1 ? Math.max(face(i.at.x, i.at.z), -(fx * out[0] + fz * out[1])) : face(i.at.x, i.at.z);
        if (f < AHEAD - slack || f - d * 0.1 <= best || !within(i, me) || !open(judge, me, i)) continue;
        door = i; best = f - d * 0.1;
      } else if (r > 0 && r <= 3 && (offers.has(i) || (r === 2 && typeof i.at === 'function' && typeof i.label === 'function')) && within(i, me)) {
        if (offers.has(i) || /^(Start|Replay): /.test(label(i))) giving.push(i);
      }
    }
    if (!door || !giving.length) return null;
    const at = pos(door), d = gap(at, me);
    let gave = false;
    for (const i of giving) {
      const o = offers.get(i)?.() ?? [pos(i).x, pos(i).z], n = Math.hypot(o[0] - me.x, o[1] - me.z);
      if (n < d && face(o[0], o[1]) > AHEAD) continue;
      this.rank(i, GIVE); gave = true;
    }
    return gave ? door : null;
  }

  private atHome(uses: readonly HomeUse[], me: V3, fx: number, fz: number, face: (x: number, z: number) => number, judge: Judge) {
    const door = uses.find((u) => u.kind === 'door');
    if (!door || !within(door.item, me) || !open(judge, me, door.item)) return null;
    const slack = door.item === this.held ? SLACK : 0, [tx, tz] = door.target;
    const ux = door.at.x - tx, uz = door.at.z - tz, n = Math.hypot(ux, uz);
    if (n < 0.1) return null;
    const px = me.x - tx, pz = me.z - tz, ahead = (px * ux + pz * uz) / n, side = Math.abs(pz * ux - px * uz) / n;
    const f = face(tx, tz), into = -(fx * ux + fz * uz) / n;
    if (ahead < 0 || side > SIDE + slack || f < AHEAD - slack || into < 0.5 - slack) return null;

    let won: HomeUse | null = null, low = Infinity;
    for (const u of uses) {
      const d = gap(u.at, me);
      if (d < low && within(u.item, me) && open(judge, me, u.item)) { low = d; won = u; }
    }
    if (won && won !== door && !beside(won, door) && face(won.target[0], won.target[1]) > f - 0.15) return null;
    this.rank(door.item, this.base(door.item) + FIRST);
    const lamp = uses.find((u) => u.kind === 'lights' && beside(u, door) && within(u.item, me) && open(judge, me, u.item));
    this.spare = lamp?.item ?? null;
    if (this.spare && !this.lent) {
      const at = { x: 0, y: 0, z: 0 };
      this.lent = true;
      this.who.add({
        label: () => (this.spare ? label(this.spare) : ''), at: () => Object.assign(at, this.spare ? pos(this.spare) : at), radius: 3, action: 'vehicle', priority: 2,
        enabled: () => !!this.spare && !blocked(this.spare), run: () => { if (this.spare && !blocked(this.spare)) this.spare.run(); },
      });
    }
    return door.item;
  }
}

const beside = (u: HomeUse, door: HomeUse) => (u.kind === 'lights' || u.kind === 'travel') && Math.hypot(u.target[0] - door.target[0], u.target[1] - door.target[1]) < 1.5;
