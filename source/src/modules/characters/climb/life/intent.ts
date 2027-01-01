import { Expression, cuesOf, type ExpressionState, type Moving, type Posed } from '../../express/driver.ts';

interface V3 { x: number; y: number; z: number }

export interface Intent {
  seed: number;
  blink: number; jaw: number; smile: number; frown: number; surprise: number; gy: number; gp: number;
  lids: number; felt: number;
  calm: boolean; walking: boolean; running: boolean;
  spent: number;
  panting: boolean; pant: number; least: number;
  locked: boolean; near: boolean; yaw: number; pitch: number; far: number;
  fixed: boolean; talking: boolean;
  often: number;
  act: string;
}

export interface Body {
  breath: { fill: number; effort: number; shown: number; fresh: boolean } | null;
  glance: { aim: number; now: number; share: number; fresh: boolean } | null;
}
const bodies = new WeakMap<object, Body>();
export const bodyOf = (animator: object) => bodies.get(animator);
const body = (animator: object) => { let b = bodies.get(animator); if (!b) bodies.set(animator, (b = { breath: null, glance: null })); return b; };

export function breathe(animator: object, fill: number, effort: number, shown: number) {
  const b = (body(animator).breath ??= { fill: 0, effort: 0, shown: 0, fresh: true });
  b.fill = fill; b.effort = effort; b.shown = shown; b.fresh = true;
}
export function glance(animator: object, aim: number, now: number, share: number) {
  const g = (body(animator).glance ??= { aim: 0, now: 0, share: 0, fresh: true });
  g.aim = aim; g.now = now; g.share = share; g.fresh = true;
}

const intents = new WeakMap<ExpressionState, Intent>();
export const intentOf = (s: ExpressionState): Intent | undefined => intents.get(s);

const clamp = (x: number, a = 0, b = 1) => (x > a ? (x < b ? x : b) : a);
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const HEAD = 4, JAW = 5, handOf = (s: number) => 9 + s * 5;
const CUP = /cup|mug|bottle|can$|^can_|drink|coffee/;
const SAID: Record<string, [number, boolean]> = { chatter: [0.25, false], greet: [0.6, false], annoyed: [0, true], panic: [0, true], pain: [0, true], laugh: [1, false] };

interface Act { mouth?: string; jaw?: number; smile?: number; frown?: number; both?: string; stay?: boolean; quiet?: boolean }
interface Inner {
  readonly state: ExpressionState;
  first: boolean; lids: number; spent: number; last: string;
  update: Expression['update'];
  mouth(m: string, more: number): number;
  eyes(rig: Posed, p: V3 | null, onHand: boolean, fixed: boolean, talking: boolean, along?: number): void;
  blink(often: number): void;
  hand(s: number, rig: Posed, shape: string | undefined, now: Act): void;
}

const plains = new WeakMap<Act, boolean>();
let mouth = 'still', more = 0, tired = false, act: Act | null = null, often = 1;
let at: V3 | null = null, onHand = false, fixed = false, talking = false, along = 0;

