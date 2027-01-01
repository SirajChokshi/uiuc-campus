import type { Anim, Character, OneShotOptions } from '../../characters/api.ts';
import type { Spread } from './rig-lens.ts';

export interface Pose {
  name: string;
  clips: readonly Anim[];
  hold?: number;
  spread?: Spread;
}

export const POSES: readonly Pose[] = [
  { name: 'Natural', clips: [] },
  { name: 'Wave', clips: ['wave'], spread: { left: 0.7, right: 0.3, up: 0.46, down: 0.3, fore: 0.1 } },
  { name: 'Cheer', clips: ['cheer', 'cheer_pump'], spread: { left: 0.72, right: 0.62, up: 0.52, down: 0.34, fore: 0.25 } },
  { name: 'Fist pump', clips: ['cheer_pump'], spread: { left: 0.58, right: 0.26, up: 0.46, down: 0.3, fore: 0.12 } },
  { name: 'Confident', clips: ['hands_on_hips'], spread: { left: 0.43, right: 0.43, up: 0.2, down: 0.7, fore: 0 } },
  { name: 'Surprised', clips: ['gasp', 'startle'], hold: 0.5, spread: { left: 0.28, right: 0.24, up: 0.2, down: 0.4, fore: 0.1 } },
  { name: 'Dance', clips: ['dance', 'clap'], spread: { left: 0.7, right: 0.44, up: 0.28, down: 0.4, fore: 0.15 } },
];

export interface Chosen { pose: Pose; clip: Anim | null; seconds: number; loop: boolean }
type Info = (a: Anim) => { duration: number; loop: boolean } | null | undefined;

export function available(info: Info | undefined): Chosen[] {
  const out: Chosen[] = [];
  for (const pose of POSES) {
    if (!pose.clips.length) { out.push({ pose, clip: null, seconds: 0, loop: true }); continue; }
    for (const clip of pose.clips) {
      const c = info?.(clip);
      if (c && c.duration > 0) { out.push({ pose, clip, seconds: c.duration, loop: c.loop }); break; }
    }
  }
  return out;
}

export const poseIndex = (i: number, n: number) => (n > 0 && Number.isFinite(i) ? ((Math.round(i) % n) + n) % n : 0);

interface Layer { at: number; length: number; rate: number; clip: { clip: { name: string } } }
type Look = { x: number; y: number; z: number } | (() => { x: number; y: number; z: number } | null | undefined) | null;
interface Animator { layer?: Layer | null; shotLength?: number; ctl?: { look: Look } | null }
const animatorOf = (c: Character) => (c as unknown as { m?: { anim?: Animator } }).m?.anim;

const HOLD = 60;
const PHONE = /^(phone|film)/;

export class Poser {
  private c: Character | null = null;
  private now: Chosen | null = null;
  private mine: Layer | null = null;
  private frozen = false;
  private left = 0;
  private wait = 0;
  private gaze: Look = null;
  private before: Look = null;
  private unhook: (() => void) | null = null;
  private play: ((a: Anim | null, o?: OneShotOptions) => number) | null = null;

  begin(c: Character, gaze: () => { x: number; y: number; z: number }) {
    if (this.c === c) return;
    this.end();
    this.c = c;
    const A = animatorOf(c);
    if (c.oneShot) {
      const inner = c.oneShot, own = Object.hasOwn(c, 'oneShot');
      let on = true;
      this.play = (a, o) => inner.call(c, a, o);
      const outer = (a: Anim | null, o?: OneShotOptions) => (on && a && PHONE.test(a) ? 0 : inner.call(c, a, o));
      c.oneShot = outer;
      this.unhook = () => {
        on = false;
        if (c.oneShot !== outer) return;
        if (own) c.oneShot = inner; else delete c.oneShot;
      };
    }
    if (c.lookAt) {
      this.before = A?.ctl?.look ?? null;
      this.gaze = gaze;
      c.lookAt(gaze);
    }
    this.stow();
  }

  private stow() {
    const A = this.c && animatorOf(this.c), L = A?.layer;
    if (A && L && L !== this.mine && PHONE.test(L.clip.clip.name) && L.length - L.at > 0.25) A.layer = { ...L, length: L.at + 0.2 };
  }

  update(want: Chosen | undefined, dt: number) {
    const c = this.c;
    if (!c || !this.play) return;
    const A = animatorOf(c);
    this.stow();
    if (this.gaze && A?.ctl && A.ctl.look !== this.gaze) { if (A.ctl.look) this.before = A.ctl.look; c.lookAt?.(this.gaze); }
    if (want !== this.now) { this.drop(); this.now = want ?? null; this.wait = 0; }
    const w = this.now;
    if (!w?.clip) return;
    const L = this.mine;
    if (L && A?.layer === L) {
      L.length = L.at + HOLD;
      const t = w.seconds * (w.pose.hold ?? 0.5);
      if (!w.loop && (this.frozen || L.at * L.rate >= t)) { this.frozen = true; L.rate = t / L.at; }
      return;
    }
    if (!A && (this.left -= dt) > 0) return;
    if (L) { this.mine = null; this.wait = 0.4; }
    if (A?.shotLength) { this.wait = 0.3; return; }
    if ((this.wait -= dt) > 0) return;
    const secs = this.play(w.clip, { upper: true, seconds: w.loop ? HOLD : w.seconds });
    this.frozen = false;
    if (secs > 0) { this.mine = A?.layer ?? null; this.left = w.loop ? secs - 1 : secs + 1.5; }
    else this.wait = 0.5;
  }

  private drop() {
    const A = this.c && animatorOf(this.c);
    if (this.play && ((this.mine && A?.layer === this.mine) || (!A && this.left > 0))) this.play(null);
    this.mine = null; this.left = 0;
  }

  end() {
    const c = this.c;
    if (!c) return;
    this.drop();
    this.unhook?.();
    const A = animatorOf(c);
    this.stow();
    if (this.gaze && (!A || A.ctl?.look === this.gaze)) c.lookAt?.(this.before);
    this.c = this.now = this.unhook = this.play = this.gaze = this.before = null;
    this.wait = 0;
  }
}
