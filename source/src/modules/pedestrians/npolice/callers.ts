import { refused } from '../../police/peaceful-cops/seal.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Callers, CallState, PhoneCall } from '../../police/api.ts';
import type { Agent } from '../agent.ts';
import type { Ped } from '../api.ts';
import { calm, far } from '../reactions/crowd.ts';
import { mindOf, type Act } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';

const BUSY = new Set(['fight', 'intervene', 'shove', 'talk', 'rise']);
const STILL = new Set<Anim>(['sit', 'sit_ground', 'drive', 'ride', 'ride_stand', 'down']);
const drawn = (a: Agent) => (a.view as { full?: Character | null } | null)?.full ?? null;
const real = (p: Ped | undefined): p is Agent => typeof (p as Agent | undefined)?.alive === 'boolean';
const floored = (a: Agent) => a.state === 'hit' || a.state === 'down' || a.anim === 'down' || a.anim === 'hit' || a.anim === 'get_up';

export function callers(sim: Sim): Callers {
  const c = sim.crowd;
  const inRoad = (a: Agent) => !!sim.net.roadAt(a.position.x, a.position.z, 0.3, false);
  return {
    present(p) {
      if (!real(p) || !p.alive) return false;
      const n = p.npc;
      if (!n) return !c.f.inside;
      return !n.opts.invulnerable && !n.actor?.hidden && n.indoor === !!c.f.inside && p.look.outfit !== 'police';
    },
    cost(p) {
      if (!real(p) || !p.alive) return Infinity;
      if (p.npc) return p.npc.actor ? 30 : STILL.has(p.npc.anim) ? 12 : 6;
      const k = p.reaction;
      if (k === 'report') return -20;
      if (floored(p) || (k && BUSY.has(k)) || p.mind?.rider) return 40;
      const near = far(p.position, c.f.x, c.f.z) < 4 ? 8 : 0;
      return near + (p.state === 'sit' || p.state === 'cross' ? 10 : 0) + (inRoad(p) ? 10 : 0) + (p.state === 'flee' || p.state === 'cower' ? 4 : 0);
    },
    open(p, seconds, line) { return real(p) && p.alive ? new Call(sim, p, seconds, line) : null; },
  };
}

class Call implements PhoneCall {
  private sim: Sim;
  private a: Agent;
  private left: number;
  private line: string;
  private act: Act | null = null;
  private body: Character | null = null;
  private steady = 0;
  private rose = false;

  constructor(sim: Sim, a: Agent, seconds: number, line: string) { this.sim = sim; this.a = a; this.left = seconds; this.line = line; }

  keep(dt: number): CallState {
    const a = this.a, c = this.sim.crowd;
    if (!a.alive) { this.body = null; return 'gone'; }
    if (floored(a)) { this.rose = true; this.steady = 0; this.act = null; this.unlayer(); return 'wait'; }
    this.steady += dt;
    if (this.rose && this.steady < 1.3) return 'wait';
    if (a.npc) this.show(a);
    else if (!(this.act && a.mind?.act === this.act && a.state === this.act.show)) {
      this.act = null;
      const k = a.reaction;
      if (a.state === 'dodge' || k === 'rise') return 'wait';
      if (k && BUSY.has(k)) { this.unlayer(); return 'wait'; }
      if (a.state === 'sit' || a.state === 'cross' || a.mind?.rider || !this.take()) this.layer();
      else this.unlayer();
    }
    if (this.act) this.act.len = Math.max(this.act.len, this.act.t + 1);
    if (this.line) {
      const text = this.line; this.line = '';
      if (c.out.shout && far(a.position, c.f.x, c.f.z) < 30) { a.lastSaid = this.sim.time; c.floor(a, 2.6); c.host.quiet(4); c.out.shout(a, text, 'annoyed'); }
      else this.sim.say(a, text, 'annoyed');
    }
    this.left = Math.max(0.5, this.left - dt);
    return 'on';
  }

  private take() {
    const a = this.a, c = this.sim.crowd, p = a.position, f = c.f;
    const up = a.state === 'flee' || a.state === 'cower';
    if (!up && !calm(a.state)) return false;
    const was = a.state;
    if (up) { a.state = 'walk'; a.goal = null; }
    const act = c.start(a, 'report', this.left + 2, 'phone_call', { show: 'phone' });
    if (!act) { a.state = was; return false; }
    if (up) { act.loose = act.moved = true; if (!a.edge?.deck) a.edge = null; }
    act.scene = { id: -1, x: p.x, z: p.z, until: Infinity };
    act.n = 1;
    mindOf(a).panic = 0;
    this.act = act;
    const d = far(p, f.x, f.z);
    if (this.sim.net.roadAt(p.x, p.z, 0.3, false)) {
      const h = this.sim.net.nearest(p.x, p.z, 14, (e) => e.kind !== 'crossing' && !e.deck && !e.through);
      if (h && c.clear(a, h.x, h.z, true)) c.walk(a, act, { x: h.x, z: h.z }, 3.2);
    } else if (d < 3) c.retreat(a, act, f.x, f.z, 2.4, 2.8);
    return true;
  }

  private show(a: Agent) {
    const n = a.npc!;
    if (n.actor || STILL.has(n.anim)) { this.layer(); return; }
    n.react = 0.5; n.reactAnim = 'phone_call';
  }

  private layer() {
    const b = drawn(this.a);
    if (b === this.body) return;
    this.body = b;
    b?.oneShot?.('phone_call', { upper: true, seconds: this.left + 2 });
  }
  private unlayer() {
    if (this.body && this.body === drawn(this.a)) this.body.oneShot?.(null);
    this.body = null;
  }

  end(linger = 0) {
    const a = this.a, act = this.act;
    this.act = null;
    if (!a.alive) return;
    if (act && a.mind?.act === act) { if (linger > 0) act.len = act.t + linger; else this.sim.crowd.end(a); }
    else if (a.npc && a.npc.reactAnim === 'phone_call' && a.npc.react > 0) a.npc.react = Math.max(0.01, linger);
    if (this.body && this.body === drawn(a)) this.body.oneShot?.(linger > 0 ? 'phone_call' : null, { upper: true, seconds: linger });
    this.body = null;
  }
}

export function offerCallers(ctx: Ctx, sim: Sim) {
  if (refused('offerCallers')) return;
  const all = callers(sim);
  ctx.events.on('police:callers', (e) => { e.callers = all; });
}
