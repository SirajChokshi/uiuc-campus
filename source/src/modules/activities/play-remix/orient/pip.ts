import { addCompanion } from '../../companions/api.ts';
import { stopActor, tails } from '../../free-roam/actors.ts';
import { mayFollow } from '../../free-roam/follow-rules.ts';
import type { Outing, Person } from '../../packs/explore/outing.ts';
import { over } from '../../peaceful-missions/over.ts';
import { PIP } from './lines.ts';

type Fn = (...a: any[]) => any;
export const PIP_ROLE = 'running buddy';
export const PIP_ASK = {
  hello: 'Pip would love to run along and copy your map. Invite Pip, or find the flags on your own!',
  again: 'Pip’s back. Invite Pip along, or find the flags on your own!',
  ask: 'Can I come? I forgot my map again!',
  how: 'Invite Pip to run along, or find the flags on your own.',
  wait: 'Okay! I’ll wait right here.',
  won: 'Pip cheered you on from a distance. Well run!',
};

const permits = new WeakMap<object, () => boolean>();
function permit(o: object | null | undefined, may: () => boolean) {
  if (!o) return;
  const had = permits.has(o);
  permits.set(o, may);
  if (had) return;
  for (const k of ['follow', 'lead']) if (typeof (o as Record<string, unknown>)[k] === 'function') over<Fn>(o, k, (f) => (...a) => {
    if (permits.get(o)?.()) return f()?.apply(o, a);
    return undefined;
  });
}

export function pipWaits(a: object) {
  permit(a, () => false);
  stopActor(a);
}

export class PipChoice {
  private pip: Person;
  private o: Outing;
  private on: () => boolean;
  private body: Person['actor'];
  private invited = false;
  private ended = false;
  private untag: () => void;
  private offEnd: () => void;
  private may = () => this.invited && this.live;

  constructor(o: Outing, pip: Person, on: () => boolean) {
    this.o = o; this.pip = pip; this.on = on; this.body = pip.actor;
    permit(pip, this.may);
    permit(this.body, this.may);
    stopActor(this.body);
    this.untag = addCompanion(this, {
      name: PIP.name, role: PIP_ROLE,
      at: () => (this.live && !pip.gone ? { x: pip.at[0], y: pip.y, z: pip.at[1] } : null),
      with: () => this.may() && (pip as unknown as { mode: string }).mode === 'follow',
    });
    this.offEnd = o.ctx.events?.on?.('activity:end', () => this.end()) ?? (() => {});
    for (const k of ['close', 'linger']) over<Fn>(o, k, (f) => (...a) => { this.end(); return f()?.apply(o, a); });
  }

  get live() { return !this.ended && this.o.s.live && !this.o.kept && this.on() && mayFollow(); }
  get along() { return this.may(); }

  invite() { if (this.live) this.invited = true; return this.invited; }
  wait() { this.invited = false; this.halt(); }
  end() {
    if (this.ended) return;
    this.ended = true; this.invited = false;
    this.halt();
    this.untag();
    this.offEnd();
  }
  tend() {
    if (!this.live) { this.end(); return; }
    if (this.pip.actor && this.pip.actor !== this.body) { this.body = this.pip.actor; permit(this.body, this.may); }
    if (this.invited) return;
    if ((this.pip as unknown as { mode: string }).mode === 'follow') this.pip.stand();
    stopActor(this.body);
  }
  private halt() {
    if (!this.pip.gone) { if (Object.hasOwn(this.pip, 'stand')) delete (this.pip as Partial<Person>).stand; this.pip.stand(); }
    if (this.body && permits.get(this.body) === this.may && tails(this.body)) stopActor(this.body);
  }
}
