import type { Blow, Result, Went } from '../brawl/api.ts';
import { pushIn, shown } from '../brawl/moves.ts';
import { drawnOf } from '../entry-recoil/takes.ts';
import type { Field, Next, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { CHAINS, MOVES, clamp, judge, type Move } from '../melee/rules.ts';

interface Threat { readonly incoming: number; readonly dist: number; readonly tier: { window: number } }

const PATIENCE = 0.35;

export function awaits(f: Threat | null, early: number) {
  if (!f || early < 0) return false;
  const left = f.incoming;
  return left >= 0 && left <= PATIENCE && f.dist < 3.2 && !!judge(early + left, f.tier.window);
}

const PROMPT = 0.3;
const FORCE = 0.8, STOP = 0.1, PUSH = 0.4, MORE = 0.2;
const PLAIN = new Set<Move>(CHAINS.flat());

const ours = (f: Foe | null | undefined): f is Foe => !!f?.mind && !f.timid && f.fights;

export class Answer implements Part {
  private F: Field;
  private up = 0;
  private nth = 0;
  private met = new WeakSet<Foe>();
  private swing: { f: Foe; at: number } | null = null;
  private rocked: Foe | null = null;

  constructor(F: Field) { this.F = F; }

  tick(dt: number) { this.up = this.F.ctx.input?.held?.('jump') ? this.up + dt : 0; }

  threw(f: Foe, m: Move, went: Went, again: boolean) {
    if (went === 'blocked' && this.up <= f.warning + PROMPT) this.met.add(f);
    else if (went !== 'blocked') this.met.delete(f);
    return again;
  }

  blow(f: Foe | null, m: Move, counter: boolean): Move {
    this.swing = null;
    if (!counter || !ours(f) || m.heavy) return m;
    let shape: Move = m;
    if (PLAIN.has(m) && m.clip !== 'cross' && m.clip !== 'hook_left') shape = this.nth++ % 2 ? MOVES.hook : MOVES.cross;
    const out: Move = { ...m, name: shape.name, clip: shape.clip, across: shape.across, zone: shape.zone, force: Math.max(m.force, FORCE), stop: Math.max(m.stop, STOP), push: Math.max(m.push, PUSH) };
    this.swing = { f, at: this.F.ctx.time };
    return out;
  }

  hit(f: Foe, m: Move, o: Blow, next: Next): Result {
    const s = this.swing;
    this.rocked = null;
    if (!o.counter || !ours(f)) return next(m, o);
    if (this.met.delete(f)) f.mind!.attack.answered();
    if (s && s.f === f && this.F.ctx.time - s.at <= 1) { this.swing = null; this.rocked = f; }
    return next(m, o);
  }

  struck(f: Foe, m: Move, r: Result) {
    const k = this.rocked;
    this.rocked = null;
    if (k !== f || r.outcome !== 'stagger' || f.state !== 'stagger' || f.len > 0.6) return;
    const clip = f.doll.pose?.clip;
    if (!clip?.startsWith('hit_')) return;
    const me = this.F.player.position, p = f.position, d = f.dist || 1, dx = (p.x - me.x) / d, dz = (p.z - me.z) / d;
    let sx = dx - dz * m.across * 1.3, sz = dz + dx * m.across * 1.3;
    const n = Math.hypot(sx, sz) || 1; sx /= n; sz /= n;
    const t = f.doll.info(clip)?.timing;
    const b = shown({ clip, seconds: clamp(t?.seconds ?? 0, f.len, f.len + 0.15), impact: clamp(t?.impact ?? 0.08, 0.06, 0.15) }, m, false, { push: pushIn(f.body.yaw, sx, sz) });
    f.doll.play(b);
    const D = drawnOf(b);
    if (D?.hit && D.over) D.hit.force = (D.hit.force * Math.max(D.over + MORE, D.over * 1.3)) / D.over;
  }
}
