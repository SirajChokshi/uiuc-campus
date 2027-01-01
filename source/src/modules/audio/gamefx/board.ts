
import { clamp, damp, type Ground } from '../../skate/ride.ts';
import { SkateSound } from '../../skate/sound.ts';
import type { AudioService } from '../api.ts';
import type { SoundDef } from '../catalog.ts';
import type { Loop, Mixer } from '../mixer.ts';
import { BOARD_SOUNDS } from './catalog.ts';
import { foleyOf, mixerOf, type Foley } from './index.ts';

interface Voice { bank: Foley; mixer: Mixer }

class Roll {
  private h: Loop | null = null;
  private vol = 0;
  private idle = 0;
  set(m: Mixer | null, def: SoundDef | null, vol: number, pitch: number, dt: number) {
    if (this.h && vol > 0.01 && def !== this.h.def) {
      this.vol -= this.vol * damp(22, dt);
      if (this.vol > 0.06) { this.h.setVolume(this.vol); return; }
      this.stop();
    }
    this.vol += (vol - this.vol) * damp(vol > this.vol ? 16 : 24, dt);
    if (!this.h) {
      if (!m || !def || vol < 0.02) { this.vol = 0; return; }
      this.h = m.loop(def, { volume: this.vol, pitch });
    }
    this.h.setVolume(this.vol); this.h.setPitch(pitch);
    this.idle = vol < 0.02 ? this.idle + dt : 0;
    if (this.idle > 1.5) this.stop();
  }
  rest(dt: number) { if (this.h) this.set(null, null, 0, this.h.pitch, dt); }
  stop() { this.h?.stop(); this.h = null; this.vol = this.idle = 0; }
}

export class BoardSound extends SkateSound {
  private service: AudioService | undefined;
  private find: (() => Voice | null) | undefined;
  private voice: Voice | null = null;
  private rand: () => number;
  private wheels = new Roll(); private scrape = new Roll(); private slide = new Roll();
  private travelled = 0; private slab = 1.6; private rear = -1;
  private coming: { t: number; f: () => void }[] = [];

  constructor(a: AudioService | undefined, rng: () => number, find?: () => Voice | null) {
    super(a, rng);
    this.service = a; this.rand = rng; this.find = find;
  }

  private get fx() {
    if (!this.service?.ready) return null;
    if (this.find) return this.find();
    const bank = foleyOf(this.service);
    if (bank !== (this.voice?.bank ?? null)) { const mixer = bank && mixerOf(bank); this.voice = bank && mixer ? { bank, mixer } : null; }
    return this.voice;
  }

  private has(name: string) { return !!this.fx?.bank.serves(name); }
  private hit(name: string, volume = 1, pitch = 1) {
    const fx = this.fx;
    if (!fx?.bank.serves(name)) return false;
    fx.mixer.play(BOARD_SOUNDS.get(name)!, { volume: volume * (0.92 + this.rand() * 0.16), pitch });
    return true;
  }
  private also(name: string, volume: number, pitch = 1) { this.service?.play(name, { volume, pitch }); }
  private soon(t: number, f: () => void) { this.coming.push({ t, f }); }
  private loop(name: string) { return this.fx?.bank.serves(name) ? BOARD_SOUNDS.get(name)! : null; }

