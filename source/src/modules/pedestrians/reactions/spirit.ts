import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { pick } from '../util.ts';
import { hitAt } from './anims.ts';
import { calm, far, type Crowd } from './crowd.ts';
import { bark } from './lines.ts';
import { mindOf, type Act } from './mind.ts';

export type Invite = 'chant' | 'highFive' | 'photo';

const INVITES: Record<Invite, { prompt: string; call: 'chant' | 'goodNews' | 'photoAsk'; thanks: 'chantBack' | 'glad' | 'photoThanks'; wait: Anim; mine: Anim; why: string }> = {
  chant: { prompt: 'Answer "I-N-I!"', call: 'chant', thanks: 'chantBack', wait: 'cheer_pump', mine: 'cheer', why: 'School spirit' },
  highFive: { prompt: 'High five', call: 'goodNews', thanks: 'glad', wait: 'wave', mine: 'high_five', why: 'Sharing good news' },
  photo: { prompt: 'Take their photo', call: 'photoAsk', thanks: 'photoThanks', wait: 'wave', mine: 'film', why: 'Helping visitors' },
};

export const REACH: Record<Invite, number> = { chant: 9, highFive: 4.5, photo: 7.5 };

interface Offer { a: Agent; act: Act; kind: Invite; mates: Agent[] }

export function hasChant(c: Crowd) {
  const list = c.host.data.flavor;
  return Array.isArray(list) && list.some((q) => /(^|[:/])ill-ini$/.test(String(q?.id)));
}

export class Spirit {
  private c: Crowd;
  private offer: Offer | null = null;
  next = 25;
  private t = 0;
  private last: Invite | null = null;
  private asked = new WeakSet<Agent>();
  readonly chant: boolean;

  constructor(c: Crowd) {
    this.c = c;
    this.chant = hasChant(c);
  }
  reset() { this.offer = null; }

  get open() {
    const o = this.offer;
    return o && o.a.alive && o.a.mind?.act === o.act && o.a.reaction === 'invite' && !o.act.phase ? { a: o.a, kind: o.kind, prompt: INVITES[o.kind].prompt } : null;
  }

  private idle() { const c = this.c; return c.f.onFoot && !c.f.inside && !c.sim.wanted && !c.talk.partner && !c.trouble.scenes.length && c.now - c.trouble.lastShock > 30; }

  update(dt: number) {
    const o = this.offer;
    if (o && (!o.a.alive || o.a.reaction !== 'invite')) this.offer = null;
    if ((this.t -= dt) > 0) return;
    this.t = 0.5;
    const c = this.c;
    if (this.offer || !c.out.invite || !this.idle() || Math.hypot(c.f.vx, c.f.vz) > 5 || c.sim.demand.weather < 0.8) return;
    if ((this.next -= 0.5) > 0) return;
    this.next = 3;
    if (!c.out.invite()) return;
    const kinds = (['highFive', 'photo', ...(this.chant ? (['chant'] as const) : [])] as Invite[]).filter((k) => k !== this.last);
    const kind = this.chant && !this.last ? 'chant' : pick(c.rng, kinds);
    if ([kind, ...kinds].some((k) => this.seek(k)) || this.seek('highFive')) this.next = c.r(70, 120);
  }

  private seek(kind: Invite) {
    const c = this.c, f = c.f;
    for (const a of c.people(f.x, f.z, kind === 'chant' ? 8.5 : 7)) {
      const d = far(a.position, f.x, f.z);
      if (d < 1.8 || (a.position.x - f.x) * f.fx + (a.position.z - f.z) * f.fz < d * 0.5) continue;
      if (this.invite(a, kind)) return true;
    }
    return false;
  }

  private mates(a: Agent) {
    return this.c.people(a.position.x, a.position.z, 2.6, a.position.y).filter((b) => b !== a && this.c.free(b) && (b.state === 'walk' || b.state === 'chat' || b.state === 'idle') && ((a.group && b.group === a.group) || (a.spot && b.spot === a.spot))).slice(0, 2);
  }

