import type { Character } from '../../characters/api.ts';
import { keptLook, resolved } from '../people-pdata9/persona.ts';
import type { Agent } from '../agent.ts';
import type { Sim } from '../sim.ts';

interface Handle { crowd: number | null; full: Character | null; fought?: number }
interface Inside {
  handle(a: Agent): Handle;
  toFull(a: Agent, h: Handle): void;
  fromFull(h: Handle, ...rest: unknown[]): void;
  toCrowd(a: Agent, h: Handle): void;
  fromCrowd(h: Handle): void;
  release(a: Agent): void;
  handOver(a: Agent, b: Agent): void;
  refresh(): void;
  live: Set<Agent>;
}
interface Loan { c: Character; h: Handle; a: Agent; owner: () => boolean; trail: () => boolean; undo: () => void }

export class Lent {
  private v: Inside;
  private sim: Sim;
  private loans = new Map<Handle, Loan>();
  private drawing = false;

  constructor(view: object, sim: Sim) {
    const v = (this.v = view as Inside);
    this.sim = sim;
    const fromFull = v.fromFull.bind(v), toCrowd = v.toCrowd.bind(v), release = v.release.bind(v), handOver = v.handOver.bind(v);
    v.fromFull = (h, ...rest) => { if (!this.loans.has(h)) fromFull(h, ...rest); };
    v.toCrowd = (a, h) => { if (!this.loans.has(h)) toCrowd(a, h); };
    v.release = (a) => {
      const h = a.view as Handle | null, l = h ? this.loans.get(h) : undefined;
      if (!l) { release(a); return; }
      if (a.alive) return;
      this.back(a);
    };
    v.handOver = (a, b) => {
      const h = a.view as Handle | null;
      if (h && this.loans.has(h)) this.own(a);
      handOver(a, b);
    };
  }

  static fits(view: object) {
    const v = view as Partial<Inside>;
    return typeof v.handle === 'function' && typeof v.toFull === 'function' && typeof v.fromFull === 'function' && typeof v.toCrowd === 'function' && v.live instanceof Set;
  }

  give(a: Agent, c: Character, owner: () => boolean, trail: () => boolean) {
    const h = this.v.handle(a);
    if (h.crowd !== null) this.v.fromCrowd(h);
    if (h.full) this.v.fromFull(h);
    h.full = c; h.fought = this.sim.time;
    keptLook(a); resolved(a, c);
    const update = c.update, play = c.play, own = Object.hasOwn(c, 'update'), ownPlay = Object.hasOwn(c, 'play');
    let on = true;
    const wrapped = (dt: number) => { if (!(on && this.drawing && (owner() || trail()))) update.call(c, dt); };
    const played: Character['play'] = (anim, speed) => { if (!(on && this.drawing && trail())) play.call(c, anim, speed); };
    c.update = wrapped; c.play = played;
    const undo = () => {
      on = false;
      if (c.update === wrapped) { if (own) c.update = update; else delete (c as { update?: unknown }).update; }
      if (c.play === played) { if (ownPlay) c.play = play; else delete (c as { play?: unknown }).play; }
    };
    this.loans.set(h, { c, h, a, owner, trail, undo });
    c.object.visible = true;
    c.play(a.anim, a.speed);
  }

  draw(fn: () => void) {
    let kept: { c: Character; p: Character['object']['position']; q: Character['object']['quaternion'] }[] | null = null;
    for (const l of this.loans.values()) if (l.trail()) (kept ??= []).push({ c: l.c, p: l.c.object.position.clone(), q: l.c.object.quaternion.clone() });
    this.drawing = true;
    try { fn(); } finally { this.drawing = false; }
    if (kept) for (const k of kept) { k.c.object.position.copy(k.p); k.c.object.quaternion.copy(k.q); }
    for (const l of this.loans.values()) l.c.object.visible = true;
  }

  has(a: Agent) { const h = a.view as Handle | null; return !!h && this.loans.has(h); }

  back(a: Agent) {
    const h = a.view as Handle | null, l = h ? this.loans.get(h) : undefined;
    if (!h || !l) return;
    this.loans.delete(h);
    l.undo();
    l.c.lookAt?.(null);
    h.full = null; a.view = null;
    this.v.live.delete(a);
  }

  own(a: Agent) {
    if (!this.has(a)) return null;
    this.back(a);
    const h = this.v.handle(a);
    h.fought = this.sim.time;
    this.v.toFull(a, h);
    if (!h.full) { this.v.toCrowd(a, h); return null; }
    h.full.object.position.set(a.position.x, a.position.y, a.position.z);
    h.full.object.rotation.y = a.yaw;
    return h.full;
  }
}