  override update(dt: number, ground: Ground, key: string, speed: number, rolling: boolean, grinding: boolean, drag: number, metal: boolean) {
    if (this.coming.length) {
      const due = this.coming.filter((c) => (c.t -= dt) <= 0);
      if (due.length) { this.coming = this.coming.filter((c) => c.t > 0); for (const c of due) c.f(); }
    }
    const m = this.fx?.mixer ?? null;
    const wheels = ground === 'smooth' ? this.loop('board_roll') : ground === 'rough' ? this.loop('board_roll_rough') : null;
    const scrape = this.loop(metal ? 'board_grind_metal' : 'board_grind'), slide = wheels && this.loop('board_slide');
    super.update(dt, ground, key, speed, rolling && !wheels, grinding && !scrape, slide ? 0 : drag, metal);
    const k = clamp(speed / 11), on = rolling ? clamp((speed - 0.3) / 2.5) : 0;
    this.wheels.set(m, wheels, on * (0.55 + 0.85 * k), 0.8 + k * 0.5, dt);
    this.scrape.set(m, scrape, grinding ? 0.8 + 0.3 * k : 0, 0.95 + k * 0.25, dt);
    this.slide.set(m, slide, slide ? Math.min(1.2, drag) * clamp(speed / 5) * 0.8 : 0, 0.95 + k * 0.3, dt);
    if (wheels && rolling && /sidewalk|concrete/.test(key) && speed > 1.5) {
      this.travelled += speed * dt;
      if (this.rear >= 0 && (this.rear -= speed * dt) < 0) this.hit('board_joint', 0.3 + k * 0.4, 0.94);
      if (this.travelled > this.slab) { this.travelled = 0; this.slab = 1.4 + this.rand() * 0.5; this.hit('board_joint', 0.35 + k * 0.55, 1.04); this.rear = 0.4; }
    }
  }

  override fade(dt: number) { super.fade(dt); for (const l of [this.wheels, this.scrape, this.slide]) l.rest(dt); }
  override stop() { super.stop(); this.coming = []; this.wheels.stop(); this.scrape.stop(); this.slide.stop(); this.rear = -1; }

  override mount() {
    void this.fx?.bank.want('board');
    this.coming = [];
    if (this.has('board_down')) { this.also('cloth', 0.6); this.soon(0.13, () => this.hit('board_down')); } else super.mount();
  }
  override off(cut = false) {
    this.coming = [];
    if (cut) { this.wheels.stop(); this.scrape.stop(); this.slide.stop(); this.rear = -1; }
    if (this.hit('board_lift')) this.also('cloth', 0.7); else super.off(cut);
  }
  override pop(full: boolean) { if (!this.hit('board_pop', full ? 1 : 0.85, full ? 0.97 : 1.03)) super.pop(full); }
  override flip(grab: boolean) { if (!this.hit(grab ? 'board_catch' : 'board_flip', grab ? 0.8 : 1)) super.flip(grab); }
  override catch() { if (!this.hit('board_catch')) super.catch(); }
  override land(g: Ground, impact: number, speed: number) {
    const k = clamp((impact - 3) / 12, 0.1, 1);
    if (g === 'soft' || g === 'loose' || !this.hit('board_land', 0.6 + k * 0.6, 1.06 - k * 0.14)) { super.land(g, impact, speed); return; }
    if (impact > 10) this.also('touchdown_hard', 0.3 + k * 0.5);
  }
  override lock(metal: boolean) { if (!this.hit(metal ? 'board_lock_metal' : 'board_lock')) super.lock(metal); }
  override manual() { if (!this.hit('board_tap', 0.8, 0.92)) super.manual(); }
  override lip() { if (!this.hit('board_land', 0.55, 0.95)) super.lip(); }
  override bump(force: number) { if (!this.hit('board_bump', clamp(force / 6, 0.4, 1.1))) super.bump(force); }
  override warn() { if (!this.hit('board_wobble')) super.warn(); }
  override end() { if (!this.hit('board_tap', 0.8, 1.08)) super.end(); }
  override bail(hard: boolean, water: boolean) {
    if (water || !this.hit('board_bail', hard ? 0.85 : 0.6)) { super.bail(hard, water); return; }
    if (hard) this.soon(0.18, () => this.also('body_fall', 1)); else this.also('body_fall', 0.45);
  }
  override clatter(k: number) { if (!this.hit('board_tap', 0.5 + 0.7 * clamp(k / 3), 1.05)) super.clatter(k); }
  override sketchy() {
    if (!this.has('board_wobble')) { super.sketchy(); return; }
    this.also('stride_soft', 1.1, 0.9); this.soon(0.12, () => this.hit('board_wobble'));
  }
}