  invite(a: Agent, kind: Invite) {
    const c = this.c, k = INVITES[kind];
    if (!c.free(a) || (a.state !== 'walk' && a.state !== 'chat' && a.state !== 'idle') || a.goal || a.jogger || a.mind?.errand || a.spot?.anchor || a.spot?.custom || this.asked.has(a)) return false;
    if (kind !== 'photo' && a.look.outfit !== 'student' && a.ch !== 'campus' && a.ch !== 'leisure' && a.ch !== 'sport' && a.ch !== 'night') return false;
    if (c.sim.obs.crossesWall(a.position.x, a.position.z, c.f.x, c.f.z)) return false;
    const mates = kind === 'highFive' ? [] : this.mates(a);
    if ((kind === 'photo' && !mates.length) || (kind === 'highFive' && (a.group || !c.mobile(a)))) return false;
    const act = c.start(a, 'invite', 8, k.wait);
    if (!act) return false;
    this.asked.add(a);
    for (const b of mates) c.start(b, 'invite', 8, kind === 'chant' ? k.wait : 'idle', { other: a });
    this.offer = { a, act, kind, mates };
    this.last = kind;
    if (kind === 'chant') c.flash(act, 'cheer', 2.5);
    c.say(a, bark(c.rng, k.call), 'greet', true);
    return true;
  }

  accept() {
    const o = this.offer, c = this.c;
    if (!o || !this.open) return;
    const k = INVITES[o.kind], a = o.a, act = o.act, p = a.position;
    c.next(act, o.kind === 'highFive' ? 3 : 3.4, 'idle');
    for (const b of o.mates) if (b.mind?.act?.other === a) b.mind.act.len = b.mind.act.t + act.len;
    mindOf(a).talked++;
    const pay = () => c.out.thank?.(k.why);
    switch (o.kind) {
      case 'chant':
        c.out.gesture?.(a, k.mine, 1.6);
        c.after(0.4, a, () => {
          if (a.mind?.act !== act) return;
          act.pose = 'cheer_jump';
          c.say(a, k.thanks, 'greet', true);
          this.rally(a.position.x, a.position.z, 12, 6, ['cheer_jump', 'cheer_pump', 'clap'], null);
          c.out.sound?.(a, 'cheer');
          pay();
        });
        return;
      case 'highFive': {
        const dx = p.x - c.f.x, dz = p.z - c.f.z, d = Math.hypot(dx, dz) || 1;
        if (d > 1.3) c.walk(a, act, { x: c.f.x + (dx / d) * 0.8, z: c.f.z + (dz / d) * 0.8 }, 2.6);
        act.flag = true;
        return;
      }
      case 'photo':
        c.out.gesture?.(a, k.mine, 1.8);
        [a, ...o.mates].forEach((b, i) => { const m = b.mind?.act; if (m?.kind === 'invite') m.pose = i % 2 ? 'cheer' : 'wave'; });
        c.after(1.2, a, () => c.out.sound?.(null, 'shutter'));
        c.after(1.9, a, () => { if (a.mind?.act === act) { c.say(a, k.thanks, 'greet', true); pay(); } });
        return;
      default: { const never: never = o.kind; void never; }
    }
  }

