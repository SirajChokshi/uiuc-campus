import { yawFromDir } from '../../../core/geo.ts';
import type { Anim } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { onceFor } from '../reactions/anims.ts';
import type { Crowd } from '../reactions/crowd.ts';
import type { Act } from '../reactions/mind.ts';

interface Stay { len: number; from: number; next: number; last: Anim | null }
const stays = new WeakMap<Act, Stay>();
const drawn = new WeakMap<object, number>();
const GESTURES: readonly Anim[] = ['point', 'talk', 'shake_head', 'shrug'];

export function stay(c: Crowd, a: Agent, act: Act) {
  const scene = act.scene as object | null, nth = scene ? drawn.get(scene) ?? 0 : a.id;
  if (scene) drawn.set(scene, nth + 1);
  const nosy = a.mind?.nosy ?? 0.5, len = nth % 4 === 0 ? c.r(11, 13) : 3.5 + nosy * 3 + c.r(0, 2.5);
  stays.set(act, { len, from: -1, next: c.r(0.5, 2.5), last: null });
  act.len = Math.min(act.len, len + 6);
}

export function watchOn(c: Crowd, a: Agent, act: Act) {
  const s = stays.get(act);
  if (!s) return false;
  if (act.go) return true;
  if (s.from < 0) s.from = act.t;
  const stood = act.t - s.from;
  if (stood >= s.len) { c.end(a); return true; }
  if (act.kind === 'gawk' && stood >= s.next && c.now > act.poseUntil + 0.8) {
    const i = Math.floor(c.rng() * GESTURES.length), g = GESTURES[GESTURES[i] === s.last ? (i + 1) % GESTURES.length : i];
    s.last = g; s.next = stood + c.r(3.5, 6);
    c.flash(act, g, 2);
  }
  return true;
}

const WATCHING = new Set(['gawk', 'gape', 'film', 'report', 'watch', 'avoid', 'point']);
interface Pal { of: Act; anim: Anim; until: number; next: number }
const pals = new WeakMap<Agent, Pal>();

export function beside(c: Crowd, a: Agent, lead: Agent) {
  const act = lead.reaction ? lead.mind!.act : null;
  if (!act || !WATCHING.has(act.kind)) return;
  const p = a.position, now = c.now;
  if (Math.abs(act.lx - p.x) + Math.abs(act.lz - p.z) > 1) a.face = yawFromDir(act.lx - p.x, act.lz - p.z);
  let w = pals.get(a);
  if (w?.of !== act) pals.set(a, w = { of: act, anim: 'idle', until: 0, next: now + c.r(0.8, 3) });
  if (now >= w.next) {
    w.anim = c.rng() < 0.6 ? 'talk' : 'point';
    w.until = now + (onceFor(w.anim) ?? 2.2);
    w.next = w.until + c.r(2.5, 5);
  }
  if (now < w.until) a.anim = w.anim;
}
