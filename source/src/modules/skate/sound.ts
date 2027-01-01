import type { AudioService, SoundHandle } from '../audio/api.ts';
import { clamp, damp, type Ground } from './ride.ts';

class Layer {
  private h: SoundHandle | null = null;
  private name = '';
  private vol = 0;
  private idle = 0;
  private pitch = 1;
  set(a: AudioService, name: string, vol: number, pitch: number, dt: number) {
    if (this.h && name !== this.name && vol > 0.01) {
      this.vol -= this.vol * damp(22, dt);
      if (this.vol > 0.06) { this.h.setVolume(this.vol); return; }
      this.stop();
    }
    this.vol += (vol - this.vol) * damp(vol > this.vol ? 16 : 24, dt);
    if (!this.h) {
      if (vol < 0.02 || !a.ready) return;
      this.name = name;
      this.h = a.loop(name, { volume: this.vol });
    }
    this.h.setVolume(this.vol);
    this.h.setPitch((this.pitch = pitch));
    this.idle = vol < 0.02 ? this.idle + dt : 0;
    if (this.idle > 1.5) this.stop();
  }
  rest(a: AudioService, dt: number) { if (this.h) this.set(a, this.name, 0, this.pitch, dt); }
  stop() { this.h?.stop(); this.h = null; this.vol = this.idle = 0; }
}

const ROLL: Record<Ground, [string, string]> = {
  smooth: ['road_concrete', 'road_noise'], rough: ['road_pavers', 'road_rough'], loose: ['road_gravel', 'road_rough'],
  soft: ['road_grass', 'skid_dirt'], water: ['road_wade', 'skid_dirt'],
};
const STEP: Record<Ground, string> = { smooth: 'step_concrete', rough: 'step_brick', loose: 'step_gravel', soft: 'step_grass', water: 'step_water' };

export class SkateSound {
  private a: AudioService | undefined;
  private rng: () => number;
  private roll = new Layer(); private hum = new Layer(); private grind = new Layer(); private drag = new Layer(); private wind = new Layer();
  private run = 0;
  private gap = 1.6;
  private second = -1;
  private later: { t: number; f: () => void }[] = [];

  constructor(a: AudioService | undefined, rng: () => number) { this.a = a; this.rng = rng; }

  private pick(n: string, alt: string) { return this.a?.has(n) ? n : alt; }
  private shot(n: string, volume = 1, pitch = 1, jitter = 0.07) {
    this.a?.play(n, { volume: volume * (0.9 + this.rng() * 0.2), pitch: pitch * (1 + (this.rng() * 2 - 1) * jitter) });
  }
  private after(t: number, f: () => void) { this.later.push({ t, f }); }

  update(dt: number, ground: Ground, key: string, speed: number, rolling: boolean, grinding: boolean, drag: number, metal: boolean) {
    if (this.later.length) this.due(dt);
    const a = this.a;
    if (!a) return;
    const k = clamp(speed / 11), on = rolling ? clamp((speed - 0.3) / 2.5) : 0, hard = ground === 'smooth' || ground === 'rough';
    const [n, alt] = ROLL[ground];
    this.roll.set(a, this.pick(n, alt), on * (0.6 + 0.9 * k), 0.8 + k * 0.8, dt);
    this.hum.set(a, 'road_noise', hard ? on * k * 0.7 : 0, 1.3 + k * 0.8, dt);
    this.grind.set(a, metal ? 'scrape_loop' : this.pick('grind_wall', 'scrape_loop'), grinding ? 0.75 : 0, 1.15 + k * 0.4, dt);
    this.drag.set(a, hard ? this.pick('tire_scrub', 'skid') : this.pick('skid_grass', 'skid_dirt'), drag * clamp(speed / 5) * 0.7, 1.5, dt);
    this.wind.set(a, this.pick('speed_wind', 'amb_wind'), clamp((speed - 8) / 6) * 0.45, 1, dt);
    if (rolling && /sidewalk|concrete/.test(key) && speed > 1.5) {
      this.run += speed * dt;
      if (this.second >= 0 && (this.second -= speed * dt) < 0) this.knock(k * 0.75);
      if (this.run > this.gap) { this.run = 0; this.gap = 1.4 + this.rng() * 0.5; this.knock(k); this.second = 0.4; }
    }
  }

