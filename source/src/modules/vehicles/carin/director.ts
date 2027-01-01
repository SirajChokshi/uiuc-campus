import { cameWanted, urgency, watchWanted } from '../entry-struggle/haste.ts';
import { hurry } from '../njack/hurry.ts';
import type { JackView } from './api.ts';
import { OUT, ageWay, jacking, letFlee, showJack, tell } from './state.ts';
import { cutStruggle, dropStruggle, struggle } from './struggle.ts';

const MARKS = [[0.42, 'grab'], [OUT, 'out'], [2.4, 'seated']] as const;
const AWAY = [[1.0, 'out']] as const;
let seen: JackView | null = null, was = 0, age = 0, rush = 0;
let chased = false, need = 0, pace = 1, crash = 0, x0 = 0, z0 = 0, roll = 0, struck = false;
const PATIENCE = 7;
const TAIL = 1.9, RUSH = 2.3;
const CALM = 1.6;
const SHOVED = 1.62, AFTER_SHOVE = 2.6;
const PRESSED = [1, 2.2, 3.2, 5];
const KNOCK = 0.4;

const ease = (x: number) => { const k = x < 0 ? 0 : x > 1 ? 1 : x; return k * k * (3 - 2 * k); };

function tail(j: JackView, dt: number) {
  const style = j.plan.style, t = j.t;
  if (style === 'scramble' || t < OUT || t >= 2.4) return 1;
  const gas = Math.abs(j.ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1;
  rush = gas ? 1 : Math.max(0, rush - dt * 4);
  let r = style === 'yield' ? CALM + 0.3 * rush : TAIL + (RUSH - TAIL) * rush;
  if (style === 'pushed') r += (AFTER_SHOVE - r) * ease((t - SHOVED + 0.1) / 0.2);
  const k = Math.min(1, (t - OUT) / 0.5);
  return 1 + (r - 1) * (0.35 + 0.65 * k);
}

function begin(j: JackView) {
  const v = j.v;
  chased = cameWanted(j.ctx);
  watchWanted(j.ctx);
  need = urgency(j.ctx, v, chased);
  pace = PRESSED[need];
  crash = v.lastCrash; x0 = v.position.x; z0 = v.position.z; roll = Math.abs(v.speed); struck = false;
  letFlee(null);
}

function knocked(j: JackView) {
  const v = j.v, p = v.position;
  if (v.lastCrash !== crash) return true;
  if (j.t >= SHOVED || (roll >= 0.5 && age < 0.8)) { x0 = p.x; z0 = p.z; return false; }
  return (p.x - x0) ** 2 + (p.z - z0) ** 2 > KNOCK * KNOCK;
}

function press(j: JackView, dt: number) {
  if (j.t >= 2.4) return 1;
  if (!struck && knocked(j)) { struck = true; cutStruggle(j); }
  need = Math.max(need, struck ? 2 : urgency(j.ctx, j.v, chased));
  if (!need) return 1;
  if (need > 1) letFlee(j);
  pace = Math.min(PRESSED[need], pace + dt * 12);
  return pace;
}

export function direct(dt: number) {
  ageWay(dt);
  const j = jacking();
  if (seen && seen !== j) { dropStruggle(); letFlee(null); seen.rate = 1; tell(seen, 'end'); seen = null; }
  if (!j || (j === seen && (j.t >= 2.4 || (age > 0.2 && j.ctx.services.player?.vehicle !== j.v)))) watchWanted(j?.ctx);
  if (!j) return;
  if (!seen) { seen = j; was = age = rush = 0; begin(j); tell(j, 'start'); }
  age += dt;
  if (age > PATIENCE || !j.v.alive || (age > 0.2 && j.ctx.services.player?.vehicle !== j.v)) { dropStruggle(); letFlee(null); j.rate = 1; showJack(null); return; }
  j.rate = 1;
  const quick = press(j, dt);
  struggle(j, dt);
  if (j.rate === 1) {
    const r = Math.max(quick, tail(j, dt));
    j.rate = r > 1 ? Math.max(1, r / hurry(j.v.speed)) : 1;
  }
  for (const [at, beat] of j.plan.style === 'scramble' ? AWAY : MARKS) if (was < at && j.t >= at) tell(j, beat);
  was = j.t;
}
