import { BINDINGS, PAD_BINDINGS, type Action } from '../../../core/input.ts';
import type { Ctx } from '../../../core/types.ts';
import { clock } from '../util.ts';

export const HOLD = 1;
const RESCUE = /^Back on course$/;

type Gated = 'unstick' | 'time' | 'weather';
interface Hold { a: Gated; code: string; t: number; state: 'idle' | 'wait' | 'fire' | 'done' | 'pass'; told: boolean }

const button = (layout: 'foot' | 'drive', code: string) => {
  for (const b in PAD_BINDINGS[layout]) if (PAD_BINDINGS[layout][b] === code) return Number(b);
  return -1;
};

export function resetOffered(ctx: Ctx) {
  for (const p of ctx.interactions?.active ?? []) if (p.action === 'unstick' || RESCUE.test(p.label)) return true;
  const { player, vehicles } = ctx.services, v = player?.mode === 'drive' ? player.vehicle : null;
  const s = v && vehicles?.status?.(v);
  return !!s && (s.condition === 'flooded' || (s.flipped && Math.abs(v!.speed) < 4));
}

export class PadHold {
  private ctx: Ctx;
  private holds: Hold[] = (['unstick', 'time', 'weather'] as const).map((a) => ({ a, code: BINDINGS[a][0], t: 0, state: 'idle', told: false }));

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const input = ctx.input, pressed = input.pressed.bind(input), held = input.held.bind(input);
    input.pressed = (a) => {
      const h = this.of(a);
      if (!h || !this.gates(h)) return pressed(a);
      return h.state === 'fire' && !input.blocked && !input.veto?.(a, true);
    };
    input.held = (a) => {
      const h = this.of(a);
      if (!h || !this.gates(h)) return held(a);
      return h.state === 'fire' && !input.blocked && !input.veto?.(a, false);
    };
  }

  private down(h: Hold) {
    const { input } = this.ctx, b = button(input.padLayout, h.code);
    if (input.controls) return false;
    return b >= 0 && input.padKey?.(b) === h.code;
  }

  private gates(h: Hold) {
    const { input } = this.ctx;
    if (h.state === 'idle' && !input.blocked && input.keyPressed(h.code) && this.down(h)) {
      h.t = 0;
      h.state = input.veto?.(h.a, false) || (h.a === 'unstick' && resetOffered(this.ctx)) ? 'pass' : 'wait';
    }
    return h.state !== 'idle' && h.state !== 'pass';
  }

  private of(a: Action) { return a === 'unstick' ? this.holds[0] : a === 'time' ? this.holds[1] : a === 'weather' ? this.holds[2] : undefined; }

  update(dt: number) {
    const { input } = this.ctx;
    for (const h of this.holds) {
      if (h.state === 'fire') { if (h.a === 'time') this.announce(); h.state = 'done'; }
      if (input.blocked) { h.state = 'idle'; continue; }
      this.gates(h);
      const down = this.down(h);
      if (h.state === 'wait') {
        if (!down) { h.state = 'idle'; if (dt > 0) this.remind(h); }
        else if ((h.t += dt) >= HOLD - 1e-6) { h.state = 'fire'; input.rumble(0.3, 100); }
      } else if (!down) h.state = 'idle';
    }
  }

  private remind(h: Hold) {
    const { ctx } = this, S = ctx.services;
    if (h.told) return;
    if (ctx.input.veto?.(h.a, false)) return;
    h.told = true;
    const what = h.a === 'time' ? 'T to skip time' : h.a === 'weather' ? 'Y to change the weather' : S.player?.mode === 'drive' ? 'U to reset the vehicle' : 'U to get unstuck';
    S.hud?.toast(`Hold ${what}`, 2);
  }

  private announce() {
    const S = this.ctx.services, env = S.env as (typeof S.env & { skip?: number }) | undefined;
    if (!env || this.ctx.input.veto?.('time', false)) return;
    S.hud?.toast(typeof env.skip === 'number' && env.skip > 0 ? `Skipping ahead to ${clock(env.time + env.skip + 1 / 120)}` : 'Skipping ahead', 2);
  }
}

export function heldControls<L>(groups: [string, L, [string, string][]][]): [string, L, [string, string][]][] {
  return groups.map(([g, layout, rows]) => [g, layout, rows.map(([a, l]): [string, string] =>
    [a, a === 'time' ? 'Skip time (hold)' : a === 'unstick' || a === 'weather' ? `${l} (hold)` : l])]);
}