  private due(dt: number) { this.later = this.later.filter((l) => ((l.t -= dt) > 0 ? true : (l.f(), false))); }

  fade(dt: number) {
    const a = this.a;
    if (a) for (const l of [this.roll, this.hum, this.grind, this.drag, this.wind]) l.rest(a, dt);
  }

  private knock(k: number) { this.shot('step_wood', 0.35 + k * 0.5, 0.75, 0.12); }

  private soft = (g: Ground) => g === 'soft' || g === 'loose';
  mount() { this.later = []; this.shot('cloth', 0.6); this.after(0.13, () => { this.shot('impact_wood', 0.5, 1.2); this.shot('step_wood', 1.2, 0.8); }); }
  off(cut = false) { this.later = []; if (cut) this.stop(); this.shot('cloth', 0.7); this.shot('step_wood', 0.9, 1.2); }
  push(g: Ground) { this.shot(STEP[g], 0.7, 1.05, 0.1); if (g === 'soft') this.shot(this.pick('stride_soft', 'step_grass'), 0.8); }
  pop(full: boolean) { this.shot('impact_wood', full ? 0.85 : 0.7, 1.65); this.shot('step_wood', 2, 1.25); }
  flip(grab: boolean) { this.shot(grab ? 'step_wood' : 'whoosh', grab ? 1 : 0.4, grab ? 1.4 : 1.5, 0.12); }
  catch() { this.shot('step_wood', 1.3, 1.15); }
  land(g: Ground, impact: number, speed: number) {
    const k = clamp((impact - 3) / 12, 0.1, 1);
    if (this.soft(g)) { this.shot(this.pick('touchdown_soft', 'land'), 0.6 + k * 0.7); this.shot(STEP[g], 1.3, 0.8); return; }
    this.shot('impact_wood', 0.4 + k * 0.6, 1.3 - k * 0.25);
    this.shot('step_wood', 1.2 + k, 0.95);
    this.shot(this.pick('bump_bike', 'land'), 0.6 + k * 0.8, 1.2);
    this.after(clamp(0.4 / Math.max(speed, 4), 0.04, 0.08), () => this.shot('step_concrete', 0.8 + k, 1.3));
    if (impact > 10) this.shot(this.pick('touchdown_hard', 'land'), 0.3 + k * 0.5);
  }
  lock(metal: boolean) { this.shot(metal ? 'impact_metal' : this.pick('hit_masonry', 'bump'), metal ? 0.5 : 0.55, 1.6); this.shot('step_wood', 1.2, 1); }
  manual() { this.shot('step_wood', 0.8, 0.9); }
  lip() { this.shot(this.pick('bump_bike', 'bump'), 0.9); this.shot('step_wood', 1.2, 0.85); }
  bump(force: number) { this.shot('impact_wood', clamp(force / 6, 0.3, 0.9), 1.1); }
  warn() { this.shot('step_wood', 0.9, 0.7); this.after(0.14, () => this.shot('step_wood', 0.8, 0.75)); }
  end() { this.shot('step_wood', 0.8, 1.1); }
  refuse() { this.shot('back', 0.5, 1, 0); }
  bail(hard: boolean, water: boolean) {
    if (water) { this.shot('splash_big', 0.8); return; }
    this.shot('impact_wood', hard ? 0.8 : 0.5, 1.25);
    if (hard) this.after(0.18, () => this.shot('body_fall', 1)); else this.shot('body_fall', 0.45);
  }
  clatter(k: number) { this.shot('step_wood', 0.6 + clamp(k / 3), 1.05, 0.12); }
  sketchy() { this.shot(this.pick('stride_soft', 'step_concrete'), 1.1, 0.9); this.after(0.12, () => this.shot('impact_wood', 0.35, 1.4)); }
  bank(count: number, crowd: boolean) {
    if (count > 1) this.shot('collect', 0.25 + Math.min(count, 8) * 0.03, 0.9 + Math.min(count, 8) * 0.05, 0);
    if (crowd && count >= 4) this.shot('cheer', clamp(count / 12, 0.3, 0.7));
  }
  stop() { for (const l of [this.roll, this.hum, this.grind, this.drag, this.wind]) l.stop(); this.later = []; }
}