function read(I: Intent, E: Inner, a: Moving, rig: Posed, dt: number, first: boolean) {
  const now = act!, C = cuesOf(a);
  const over = a.layer && a.layer.w > 0.4 ? a.layer : a.poise && a.poise.w > 0.4 ? a.poise : null;
  const clip = (over ? over.clip : a.cur).clip, t = over ? over.at * (over.rate ?? 1) : a.time;
  const loose = !!C.loose, fight = C.fighting && !loose, said = C.saying > 0 ? SAID[C.tone] ?? SAID.chatter : null;
  let plain = plains.get(now);
  if (plain === undefined) plains.set(now, (plain = Object.keys(now).length === 0));
  const run = !fight && now.mouth === 'breath' && now.both === 'loose' && now.jaw === undefined;
  const quiet = plain || !!now.quiet, stride = !!clip.stride;
  const fade = !fight && !loose && !clip.loop && !now.stay ? 1 - 0.7 * ease(Math.max(clip.impact ?? 0, clip.dur * 0.6), clip.dur + 0.3, t) : 1;
  const item = fight || loose ? null : a.held ?? clip.held ?? null, h = rig.at[HEAD];
  const cup = item && CUP.test(item.item) ? rig.at[handOf(item.side)] : null;
  const sip = cup ? ease(0.3, 0.2, Math.hypot(cup.x - h.x, cup.y - h.y, cup.z - h.z)) : 0;
  const jolt = (1 - ease(0.15, 0.9, C.since)) * clamp(C.jolt * 1.4), hurt = C.startled ? 0 : jolt;
  const j = rig.local[JAW], given = mouth === 'still' || mouth === 'breath' || mouth === 'open' ? clamp(-(2 * Math.atan2(j.w < 0 ? -j.x : j.x, Math.abs(j.w))) / 0.3) : 0;

  I.panting = !said && !loose && (run || (mouth === 'still' && tired) || (mouth === 'breath' && now.jaw !== undefined && !fight));
  I.pant = mouth === 'breath' && !run ? more * fade : 0;
  I.least = Math.max(given, jolt * 0.45) * (1 - sip);
  I.spent = E.spent; I.act = E.last; I.lids = E.lids; I.often = often;
  I.calm = quiet && !said && jolt < 0.05;
  I.walking = quiet && stride; I.running = run;
  const felt = Math.max((now.smile ?? 0) * fade * (said?.[1] ? 0 : 1), said?.[0] ?? 0) * (1 - hurt);
  I.felt += (felt - I.felt) * (first ? 1 : 1 - Math.exp(-5 * dt));

  let yaw = 0, pitch = 0, on = false, far = 0;
  if (at) {
    const q = rig.world[HEAD], x = at.x - h.x, y = at.y - h.y - 0.08, z = at.z - h.z, qx = -q.x, qy = -q.y, qz = -q.z, w = q.w;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    const lx = x + w * tx + qy * tz - qz * ty, ly = y + w * ty + qz * tx - qx * tz, lz = z + w * tz + qx * ty - qy * tx, flat = Math.hypot(lx, lz);
    const to = Math.atan2(-lx, -lz);
    if (flat > 0.03 && Math.abs(to) < 1.7) { on = true; yaw = to + along; pitch = Math.atan2(ly, flat); far = Math.hypot(flat, ly); }
  }
  I.locked = on; I.near = onHand; I.yaw = yaw; I.pitch = pitch; I.far = far; I.fixed = fixed; I.talking = talking;
}

function swap(I: Intent, S: ExpressionState, keep: boolean) {
  if (keep) { I.blink = S.blink; I.jaw = S.jaw; I.smile = S.smile; I.frown = S.frown; I.surprise = S.surprise; I.gy = S.gaze[0]; I.gp = S.gaze[1]; }
  else { S.blink = I.blink; S.jaw = I.jaw; S.smile = I.smile; S.frown = I.frown; S.surprise = I.surprise; S.gaze[0] = I.gy; S.gaze[1] = I.gp; }
}

const P = Expression.prototype as unknown as Inner;
const base = { update: P.update, mouth: P.mouth, eyes: P.eyes, blink: P.blink, hand: P.hand };
const heard = {
  mouth(this: Inner, m: string, x: number) { if (mouth === '') { mouth = m; more = x; } else if (m === 'breath') tired = true; return base.mouth.call(this, m, x); },
  eyes(this: Inner, rig: Posed, p: V3 | null, o: boolean, f: boolean, t: boolean, sweep = 0) {
    at = p; onHand = o; fixed = f; talking = t; along = sweep;
    base.eyes.call(this, rig, p, o, f, t, sweep);
  },
  blink(this: Inner, o: number) { often = o; base.blink.call(this, o); },
  hand(this: Inner, s: number, rig: Posed, shape: string | undefined, now: Act) { act = now; base.hand.call(this, s, rig, shape, now); },
};

let listening = false, everyone = false;
export function listenToAll() { everyone = true; }
export function listen() {
  if (listening || Object.values(base).some((f) => typeof f !== 'function')) return;
  listening = true;
  P.update = function (this: Inner, a: Moving & { whim?: number; hero?: boolean }, rig: Posed, dt: number, lookAt?: V3 | null) {
    const S = this.state;
    let I = intents.get(S);
    if (!I) {
      if ((!everyone && a.hero === false) || typeof this.lids !== 'number' || typeof this.spent !== 'number' || typeof this.first !== 'boolean') return base.update.call(this as unknown as Expression, a, rig, dt, lookAt);
      I = { seed: a.whim ?? 0.5, blink: 0, jaw: 0, smile: 0, frown: 0, surprise: 0, gy: 0, gp: 0, lids: 0, felt: 0, calm: false, walking: false, running: false, spent: 0,
        panting: false, pant: 0, least: 0, locked: false, near: false, yaw: 0, pitch: 0, far: 0, fixed: false, talking: false, often: 1, act: '' };
      intents.set(S, I);
      Object.assign(this, heard);
    } else swap(I, S, false);
    const first = this.first;
    mouth = ''; more = 0; tired = false; act = null; at = null;
    base.update.call(this as unknown as Expression, a, rig, dt, lookAt);
    if (act) read(I, this, a, rig, dt > 0 ? Math.min(dt, 0.25) : 0, first);
    swap(I, S, true);
    at = null;
    return S;
  };
}
