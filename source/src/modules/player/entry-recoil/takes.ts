import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Take } from '../../characters/melee/clips.ts';
import type { Library } from '../../characters/melee/library.ts';
import { Rig } from '../../characters/rig.ts';
import { evade } from '../entry-defend/recorded.ts';
import { BLOWS, drawBlow, driveBlow, type Beat } from './blows.ts';
import { clamp, ease } from './body.ts';
import { gesture, lean, redirect, spinFall, whiff, type Gesture, type Hit, type Kind } from './reactions.ts';
import { aboutOf, flying } from './shown.ts';
import { counterFor, missFor, parryFor } from './variants.ts';

type Warp = (take: Pick<Take, 'dur' | 'windup' | 'impact'>, m: Pick<BrawlMove, 'seconds' | 'impact' | 'windup'>, t: number) => number;

export interface Drawn {
  take: Take;
  hit?: Hit;
  over?: number;
  swing?: number;
  own?: boolean;
  miss?: Take;
  ground?: Take;
  fade?: number;
  early?: number;
  both?: boolean;
  of?: BrawlMove;
  back?: number;
}

const GESTURES = new Set(['slip_left', 'slip_right', 'duck']);
const WAY: Record<string, [number, number]> = { back: [0, 1], forward: [0, -1], left: [-1, 0], right: [1, 0] };
const drawn = new WeakMap<BrawlMove, Drawn>();
export const drawnOf = (m: BrawlMove | null) => (m ? drawn.get(m) : undefined);

function live(m: BrawlMove, like: Partial<Take>, pose: (r: Rig, t: number) => void, I = m.impact ?? 0): Take {
  const D = Math.max(0.05, m.seconds), impact = I > 0 ? clamp(I, 0.02, D - 0.02) : 0;
  return { dur: D, loop: false, windup: 0, impact, hand: 1, reach: 0, recorded: false, ...like, pose: (r, u) => pose(r, u * D) };
}

const rests = new WeakMap<Take, Rig>();
function restOf(lib: Library, k: Take) {
  let r = rests.get(k);
  if (!r) { r = new Rig(lib.joints); k.pose(r, 0); rests.set(k, r); }
  return r;
}

let count = 0;
const crosses = (c: string) => BLOWS[c]?.shape === 'straight' && BLOWS[c].hand === 1;
const spares = new WeakMap<Library, Rig>();
const scratch = (lib: Library) => { let r = spares.get(lib); if (!r) spares.set(lib, (r = new Rig(lib.joints))); return r; };

export function draw(lib: Library, m: BrawlMove | null, was: Take | null | undefined, warp: Warp): Take | null | undefined {
  if (!m || m.reel) return was;
  const d = choose(lib, m, was ?? undefined, warp);
  if (!d) return was;
  d.ground = (m.take && m.take !== m.clip ? lib.get(m.clip) : was) ?? undefined;
  if (m.take === 'ko_spin' && d.take.recorded && d.take.travel && d.ground?.travel && Math.abs(d.take.travel.dist - d.ground.travel.dist) < 0.05) d.ground = d.take;
  if (d.take !== d.ground && d.ground?.travel && d.take.recorded && !d.take.travel && d.swing !== undefined) d.take.travel = d.ground.travel;
  drawn.set(m, d);
  return d.take;
}

export const groundOf = (m: BrawlMove, k: Take) => drawn.get(m)?.ground ?? k;

