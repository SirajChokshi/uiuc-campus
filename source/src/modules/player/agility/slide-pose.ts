import type { AgileMove, AgilePose, AgileSteer } from '../../characters/api.ts';
import type { SlideEnd } from './api.ts';

export const MOVES = { enter: 0.27, run: 0.4, stop: 0.6, jump: 0.6, bonk: 0.6 };
export const LEAD = 0.2;

const OUT: Record<SlideEnd, [AgileMove, number] | null> = {
  run: ['slide_exit_run', MOVES.run],
  stop: ['slide_exit_idle', MOVES.stop],
  jump: ['slide_jump', MOVES.jump],
  bonk: ['slide_bonk', MOVES.bonk],
  air: null,
  cut: null,
};

export class SlidePose {
  readonly steer: AgileSteer = { speed: 0, lean: 0, grade: 0, vy: 0 };
  private pose: AgilePose | null;
  private move: AgileMove | null = null;
  private left = 0;
  private end: SlideEnd | null = null;
  private age = 0;
  private led = false;

  constructor(pose: AgilePose | null) { this.pose = pose; }

  get on() { return this.move !== null; }
  get ending() { return this.move ? this.end : null; }
  get leading() { return this.led; }
  get shown() { return this.age; }

  private play(m: AgileMove, seconds: number, fade: number) {
    const p = this.pose;
    if (!p) return 0;
    const s = p.play(m, seconds ? { seconds, fade } : { fade });
    if (s > 0) { this.move = m; this.left = s; this.age = 0; p.steer(this.steer); }
    return s > 0 ? s : 0;
  }

  begin(landed: boolean) {
    this.end = null; this.led = false;
    if (this.play('slide_enter', landed ? 0.2 : MOVES.enter, landed ? 0.12 : 0.15)) return;
    if (!this.play('slide_loop', 0, 0.12)) this.stop(0.1);
  }

  lead(on: boolean) {
    if (on === this.led || !this.move) return;
    this.led = on;
    if (on) { if (!this.play('slide_exit_run', MOVES.run, 0.1)) this.led = false; }
    else if (!this.play('slide_loop', 0, 0.15)) this.stop(0.2);
  }

  finish(why: SlideEnd, seconds = 0) {
    const o = OUT[why], led = this.led && this.move === 'slide_exit_run';
    this.end = why; this.led = false;
    if (led && why === 'run') return;
    if (!o || !this.play(o[0], seconds || o[1], why === 'jump' || why === 'bonk' ? 0.05 : 0.1)) this.stop(why === 'cut' ? 0.15 : 0.25);
  }

  tick(dt: number) {
    const p = this.pose;
    if (!p || !this.move) return;
    if (p.showing && p.showing !== this.move && !p.showing.startsWith('slide_')) { this.move = this.end = null; this.led = false; return; }
    this.left -= dt; this.age += dt;
    p.steer(this.steer);
    if (this.move === 'slide_jump' && p.showing === 'slide_jump' && this.age < 2) return;
    if (this.left > 0 || this.move === 'slide_loop' || this.led) return;
    if (this.move === 'slide_enter') { if (!this.play('slide_loop', 0, 0.1)) this.stop(0.2); return; }
    this.stop(0.15);
  }

  stop(fade = 0.2) {
    if (this.move && this.pose && (!this.pose.showing || this.pose.showing.startsWith('slide_'))) this.pose.stop(fade);
    this.move = this.end = null; this.led = false;
  }
}
