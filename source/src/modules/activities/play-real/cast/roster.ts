import type { Ctx } from '../../../../core/types.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Enrolled, Registry } from '../registry.ts';
import type { Role } from '../api.ts';

const NEAR = 60;
const GROUP = 3;

interface Guess { p: Enrolled; from: string; role: Role; joined: boolean; leaving?: () => boolean }

const packOf = (a: ActivityInfo) => a.id.split('-')[0];

export class Roster {
  private ctx: Ctx; private reg: Registry;
  private all: Guess[] = [];
  private due: { a: ActivityInfo; t: number } | null = null;

  constructor(ctx: Ctx, reg: Registry) {
    this.ctx = ctx; this.reg = reg;
    ctx.events.on('activity:start', ({ activity }) => { this.due = { a: activity, t: 0.5 }; });
    ctx.events.on('activity:end', () => {
      this.due = null;
      for (const g of this.all) if (g.joined) { g.joined = false; if (!g.p.released && g.p.opts.activity === undefined) g.p.activity = null; }
    });
  }

  add(p: Enrolled, from: string, leaving?: () => boolean) {
    this.all.push({ p, from, role: p.role, joined: false, leaving });
    if (p.activity && p.role === 'client') this.group(p.activity);
  }
  private guessed(g: Guess) { return g.p.role === g.role && (g.p.opts.role === undefined || g.p.opts.role === g.role); }

  private group(a: ActivityInfo) {
    const mine = this.all.filter((g) => g.p.alive && !g.p.released && g.p.activity?.id === a.id && this.guessed(g) && (g.role === 'client' || g.role === 'ally'));
    if (mine.length < GROUP) return;
    for (const g of mine.slice(1)) g.p.role = g.role = 'ally';
  }

  update(dt: number) {
    for (let i = this.all.length - 1; i >= 0; i--) if (!this.all[i].p.alive) this.all.splice(i, 1);
    const d = this.due;
    if (!d || (d.t -= dt) > 0) return;
    this.due = null;
    const a = this.reg.activity();
    if (!a || a.id !== d.a.id) return;
    const pack = packOf(a), me = this.ctx.services.player?.position;
    for (const g of this.all) {
      const p = g.p;
      if (g.from !== pack || p.activity || p.released || p.opts.activity !== undefined || g.leaving?.()) continue;
      const q = p.position, near = (x: number, z: number) => Math.hypot(q.x - x, q.z - z) < NEAR;
      if (!(me && near(me.x, me.z)) && !(a.at && near(a.at[0], a.at[1]))) continue;
      p.activity = a; g.joined = true;
    }
    this.group(a);
  }
}
