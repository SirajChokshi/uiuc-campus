import type { Baked, Clip } from '../anims.ts';
import type { Animator, Layer } from '../motion.ts';
import { WORLD } from '../motionfx/controls.ts';
import type { Rig } from '../rig.ts';

export const WAVES = ['greet_wave_small', 'greet_wave_easy', 'greet_wave_high', 'greet_wave_both'];
export const CHEERS = ['greet_cheer_burst', 'greet_clap_eager', 'greet_cheer_reach', 'greet_cheer_open', 'greet_clap_steady', 'greet_cheer_lively'];

type Greet = Clip & { greet?: string; as?: string };
type Kind = 'cheer' | 'clap' | 'cheer_pump';
interface Cast { waves: (Baked | undefined)[]; decks: Record<Kind, Baked[]>; turns: Record<Kind, number> }

const hash = (seed: number, k: number) => { const x = Math.sin(seed * 91.7 + k * 12.9898) * 43758.5453; return x - Math.floor(x); };
const casts = new WeakMap<Map<string, Baked>, Cast | null>();
const kindOf = (n: string): Kind => (n.includes('_clap_') ? 'clap' : 'cheer');

function castOf(clips: Map<string, Baked>) {
  let cast = casts.get(clips);
  if (cast !== undefined) return cast;
  cast = null;
  const own = (n: string, as: string, name = as): Baked[] => {
    const b = clips.get(n);
    return b ? [{ ...b, clip: { ...b.clip, name, greet: n, as } as Greet }] : [];
  };
  const waves = WAVES.map((n) => own(n, 'wave')[0]);
  const decks: Record<Kind, Baked[]> = {
    cheer: CHEERS.flatMap((n) => own(n, 'cheer', kindOf(n))),
    clap: CHEERS.filter((n) => kindOf(n) === 'clap').flatMap((n) => own(n, 'clap')),
    cheer_pump: own('greet_cheer_burst', 'cheer_pump').concat(own('greet_cheer_reach', 'cheer_pump')),
  };
  if (waves.some(Boolean) || decks.cheer.length) {
    if (decks.cheer.length) for (const n of ['cheer_jump', 'cheer_pump']) { const b = clips.get(n); if (b) decks.cheer.splice(n === 'cheer_jump' ? 2 : decks.cheer.length, 0, { ...b, clip: { ...b.clip, as: 'cheer' } as Greet }); }
    cast = { waves, decks, turns: { cheer: 0, clap: 0, cheer_pump: 0 } };
  }
  casts.set(clips, cast);
  return cast;
}

const spots = new WeakMap<Animator, { x: number; z: number }>();
function gapOf(a: Animator) {
  const s = spots.get(a), to = s && ((a.ctl?.look ? a.ctl.target() : null) ?? WORLD.hero ?? WORLD.riding);
  return to ? Math.hypot(to.x - s!.x, to.z - s!.z) : undefined;
}
const sizes = new WeakMap<Animator, number>();

const sizeFor = (gap: number) => (gap < 4.5 ? 0 : gap < 11 ? 1 : 2);

function waveFor(cast: Cast, seed: number, size: number) {
  const bold = hash(seed, 7);
  const pick = size === 0 ? (bold < 0.7 ? 0 : 1) : size === 1 ? (bold < 0.2 ? 0 : bold < 0.65 ? 1 : 2) : bold < 0.55 ? 2 : 3;
  for (let d = 0; d < WAVES.length; d++) { const w = cast.waves[pick - d] ?? cast.waves[pick + d]; if (w) return w; }
  return undefined;
}

function deal(cast: Cast, kind: Kind, not?: Baked) {
  const deck = cast.decks[kind];
  if (!deck.length) return undefined;
  let b = deck[cast.turns[kind]++ % deck.length];
  if (b === not && deck.length > 1) b = deck[cast.turns[kind]++ % deck.length];
  return b;
}

const isKind = (n: string): n is Kind => n === 'cheer' || n === 'clap' || n === 'cheer_pump';

export function varyGreeting(clips: Map<string, Baked>, a: Animator, dt: number) {
  const L = a.layer;
  if (L && L.at <= dt) {
    const n = L.clip.clip.name;
    if ((n === 'wave' || isKind(n)) && !(L.clip.clip as Greet).as) {
      const cast = castOf(clips), b = cast && (isKind(n) ? deal(cast, n) : waveFor(cast, a.whim, sizeFor(gapOf(a) ?? 30)));
      if (b) { L.clip = b; L.row = b.start; }
    }
  }
  const cur = a.cur, c = cur.clip as Greet, asked = a.shown;
  if (asked !== 'wave' && !isKind(asked)) return;
  const cast = castOf(clips);
  if (!cast || a.clock) return;
  const shot = a.shotLength > 0;
  if (asked === 'wave') {
    const known = gapOf(a), gap = known ?? 30, was = c.greet ? sizes.get(a) ?? -1 : -1;
    let size = sizeFor(gap);
    if (was >= 0 && Math.abs(size - was) === 1 && sizeFor(gap + (size > was ? -1 : 1)) === was) size = was;
    if (size === was) return;
    const b = waveFor(cast, a.whim, size);
    if (!b) return;
    sizes.set(a, known === undefined ? -1 : size);
    if (b === cur) return;
    if (was >= 0) { a.cut++; a.cutDur = 0.4; } else if (!shot) a.time = hash(a.whim, 3) * b.clip.dur;
    a.cur = b;
    return;
  }
  if (c.as !== asked) {
    const b = deal(cast, asked);
    if (!b) return;
    a.cur = b;
    if (!shot) a.time = (b.clip as Greet).greet ? 0.1 + hash(a.whim, 5) * 0.2 : hash(a.whim, 5) * b.clip.dur;
    return;
  }
  if (!shot && dt > 0 && dt < 0.5) {
    const every = c.greet ? c.dur : c.dur * Math.max(1, Math.round(2.5 / c.dur));
    if (Math.floor((a.time + dt) / every) > Math.floor(a.time / every)) {
      const b = deal(cast, asked, cur);
      if (b && b !== cur) { a.cur = b; a.time = 0; a.cut++; a.cutDur = 0.25; }
    }
  }
}

export function greetPose(a: Animator, r: Rig, x: number, z: number) {
  if (a.hero) return;
  const s = spots.get(a);
  if (s) { s.x = x; s.z = z; } else spots.set(a, { x, z });
  const c = a.cur;
  if (!(c.clip as Greet).greet) return;
  c.clip.pose(r.reset(), Math.min(1, Math.max(0, (a.rowB - c.start) / c.frames)));
  r.fk();
}

export function greetLayer(L: Layer, r: Rig) {
  const c = L.clip;
  if (!(c.clip as Greet).greet) return false;
  c.clip.pose(r.reset(), Math.min(1, Math.max(0, (L.row - c.start) / c.frames)));
  r.fk();
  return true;
}
