import type { V3 } from '../../../../core/physics.ts';
import type { AudioService, SoundHandle } from '../../../audio/api.ts';
import type { Vehicle } from '../../api.ts';
import type { HitKind, TakedownCause } from '../api.ts';
import { echoed } from '../hard-td-feel/company.ts';
import { isElectric, isHeavy, isTwo, type Ground, type Role } from './model.ts';

export type Later = (seconds: number, f: () => void) => void;
interface Bed { name: string; h: SoundHandle }

export class Sounds {
  private A: AudioService; private v: Vehicle; private later: Later;
  private beds = new Map<string, Bed>();
  private low: number; private two: boolean; private ev: boolean;
  role: Role = null;
  echo = -1;

  constructor(A: AudioService, v: Vehicle, later: Later) {
    this.A = A; this.v = v; this.later = later;
    this.two = isTwo(v); this.ev = isElectric(v); this.low = isHeavy(v) ? 0.82 : 1;
  }

  private get here(): V3 { const p = this.v.position; return { x: p.x, y: p.y + 0.8, z: p.z }; }
  private say(name: string, volume: number, pitch = 1, at?: V3, near = !!this.role) {
    if (volume > 0.02) this.A.play(name, { at: near ? undefined : at ?? this.here, volume, pitch: pitch * this.low });
  }
  private cue(name: string, volume: number, pitch = 1) { if (this.role) this.A.play(name, { volume, pitch }); }
  private after(s: number, f: () => void) { this.later(s, f); }
  private tyre(g: Ground, long: boolean, vol: number, pitch = 1, near?: boolean) {
    if (g === 'water' || this.two) return;
    if (g === 'hard') this.say(long ? 'screech' : 'tire_chirp', vol, pitch, undefined, near);
    else this.say('tire_gravel_kick', vol, pitch, undefined, near);
  }

  hit(kind: HitKind, k: number, at: V3, native: boolean, near: boolean, g: Ground) {
    const m = (0.55 + k * 0.6) * (native ? 0.6 : 1), s = (n: string, vol: number, p = 1) => { if (!(native && echoed(n, this.echo))) this.say(n, vol * m, p, at, near); };
    if (this.two) { if (!native) s('crash_bike', 0.8); return; }
    switch (kind) {
      case 'rear':
        if (!native) s(k > 0.6 ? 'crash' : 'crash_light', 0.8, 1.05);
        s('hit_plastic', 1.1, 1.05); s('bump_suspension', 0.9, 1.1);
        break;
      case 'side':
        s('hit_sideswipe', 1.1); s('scrape', 0.9, 1.05);
        if (!native) s('crash_light', 0.6);
        break;
      case 'tbone':
        if (!native) s(k > 0.75 ? 'crash_heavy' : 'crash', 1);
        s('hit_crumple', 1.2, 0.95); s('hit_hollow', 0.6, 0.9);
        this.after(0.08, () => this.tyre(g, false, 0.9, 0.9, near));
        break;
      case 'headon':
        if (!native) s(k > 0.7 ? 'crash_heavy' : 'crash', 1, 0.95);
        s('hit_mass', 1.3, 0.9); s('hit_crumple', 0.8, 0.85);
        if (!(native && echoed('hit_debris', this.echo))) this.after(0.25, () => this.say('hit_debris', 0.9 * m, 1, at, near));
        break;
      case 'pit':
        if (!native) s('crash', 0.85, 1.05);
        s('hit_mass', 0.9, 1.05); s('hit_sideswipe', 0.7, 1.1);
        this.tyre(g, true, 1.1, 1, near);
        break;
      default: { const never: never = kind; void never; }
    }
    if (near && this.role === 'hunted' && !native) s('hit_cabin', 0.9);
  }

  jolt(k: number) { this.say('hit_crumple', 0.5 + k * 0.6); if (!this.ev && !this.two) this.after(0.15, () => this.say('engine_misfire', 1.2)); }

