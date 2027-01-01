import { codeOf, type Action, type Input } from '../../../core/input.ts';
import { layout } from '../../../core/keys/layout.ts';
import { mayFight } from '../../../core/keys/peaceful-controls/index.ts';
import type { Router } from '../../../core/keys/router.ts';
import { BUTTONS, KEYS, useIn, type Context, type Use } from '../../../core/keys/scheme.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../api.ts';
import { EARLY, handsOf } from './hands.ts';

export const CALM = 1.5;
export const KEEP = 10;
const RISE = 4;

interface Fight {
  isFighting(): boolean;
  readonly action?: string;
  readonly hostile?: readonly { readonly position: V3 }[];
}

interface Shift { id: string | number; foot?: Use; fight?: Use }
const guards = (s: Shift) => !s.foot && s.fight?.does === 'jump';

function shifts(): Shift[] {
  const out: Shift[] = [];
  const add = (id: string | number, c: { use: Partial<Record<Context | 'all', Use>> }) => {
    const foot = useIn(c, 'foot'), fight = useIn(c, 'fight');
    if (foot !== fight) out.push({ id, foot, fight });
  };
  for (const s of KEYS) for (const k of layout.keysOf(s.id)) add(k, s);
  for (const b of BUTTONS) add(b.b, b);
  return out;
}

function jumpers(): (string | number)[] {
  return [...KEYS.filter((s) => useIn(s, 'foot')?.does === 'jump').flatMap((s) => layout.keysOf(s.id)), ...BUTTONS.filter((b) => useIn(b, 'foot')?.does === 'jump').map((b) => b.b)];
}

const JUMP = codeOf('jump');

export class FightContext {
  private ctx: Ctx;
  private on = false;
  private calm = 0;
  private clock = 0;
  private table: Shift[] = [];
  private jumps: (string | number)[] = [];
  private built = -1;
  private at = -Infinity;
  private down = new Set<string | number>();
  private pulses: string[] = [];

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private live(R: Router, M: Fight | undefined, me: V3) {
    if (R.claimed('fight')) return true;
    if (!M) return false;
    if (M.isFighting() || M.action === 'hurt') return true;
    if (!this.on || !M.hostile) return false;
    for (const f of M.hostile) if (Math.hypot(f.position.x - me.x, f.position.z - me.z) < KEEP && Math.abs(f.position.y - me.y) < RISE) return true;
    return false;
  }

  read(c: Context, dt: number): Context {
    const I = this.ctx.input, R = I.controls!, P = this.ctx.services.player;
    for (const k of this.pulses) if (!R.holds(k)) I.release(k);
    this.pulses.length = 0;
    this.clock += dt;
    if (!mayFight()) { this.end(I); return c; }
    if (c !== 'foot' || !P || P.dead) { this.end(I); return c; }
    if (this.built !== layout.version) { this.built = layout.version; this.table = shifts(); this.jumps = jumpers(); }

    if (this.live(R, P.melee, P.position)) this.calm = CALM; else this.calm = Math.max(0, this.calm - dt);
    const was = this.on;
    this.on = this.calm > 0;

    let fresh = false, held = false;
    for (const s of this.table) {
      if (!guards(s)) continue;
      const codes = R.codes(s.id), isDown = !!codes && (codes.length ? codes[0] === JUMP || codes[0] === s.id : typeof s.id === 'number');
      if (isDown && !this.down.has(s.id)) { this.down.add(s.id); fresh = true; }
      else if (!isDown && !this.down.delete(s.id) && typeof s.id === 'string' && I.keyPressed(s.id)) fresh = true;
      if (isDown) held = true;
    }
    if (fresh) this.at = this.clock;
    if (I.blocked) { this.at = -Infinity; handsOf(I).drop(); return this.on ? 'fight' : 'foot'; }

    if (this.on && !was) this.remap(I, R);
    if (was && !this.on) { handsOf(I).drop(); this.at = -Infinity; }
    if (!this.on) return 'foot';

    const age = this.clock - this.at;
    if (!was ? held || age <= EARLY : fresh) {
      for (const s of this.table) {
        const codes = this.down.has(s.id) ? R.codes(s.id) : undefined;
        if (!codes) continue;
        if (codes[0] !== JUMP) { for (const k of codes.splice(0)) if (!R.holds(k)) I.release(k); codes.push(JUMP); }
        R.adopt(s.id, 'fight', 'jump');
        I.press(JUMP);
      }
      if (!this.jumps.some((id) => R.has(id))) { I.forget('jump'); handsOf(I).ask(age); }
    }
    return 'fight';
  }

  private end(I: Input) {
    if (this.on) handsOf(I).drop();
    this.on = false; this.calm = 0; this.at = -Infinity; this.down.clear();
  }

  private remap(I: Input, R: Router) {
    for (const s of this.table) {
      if (guards(s)) continue;
      const from = R.resolve(s.foot), to = R.resolve(s.fight);
      if (!from || !to || from === to) continue;
      const old = codeOf(from), next = codeOf(to);
      if (!I.keyPressed(old)) continue;
      const codes = R.codes(s.id);
      if (codes && codes[0] !== old) continue;
      I.forget(from as Action);
      I.release(old);
      if (codes) { codes.splice(0, codes.length, next); R.adopt(s.id, 'fight', to); } else this.pulses.push(next);
      I.press(next);
    }
  }
}
