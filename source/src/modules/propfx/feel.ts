import type { Ctx } from '../../core/types.ts';
import type { Outcome } from './events.ts';
import { clamp, weightOf, type Family, type Kind } from './kinds.ts';

const GIVE: Partial<Record<Kind['material'], number>> = { rubber: 0.6, cardboard: 0.5, cloth: 0.4, foliage: 0.4, plastic: 0.8 };

export function feltBy(K: Kind, k: number, o: Outcome) {
  const heft = weightOf(K.heft * 0.6), how = o === 'shove' ? 0.5 : o === 'snap' ? 1.15 : o === 'bend' ? 1 : 0.9;
  return clamp((0.1 + 0.8 * k) * (0.3 + 0.7 * heft) * how * (GIVE[K.material] ?? 1));
}

const LINES: Partial<Record<Family, string[]>> = {
  bin: ['Hey, that was full!', 'Oh come on, the trash!', "Who's cleaning that up?"],
  hydrant: ['Whoa, look at that!', 'Free sprinkler!'],
  sign: ['That was a sign!', 'Watch the signs!'],
  fence: ['There goes the fence!'],
  bench: ['I was going to sit there!'],
  lamp: ['Whoa, there goes the light!'],
};
const ANY = ['Whoa!', 'Did you see that?', 'Yikes!', 'Easy there!'];

export class Feel {
  private ctx: Ctx;
  private rnd: () => number;
  private last = -9; private lastF = 0;
  private said = -99;
  private pending: { t: number; x: number; z: number; f: Family } | null = null;
  count = 0; remarks = 0;

  constructor(ctx: Ctx, rnd: () => number) { this.ctx = ctx; this.rnd = rnd; }

  hit(K: Kind, k: number, o: Outcome, side: number) {
    const S = this.ctx.services, P = S.player, t = this.ctx.time, f = feltBy(K, k, o);
    if (!P) return false;
    const since = t - this.last, F = S.feedback;
    if (f < 0.04 || (since < 0.6 && f < this.lastF * 1.4 && (since < 0.3 || f < 0.3))) { F?.cue?.('bump', { strength: 0, only: [], sound: false }); return false; }
    const ease = since < 0.8 ? 0.65 : 1;
    this.last = t; this.lastF = Math.max(f, this.lastF * (since < 0.8 ? 0.8 : 0));
    this.count++;
    const a = f * ease;
    if (F?.cue) F.cue('bump', { strength: a, only: ['rumble'], sound: false });
    else this.ctx.input?.rumble?.(0.25 * (0.55 + 0.9 * a), 70);
    if (a > 0.12 && !P.cameraShotActive) {
      if (P.cameraAccent) P.cameraAccent({ push: 0.05 + 0.17 * a, side: side * 0.06 * a, nod: -0.004 - 0.01 * a, fov: -0.9 * a, seconds: 0.22 + 0.12 * a, kick: true });
      else if (a > 0.6 && !F?.cue) P.shake?.(0.15);
    }
    return true;
  }

  react(K: Kind, k: number, x: number, z: number, gush: boolean) {
    const D = this.ctx.services.pedestrians, t = this.ctx.time;
    if (!D) return;
    if ((gush || k > 0.45) && t - this.said > 14 && !this.pending) this.pending = { t: t + 0.5 + this.rnd() * 0.4, x, z, f: K.family };
  }
  get waiting() { return !!this.pending; }
  update() {
    const q = this.pending;
    if (!q || this.ctx.time < q.t) return;
    this.pending = null;
    const S = this.ctx.services, me = S.player?.position;
    if (!me || !S.pedestrians) return;
    let best = null as ReturnType<typeof S.pedestrians.near>[number] | null, d = 18;
    for (const p of S.pedestrians.near(q.x, q.z, 18)) {
      if (p.state === 'npc' || p.state === 'hit' || p.state === 'down' || p.state === 'flee' || p.state === 'cower' || p.name) continue;
      const e = Math.hypot(p.position.x - me.x, p.position.z - me.z);
      if (e < d) { d = e; best = p; }
    }
    this.said = this.ctx.time - 11;
    if (!best) return;
    const own = LINES[q.f] ?? [], all = this.rnd() < 0.6 && own.length ? own : ANY;
    this.said = this.ctx.time; this.remarks++;
    const at = best.position;
    this.ctx.events.emit('ped:say', { text: all[(this.rnd() * all.length) | 0], x: at.x, y: at.y + 1.95, z: at.z, ped: best, kind: 'annoyed' });
  }
  clear() { this.pending = null; }
}