function choose(lib: Library, m: BrawlMove, was: Take | undefined, warp: Warp): Drawn | undefined {
  const a = aboutOf(m), c: string = m.clip, D = Math.max(0.05, m.seconds);
  let name = (m.take ?? c).replace(/^melee_/, '').replace(/^dodge_(slip_|duck)/, '$1');
  const n = a?.n ?? count++, vary = ((n * 0.618034) % 1);
  let exact = lib.take(name);
  const own = lib.take(c);
  const home = lib.get('guard')!;

  if (name === 'feint') return undefined;
  if (GESTURES.has(name)) {
    const g = name as Gesture, peak = clamp(m.impact ?? D * 0.3, 0.06, D - 0.1);
    if (exact) return { take: evade(lib, m, exact, name, peak), fade: 0.06 };
    return { take: live(m, {}, (r, t) => { home.pose(r, 0); gesture(r, g, t < peak ? (0.3 * t) / peak : 0.3 + (0.7 * (t - peak)) / (D - peak)); }, 0), fade: 0.06 };
  }
  if (!was) return undefined;

  if (c.startsWith('knockdown_')) {
    if (name !== 'ko_spin') return undefined;
    const fall = lib.get(c)!;
    if (exact && c === 'knockdown_back' && own) return { take: { ...exact, floor: true, after: exact.after ?? own.after } };
    if (own) return { take: own };
    const dir = (a?.across ?? 0) > 0 ? 1 : -1;
    return { take: { ...fall, pose: (r, u) => spinFall(r, fall, u, dir) } };
  }
  if (was.floor) return undefined;

  const I = clamp(m.impact ?? 0.1, 0.02, D - 0.02);
  if (/^(hit|stagger|block_hit)/.test(c) || name === 'guard_break' || name === 'parry' || name === 'whiff') {
    if (name === 'whiff') {
      if (!exact) return { take: live(m, { hand: was.hand }, (r, t) => { home.pose(r, 0); whiff(r, was.hand, t, D, 1); }, I) };
      const spec = BLOWS[c], prior = flying.mine, pd = prior?.clip === c ? drawn.get(prior) : undefined;
      if (!spec) return { take: exact };
      const hand = crosses(c) ? 1 : pd?.take.hand ?? own?.hand ?? spec.hand, k = crosses(c) ? exact : missFor(lib, c, hand);
      if (k) {
        return { take: live(m, { hand, recorded: true }, (r, t) => k.pose(r, (k.impact + (t / D) * (k.dur - k.impact)) / k.dur), I), fade: 0.06 };
      }
      if (pd?.swing !== undefined && prior?.impact !== undefined) {
        const P0 = prior.impact, tail = prior.seconds - P0;
        return { take: live(m, { hand: pd.take.hand, recorded: pd.take.recorded }, (r, t) => pd.take.pose(r, clamp((P0 + ease(0, D, t) * tail) / prior.seconds)), I), swing: pd.swing, own: pd.own, of: prior, fade: 0.06 };
      }
      return { take: live(m, { hand: spec.hand }, (r, t) => { home.pose(r, 0); whiff(r, spec.hand, t, D, 1); }, I) };
    }
    const alt = name === 'parry' ? lib.take('parry_left') : undefined;
    if (name === 'parry' && (exact || alt) && (c !== 'block_hit' || a?.across || a?.heavy || a?.low)) { name = c; exact = own; }
    else if (alt) exact = parryFor(lib, m) ?? exact;
    const kind: Kind = name === 'guard_break' ? 'break' : name === 'parry' ? 'parry' : c.startsWith('block') ? 'guard' : c === 'hit_body' ? 'body' : 'head';
    const way = /left|right|forward/.exec(c)?.[0] ?? 'back';
    let [x, z] = a?.push ?? WAY[way];
    if (a?.push && kind === 'head') { x = x * 0.6 + WAY[way][0] * 0.4; z = z * 0.6 + WAY[way][1] * 0.4; const l = Math.hypot(x, z) || 1; x /= l; z /= l; }
    const hard = c.startsWith('stagger');
    const hit: Hit = { kind, x, z, lift: a?.lift ?? 0, force: (0.65 + 0.6 * (a?.force ?? 0.5)) * Math.min(1, m.weight ?? 1), hard, vary: n % 4, I, D };
    const base = kind === 'guard' || kind === 'parry' ? lib.get('block')! : home;
    const rec = exact ?? (kind === 'break' || kind === 'parry' ? undefined : own);
    const ahead = (k: Take, d: Drawn, then?: (r: Rig, t: number) => void) => {
      const legs = k.travel && kind === 'head' && k === own ? scratch(lib) : undefined;
      d.take = live(m, { recorded: k.recorded, travel: k.travel, hand: k.hand }, (r, t) => {
        const s = t + (d.early ?? 0) * (1 - ease(0, D, t));
        k.pose(r, warp(k, m, s) / k.dur);
        if (legs && s > t + 1e-4) {
          k.pose(legs, warp(k, m, t) / k.dur);
          r.root.copy(legs.root); r.local[0].copy(legs.local[0]);
          for (let i = 16; i < 24; i++) r.local[i].copy(legs.local[i]);
          r.fk();
        }
        then?.(r, t);
      }, I);
      return d;
    };
    if (rec?.shelled && kind === 'parry') return ahead(rec, { take: rec, hit, over: 0 });
    if (rec && kind === 'parry') {
      const shell = restOf(lib, base), d: Drawn = { take: rec, hit, over: 0, back: 0 };
      return ahead(rec, d, (r, t) => {
        const k = Math.max(1 - ease(0, I, t), (d.back ?? 0) * ease(D * 0.55, D, t));
        if (k > 0.001) r.blend(shell, k).fk();
      });
    }
    if (rec && kind === 'break') {
      const side = clamp(x, -0.8, 0.8);
      return ahead(rec, { take: rec, hit, over: 0 }, (r, t) => lean(r, side * ease(0, I * 1.5, t) * (1 - ease(D * 0.4, D, t))));
    }
    if (rec) return ahead(rec, { take: rec, hit, over: kind === 'guard' ? (c === 'block_hit' ? 0.3 : 0.12) : kind === 'body' ? 0.15 : hard ? 0.2 : 0.22 });
    if (kind === 'guard') { const g = lib.take('block_hit'); if (g) return ahead(g, { take: g, hit, over: 0.9 }); }
    const back = kind === 'head' && way !== 'forward' ? lib.take(hard ? 'stagger' : 'hit_back') : undefined;
    if (back) {
      const rest = restOf(lib, back);
      const d = ahead(back, { take: back, hit, over: 0.65 }, (r) => redirect(r, rest, x));
      d.take.recorded = false; d.take.travel = undefined;
      return d;
    }
    return { take: live(m, {}, (r) => base.pose(r, 0), I), hit, over: 1 };
  }

  const answer = !a?.mine && (name === 'enemy_counter' || name === 'counter_hook' || (a?.counter && name === c)) ? counterFor(lib, m, c) : undefined;
  if (answer) { name = 'enemy_counter'; exact = answer; }
  if (name === 'counter_hook' && !exact && own) { name = c; exact = own; }
  const unfit = !answer && name === 'enemy_counter' && !!exact && exact !== lib.take('counter_cross') && !!BLOWS[c] && !crosses(c);
  if (unfit) {
    if (BLOWS[c].hand === 0 && lib.take('counter_hook')) exact = undefined;
    else { name = c; exact = own; }
  }
  if (name === 'enemy_counter' && (!exact || exact === lib.take('counter_cross'))) {
    const under = BLOWS[c] ?? BLOWS.enemy_jab;
    if (under.hand === 0) { name = 'counter_hook'; exact = lib.take(name); }
    else if (under.shape === 'hook') { if (own) { name = c; exact = own; } }
    else exact = lib.take('counter_cross');
  }
  const spec = answer ? BLOWS[c] : BLOWS[name] ?? BLOWS[c];
  if (!spec || m.impact === undefined) return undefined;
  const swing = spec.shape === 'straight' || spec.shape === 'jab' || spec.shape === 'shove' ? 0.2 : spec.shape === 'uppercut' ? 0.3 : 1;
  const slow = !a?.mine && I > 0.36;
  const W = clamp(m.windup ?? I - 0.13, 0.01, I - 0.02);
  const b: Beat = { W, I, D, slow };
  const fade = Math.min(0.1, Math.max(0.05, I * 0.6));
  const rec = exact ?? (BLOWS[name] && name !== c ? undefined : own ?? (was.recorded && name === c && c !== 'hook_heavy' && !unfit ? was : undefined));
  const miss = name !== c && name !== 'enemy_counter' ? undefined : crosses(c) && !answer ? lib.take('whiff') : missFor(lib, c, rec?.hand ?? spec.hand);
  const wide = name.startsWith('counter') || name === 'enemy_haymaker' || name === 'enemy_shove' || (name === 'enemy_counter' && exact === lib.take('counter_cross'));
  if (rec) {
    if (rec.reach <= 0) return undefined;
    return { take: live(m, { hand: rec.hand, reach: rec.reach, recorded: true }, (r, t) => driveBlow(r, rec, b, t, vary, swing, wide ? 0.4 : undefined), I), swing, own: true, miss, fade, both: name === 'enemy_shove' };
  }
  const heavy = name === 'enemy_haymaker' ? lib.take('haymaker') : undefined;
  if (heavy) return { take: live(m, { hand: heavy.hand, reach: heavy.reach, recorded: true }, (r, t) => driveBlow(r, heavy, b, t, vary, swing, 0.4), I), swing, own: true, miss, fade };
  const donor = spec.donor ? lib.take(spec.donor) : undefined;
  return { take: live(m, { hand: spec.hand, reach: was.reach || 0.68, recorded: true }, (r, t) => drawBlow(r, spec, b, t, home, donor, vary), I), swing, miss, fade, both: spec.shape === 'shove' };
}
