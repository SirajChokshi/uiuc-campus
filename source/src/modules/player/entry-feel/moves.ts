import type { Result } from '../brawl/api.ts';
import { Charge } from '../entry-counter/charge.ts';
import { flying } from '../entry-recoil/shown.ts';
import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { CHAINS, EXTRA, MORE, MOVES, STEERED, wrap, yawOf, type Mark, type Move } from '../melee/rules.ts';
import { CHARGE, DASH, RUN } from './lunge.ts';
import { carryOver, handOf } from './shapes.ts';
import { around, seen } from './steer.ts';

type Way = keyof typeof STEERED;
const PLAIN = new Set<Move>(CHAINS.flat());
const OPENING = 3;
const AGAIN = 8;

export function wayTo(aim: number, to: number): Way {
  const a = wrap(aim - to);
  return Math.abs(a) < 0.8 ? 'in' : Math.abs(a) > 2.35 ? 'back' : a > 0 ? 'left' : 'right';
}

export function choosing(F: Field): Part {
  const boxers = new WeakSet<object>();
  let aim = 0, aimed: Foe | null = null, target: Mark | null = null, ran = -9;
  let chain: readonly Move[] | null = null, last: Move | null = null, on: Foe | null = null;
  let leapt = -99;
  let turn = 0;
  const speed = () => Math.hypot(F.player.velocity.x, F.player.velocity.z);
  const inner = F.melee as unknown as { step: number; chain: number; chains: number };
  const still = () => F.melee.action === 'none' || F.melee.action === 'guard';
  const running = () => still() && F.wish()[2] > 0 && (speed() >= RUN || (F.ctx.time - ran < 1 && speed() > 1.5));
  const charge = new Charge();
  const ours = (f: Foe | null | undefined): f is Foe => !!f && !f.timid && !boxers.has(f.body);

  const way = (f: Foe): Way | null => {
    if (F.wish()[2] <= 0 || around(F, true) > 1) return null;
    const me = F.player.position;
    return wayTo(aim, yawOf(f.position.x - me.x, f.position.z - me.z));
  };

  const usual = () => {
    const n = inner.chains - 1 - OPENING;
    if (n < 0) return CHAINS[inner.chain] ?? CHAINS[0];
    return n % 2 ? CHAINS[(OPENING + (n >> 1)) % CHAINS.length] : MORE[(n >> 1) % MORE.length];
  };

  const pick = (f: Foe, m: Move, step: number): Move => {
    const w = way(f);
    if (step === 1) {
      chain = w ? STEERED[w][turn++ % STEERED[w].length] : usual();
      return chain[0];
    }
    const i = step - 1;
    if (!chain || on !== f) chain = CHAINS[inner.chain] ?? CHAINS[0];
    if (w) {
      const other = last ? 1 - handOf(last) : -1, list = STEERED[w];
      if (!list.includes(chain)) chain = list.find((c, k) => k >= turn % list.length && handOf(c[i]) === other) ?? list.find((c) => handOf(c[i]) === other) ?? list[0];
    }
    return chain[i];
  };

  F.ctx.events.on('melee:swing', (e) => {
    if (e.by !== 'player') return;
    const b = flying.mine, f = e.fighter as Foe | undefined;
    if (!b || !f || !last || !ours(f) || b.clip !== last.clip || !b.aim) return;
    const far = f.dist - 0.85;
    if (far > 0.35) carryOver(b, { x: e.dirX, z: e.dirZ, far, over: Math.max(0.12, e.impact - 0.02), leap: last.style === 'leap' });
  });

  return {
    tick() { charge.tick(F.player, speed(), still(), F.ctx.time); if (!still()) ran = -9; else if (speed() >= RUN && F.wish()[2] > 0) ran = F.ctx.time; },
    profile(w, p) { if (w.opts.boxer) boxers.add(w.body); return p; },

    aim<T extends Mark & { foe?: Foe }>(mark: T | null, marks: readonly T[], a: number, counter: boolean) {
      aim = a; aimed = mark?.foe ?? null; target = mark;
      if (mark || counter || !running() || F.inside) return mark;
      const me = F.player.position, v = F.player.velocity, go = yawOf(v.x, v.z);
      let best: T | null = null;
      for (const t of marks) {
        const f = t.foe;
        if (!ours(f) || !f.up || f.dist > ((speed() > 5.2 && !F.guarding) || charge.on(F.ctx.time) ? CHARGE : DASH) || Math.abs(t.y - me.y) > 0.8 || Math.abs(wrap(yawOf(t.x - me.x, t.z - me.z) - go)) > 0.6) continue;
        if ((!best || f.dist < best.foe!.dist) && seen(F, t)) best = t;
      }
      aimed = best?.foe ?? null; target = best;
      return best ?? mark;
    },

    blow(f, m, counter) {
      const i = inner.step;
      if (!f && target && m === MOVES.haymaker && running() && !F.inside) { chain = null; return (last = EXTRA.leap); }
      if (!ours(f) || f !== aimed || F.inside) { last = null; chain = null; return m; }
      let out = m;
      const run = !counter && (i === 1 || m.name === 'haymaker') && running() && f.dist > 1.4;
      if (counter) { chain = null; }
      else if (m.name === 'haymaker') { chain = null; if (run && m === MOVES.haymaker) out = EXTRA.leap; }
      else if (PLAIN.has(m) && i >= 1 && i <= 3) {
        if (run && i === 1 && charge.on(F.ctx.time)) { chain = null; out = EXTRA.leap; ran = -9; inner.step = 3; charge.spend(); }
        else if (run && i === 1) { chain = STEERED.in[0]; out = EXTRA.rush; ran = -9; }
        else out = pick(f, m, i);
      } else chain = null;
      last = out; on = f;
      return out;
    },

    hit(f, m, o, next) {
      if (m.style !== 'leap' || o.counter || o.paid || f.body.officer || f.passive || f.timid) return next(m, o);
      if (F.ctx.time - leapt < AGAIN) return next(m, o);
      leapt = F.ctx.time;
      if (!f.mind || !f.fights) return next(m, { ...o, finisher: true });
      f.unsettle(); f.braced = false; f.mind.defend.wise = AGAIN;
      return next({ ...m, damage: m.damage * f.mind.profile.tough }, { ...o, finisher: true }, 'take');
    },

    struck(f, m, r: Result) {
      if (m.style === 'rush' && r.outcome === 'stagger' && f.state === 'stagger') f.len = Math.max(f.len, 0.65);
    },
  };
}