  tick(a: Agent, act: Act) {
    const c = this.c, o = this.offer;
    if (act.kind === 'cheer') { if (act.t > act.len) c.end(a); return; }
    if (act.other) {
      if (act.other.mind?.act?.kind !== 'invite' || act.t > act.len + 1) c.end(a);
      return;
    }
    if (!o || o.a !== a) return c.end(a);
    const done = () => {
      this.offer = null;
      for (const b of [...o.mates, a]) if (b.mind?.act?.kind === 'invite') c.end(b);
    };
    if (!act.phase) {
      if (act.t > act.len || !this.idle() || far(a.position, c.f.x, c.f.z) > 13) {
        if (this.idle() && o.kind === 'chant') this.answer(a);
        else if (this.idle() && a.dist < 8) c.say(a, 'noWorries', 'greet');
        done();
      } else if (o.kind === 'highFive') this.nearer(a, act);
      return;
    }
    if (act.flag) {
      if (far(a.position, c.f.x, c.f.z) < 1.5 || (!act.go && act.t > 0.1) || act.t > 2.5) {
        act.go = null; act.flag = false; act.t = 0; act.len = 2.2;
        if (far(a.position, c.f.x, c.f.z) > 2.5) return done();
        c.out.gesture?.(a, 'high_five', 0.9);
        c.flash(act, 'high_five');
        act.pose = 'cheer_pump';
        c.after(hitAt('high_five', 0.35), a, () => c.out.sound?.(a, 'clap'));
        c.after(0.6, a, () => { c.say(a, 'glad', 'greet', true); c.out.thank?.(INVITES.highFive.why); });
      } else if (act.check <= 0) {
        act.check = 0.3;
        const dx = a.position.x - c.f.x, dz = a.position.z - c.f.z, d = Math.hypot(dx, dz) || 1;
        c.walk(a, act, { x: c.f.x + (dx / d) * 0.8, z: c.f.z + (dz / d) * 0.8 }, 2.8);
      }
      return;
    }
    if (act.t > act.len) done();
  }

  private nearer(a: Agent, act: Act) {
    const c = this.c, dx = a.position.x - c.f.x, dz = a.position.z - c.f.z, d = Math.hypot(dx, dz) || 1;
    if (act.check > 0 || d < 3.4) return;
    act.check = 0.6;
    const x = c.f.x + (dx / d) * 3, z = c.f.z + (dz / d) * 3;
    if (c.clear(a, x, z)) c.walk(a, act, { x, z }, 2);
  }

  private answer(a: Agent) {
    const c = this.c, b = c.people(a.position.x, a.position.z, 14, a.position.y).find((q) => q !== a && c.free(q) && q.state !== 'sit' && q.ch !== 'work');
    if (!b || !c.start(b, 'cheer', 2, 'cheer', { look: a.position })) return;
    c.say(b, 'I-N-I!', 'greet');
  }

  private rally(x: number, z: number, r: number, max: number, poses: readonly Anim[], line: 'bravo' | 'goOn' | null) {
    const c = this.c;
    let n = 0;
    for (const a of c.people(x, z, r).sort((p, q) => far(p.position, x, z) - far(q.position, x, z))) {
      if (n >= max) break;
      if (!calm(a.state)) continue;
      c.gaze(a, c.f, 3);
      const k = a.reaction;
      if (k === 'invite' && a.mind?.act?.other) { a.mind.act.pose = poses[0]; n++; continue; }
      if (!c.free(a) || a.state === 'sit' || a.state === 'wait' || a.jogger || a.mind?.rider === 'on' || mindOf(a).social < 0.2) continue;
      const pose = pick(c.rng, poses), first = n === 0;
      n++;
      c.after(c.r(0.05, 0.45), a, () => {
        if (!c.free(a) || !c.start(a, 'cheer', c.r(2.2, 3.4), pose)) return;
        if (first && line) c.say(a, line, 'greet');
      });
    }
    return n;
  }

  applaud() {
    const c = this.c;
    if (c.f.inside || c.sim.wanted) return;
    c.after(1, null, () => { if (this.rally(c.f.x, c.f.z, 20, Math.round(8 * c.budget), ['clap', 'clap', 'cheer', 'cheer_pump'], 'bravo') > 2) c.out.sound?.(null, 'applause'); });
  }

  cheerOn() {
    const c = this.c, f = c.f;
    if (f.inside || c.sim.wanted || !c.every('cheerOn', 6)) return;
    this.rally(f.x + f.vx * 1.5, f.z + f.vz * 1.5, 14, 4, ['cheer', 'clap', 'cheer_pump'], 'goOn');
  }
}