  pit(quality: number) {
    if (this.role === 'hunter') { this.say('whoosh_car', 0.8, 0.9); this.after(0.12, () => this.cue('checkpoint', 0.6 + quality * 0.3)); }
    else if (this.role === 'hunted') this.cue('timer_tick', 1.2, 0.7);
  }
  ready() { if (this.role === 'hunter') this.cue('select', 0.5, 1.3); else this.cue('timer_tick', 1, 1.1); }
  threat(by: Vehicle | null) {
    if (by) { const p = by.position; this.A.play(by.kind === 'police' || by.siren ? 'siren_chirp' : 'horn', { at: { x: p.x, y: p.y + 1, z: p.z }, volume: 0.9 }); }
    this.cue('timer_tick', 1.4, 1);
  }
  closing(n: number) { this.cue('timer_tick', 1.4 + n * 0.2, 1 + n * 0.2); }
  recovered(g: Ground) {
    this.tyre(g, false, 0.8, 1.1);
    if (!this.ev && !this.two) this.say('boost_surge', 0.9, 1);
    if (this.role === 'hunted') this.cue('select', 0.6, 1.1);
  }

  holding(kind: 'pin' | 'box') {
    if (kind === 'pin') { this.say('nudge_body', 1.4); this.say('hit_crumple', 0.5, 0.8); }
    else { this.say('handbrake', 1.6); this.tyre('hard', false, 0.5, 0.9); }
    this.cue(this.role === 'hunted' ? 'timer_tick' : 'countdown', this.role === 'hunted' ? 1.2 : 0.7, this.role === 'hunted' ? 1 : 0.8);
  }
  beat(kind: 'pin' | 'box', n: number) {
    if (this.role === 'hunted') { this.cue('heartbeat', 1 + n * 0.2); this.cue('timer_tick', 1 + n * 0.15, 1 + n * 0.12); }
    else this.cue('countdown', 0.7 + n * 0.12, 0.8 + n * 0.15);
    if (kind === 'pin') this.say(n % 2 ? 'grazed_paint' : 'nudge_body', 1.2 + n * 0.2, 0.9 + n * 0.08);
    else this.say('bump_suspension', 0.5 + n * 0.15, 0.9 + n * 0.1);
  }
  escaped(g: Ground) {
    this.tyre(g, false, 1);
    if (!this.ev && !this.two) this.say('boost_surge', 1.1);
    if (this.role === 'hunted') this.cue('select', 0.8, 1.2); else this.cue('error', 0.6, 0.9);
  }

  caught(kind: 'pin' | 'box', by: Vehicle | null) {
    if (kind === 'pin') { this.say('hit_mass', 1.1, 0.9); this.say('hit_crumple', 1, 0.85); this.say('prop_iron', 0.45, 0.9); }
    else { this.say('handbrake', 1.8, 0.9); this.say('hit_mass', 0.7, 1.1); this.tyre('hard', false, 0.7, 0.95); }
    if (by?.kind === 'police' && !by.siren) this.say('siren_blip', 0.6);
  }
   
  end(cause: TakedownCause, again = false) {
    const wreck = cause === 'wreck' || cause === 'pit';
    if (wreck && !this.two) {
      if (!again) this.say('hit_mass', 1.2, 0.85); this.say('hit_debris', 1.1);
      this.say('bus_brake', 0.6, 0.8);
      if (!this.ev) { this.say('backfire', 0.9, 0.8); this.say('engine_stop', 1.3, 0.85); }
    } else if (cause === 'surrender' && !this.ev && !this.two) this.say('engine_stop', 1.2);
    if (this.role === 'hunter') this.cue('objective', 0.9);
    else if (this.role === 'hunted') { if (!again) this.say('hit_cabin', 1, 0.85); this.cue('error', 0.9, 0.7); }
  }

  bed(slot: string, name: string, vol: number, pitch = 1) {
    let b = this.beds.get(slot);
    if (b && (vol <= 0.01 || b.name !== name)) { b.h.stop(); this.beds.delete(slot); b = undefined; }
    if (vol <= 0.01) return;
    if (!b) {
      if (!this.A.ready) return;
      b = { name, h: this.A.loop(name, { at: this.here, volume: vol }) };
      this.beds.set(slot, b);
    } else { b.h.setVolume(vol); b.h.setPosition(this.here); }
    b.h.setPitch(pitch * this.low);
  }
  strain(kind: 'pin' | 'box' | null, hold: number) {
    this.bed('strain', kind === 'pin' ? 'grind_wall' : 'tire_scrub', kind ? 0.35 + hold * 0.5 : 0, 0.8 + hold * 0.5);
  }
  hiss(k: number) { this.bed('hiss', 'steam', this.two || this.ev ? 0 : k * 0.3, 1.15); }

  clear() { for (const b of this.beds.values()) b.h.stop(); this.beds.clear(); }
}
