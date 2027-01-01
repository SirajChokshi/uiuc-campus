import type { XZ } from '../../../../core/data.ts';
import type {} from '../../../pedestrians/njack/witness.ts';
import type { Ped } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Callers, PhoneCall } from '../../api.ts';
import { suspectGender } from '../../people-cops/persona.ts';
import { pronouns } from '../../people-cops/words.ts';
import { dist } from '../../nav.ts';
import type { Chase, ChaseMark } from '../../pursuit/api.ts';
import { LEAK, leakOf } from './rules.ts';

const SAID = ['Police? That driver you were chasing just switched cars!', 'Hello? I think I saw the {person} you are after get into another car.', 'Hi, the one the cops were after just took a different car.'];
const ROBBED = ['Police? A {person} just drove off in my car!', 'My car! Somebody call the police!'];
const PATIENCE = 6;

export interface Call { ped: Ped | null; line: PhoneCall | null; at: XZ; t: number; waited: number; leak: number; driver: boolean; seek: number; mark: ChaseMark }

export class Eyes {
  private c: Chase;
  private crowd: Callers | null = null;
  private forced: { at: XZ; t: number; seen: Ped[]; loud: boolean } | null = null;
  call: Call | null = null;
  private n = 0;

  constructor(c: Chase) {
    this.c = c;
    c.ctx.events.on('vehicle:breakin', (e) => { this.forced = { at: [e.at.x, e.at.z], t: c.ctx.time, seen: e.seen, loud: e.loud }; });
  }

  private get callers() {
    if (!this.crowd) { const ask: { callers?: Callers } = {}; this.c.ctx.events.emit('police:callers', ask); this.crowd = ask.callers ?? null; }
    return this.crowd;
  }

  private able(p: Ped) { return p.state !== 'hit' && p.state !== 'down' && (!this.callers || this.callers.present(p)); }

  around(x: number, y: number, z: number, most = 6): Ped[] {
    const S = this.c.ctx.services, reach = LEAK.reach * (1 - 0.3 * (S.env?.night ?? 0)), out: Ped[] = [];
    const near = S.pedestrians?.near(x, z, reach) ?? [];
    if (!near.length) return out;
    const far = (p: Ped) => dist(p.position.x, p.position.z, x, z);
    for (const p of near.slice().sort((a, b) => far(a) - far(b))) {
      if (out.length >= most) break;
      const q = p.position;
      if (Math.abs(q.y - y) < 4 && this.able(p) && this.c.h.obs.sees(q.x, q.z, x, z)) out.push(p);
    }
    return out;
  }

  watch(v: Vehicle, driver: boolean): Call | null {
    this.drop();
    const { x, y, z } = v.position, f = this.forced;
    this.forced = null;
    const broke = f && this.c.ctx.time - f.t < 8 && dist(f.at[0], f.at[1], x, z) < 8 ? f : null;
    let seen = this.around(x, y, z);
    if (broke) seen = [...new Set([...broke.seen.filter((p) => this.able(p)), ...seen])];
    const leak = leakOf(seen.length, driver, !!broke?.loud || v.indicator === 'hazard');
    if (!leak) return null;
    const at: XZ = [x, z];
    const call: Call = this.call = { ped: null, line: null, at, t: 0, waited: 0, leak, driver, seek: driver ? 2.5 : 0, mark: { kind: 'tip', at, label: 'Witness calling it in' } };
    if (!driver) this.dial(call, this.pick(seen));
    return call;
  }

  private pick(seen: Ped[]) {
    const C = this.callers;
    if (!C) return seen[0] ?? null;
    let best: Ped | null = null, low = Infinity;
    seen.forEach((p, i) => { const k = C.cost(p) + i * 4; if (k < low) { low = k; best = p; } });
    return best ?? seen[0] ?? null;
  }

  private dial(call: Call, ped: Ped | null) {
    call.ped = ped;
    if (!ped) return;
    const lines = call.driver ? ROBBED : SAID;
    call.line = this.callers?.open(ped, LEAK.call, pronouns(lines[this.n++ % lines.length], suspectGender(this.c.ctx.services))) ?? null;
  }

  update(dt: number): Call | 'cut' | null {
    const call = this.call;
    if (!call) return null;
    if (call.seek > 0) {
      call.seek -= dt;
      const who = this.around(call.at[0], this.c.h.groundY(call.at[0], call.at[1]), call.at[1], 8).find((p) => p.state === 'npc' && dist(p.position.x, p.position.z, call.at[0], call.at[1]) < 8);
      if (who || call.seek <= 0) { call.seek = 0; this.dial(call, who ?? null); }
      call.t += dt;
      return null;
    }
    const p = call.ped;
    if (p) {
      call.mark.at = [p.position.x, p.position.z];
      const s = call.line ? call.line.keep(dt) : p.state === 'hit' || p.state === 'down' ? 'wait' : 'on';
      if (s === 'gone') { call.line = null; call.ped = null; }
      else if (s === 'wait' && (call.waited += dt) < PATIENCE) {
        if (p.state === 'hit' || p.state === 'down') { this.drop(); return 'cut'; }
        return null;
      }
    }
    if ((call.t += dt) < LEAK.call) return null;
    this.drop(2);
    return call;
  }

  drop(linger = 0) { this.call?.line?.end(linger); this.call = null; }
}
