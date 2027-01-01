
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../propphys/api.ts';
import type { VoiceLoop, VoicePort, VoiceShot } from '../../propfx/api.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer, PlayOpts } from '../mixer.ts';
import { Foley, isFoley } from './bank.ts';

type Alt = readonly [string, number];
type Rub = readonly [string, number, number];
const own = <T>(t: Record<string, T>, k: string): T | undefined => (Object.hasOwn(t, k) ? t[k] : undefined);

const LATE = 0.3, LATE_EXTRA = 0.25;
const UNDER = new Set(['car_door', 'door_close', 'crash_light', 'land', 'step_carpet', 'impact_metal', 'impact_wood', 'impact_plastic']);
const SWAP: Record<string, Alt> = {
  hit_masonry: ['foley_stone', 1], hit_hedge: ['foley_leaves', 1.4], step_leaves: ['foley_leaves', 0.8], glass_break: ['foley_glass', 1],
  hit_crumple: ['foley_crumple', 1], hit_plastic: ['foley_crackle', 0.9], paper: ['foley_paper', 1], splash_big: ['foley_splash', 1.1], splash: ['foley_splash', 0.6],
  wood_break: ['wood_break', 0.8], hit_mass: ['foley_mass', 1], impact_plastic: ['prop_bin', 0.85],
};
const TAPS: Record<string, string> = { step_wood: 'prop_tap_wood', impact_wood: 'prop_tap_wood', step_gravel: 'prop_tap_stone' };
const RUBS: Record<string, Rub> = {
  cycle_drag: ['foley_drag_metal', 1, 1], scrape_loop: ['foley_drag_metal', 2.2, 1.2], grind_wall: ['foley_drag_heavy', 1.3, 0.88], fence_rake: ['foley_rake', 1.2, 1],
  cycle_rattle: ['foley_rake', 0.6, 1], body_slide: ['prop_drag_soft', 1, 1], skid_grass: ['foley_drag_grass', 1.3, 1.2], road_grass: ['foley_drag_grass', 0.9, 1.2],
  skid_dirt: ['foley_drag_grit', 1.2, 1.2], road_gravel: ['foley_drag_grit', 1, 1.1],
};
const USUAL: Record<string, number> = { 'roll sheet': 1.5, 'roll pole': 1.45, 'roll iron': 0.6, 'roll frame': 1.4, 'roll glass': 2, 'roll card': 1.5, 'roll rubber': 1.3, 'rub rubber': 1.4 };
const near = (p = 1, usual = 1) => clamp((p / usual) ** 0.4, 0.87, 1.12);

export const STANDS_IN: Record<string, Alt> = {
  prop_sign: ['hit_pole', 1], prop_post: ['hit_pole', 1.1], prop_iron: ['crash_light', 1], prop_box: ['hit_hollow', 1], prop_frame: ['impact_metal', 1],
  prop_bin: ['hit_plastic', 1], prop_timber: ['impact_wood', 1], prop_chain: ['hit_fence', 1], prop_snap: ['hit_crumple', 0.8], prop_bend: ['hit_sideswipe', 0.6],
  topple_plate: ['impact_metal', 0.8], topple_clang: ['impact_metal', 0.9], topple_iron: ['crash_light', 0.8], topple_bin: ['impact_plastic', 0.9], topple_planks: ['impact_wood', 0.9],
  prop_card: ['impact_soft', 0.9], prop_litter: ['hit_debris', 0.5], prop_tinkle: ['glass_break', 0.35], prop_tap_can: ['hit_hollow', 0.2], prop_tap_wood: ['step_wood', 1],
  prop_tap_metal: ['impact_metal', 0.3], prop_tap_plastic: ['impact_plastic', 0.3], prop_tap_stone: ['step_gravel', 1],
  prop_gush: ['fountain', 1.6], cycle_drag: ['scrape_loop', 0.4], fence_rake: ['scrape_loop', 0.4], cycle_rattle: ['scrape_loop', 0.3], body_slide: ['skid_dirt', 0.7],
  prop_drag_wood: ['grind_wall', 0.5], prop_drag_plastic: ['scrape_loop', 0.25], prop_drag_soft: ['skid_dirt', 0.6],
  prop_roll_metal: ['scrape_loop', 0.3], prop_roll_plastic: ['road_gravel', 0.8], prop_roll_wood: ['road_gravel', 0.8], prop_roll_soft: ['road_grass', 0.8],
};
const SURE = 'crash_light';
const AHEAD = ['prop_bin', 'prop_sign', 'prop_litter', 'prop_roll_plastic'];

const FIRST: Record<string, [string, string]> = { metal: ['prop_sign', 'prop_bend'], plastic: ['prop_bin', 'prop_litter'], wood: ['prop_timber', 'prop_tap_wood'], rubber: ['prop_bin', 'foley_soft'], stone: ['prop_bin', 'prop_tap_stone'], glass: ['foley_glass', 'prop_tinkle'] };

const answer = (name: string) => own(SWAP, name)?.[0] ?? own(TAPS, name) ?? own(RUBS, name)?.[0] ?? (name === 'touchdown_soft' ? 'foley_turf' : name);

export function leading({ name, about }: VoiceShot, has: (n: string) => boolean): Alt {
  const plain: Alt = own(SWAP, name) ?? [name, 1];
  if (name.startsWith('splash')) return plain;
  const down = about?.role === 'land';
  switch (about?.voice) {
    case 'rubber': return has('foley_cone') ? [down ? 'foley_cone_down' : 'foley_cone', 1.1] : ['foley_soft', 1.2];
    case 'soft': return ['foley_soft', 1.2];
    case 'stone': return ['foley_stone', down ? 0.85 : 1];
    case 'leafy': return ['foley_leaves', down ? 0.8 : 1.4];
    case 'chain': return down ? ['foley_chain_down', 1] : plain;
    case 'can': return down ? ['foley_can_down', 1] : plain;
    default: return plain;
  }
}

export class PropVoices implements VoicePort {
  private m: Mixer;
  readonly foley: Foley;
  readonly cabin: () => number;
  private on: () => boolean;
  private made = new Set<string>();
  private queue: SoundDef[] = [];
  private making = false;
  private lead: VoiceShot['about']; private served = false;

  constructor(m: Mixer, foley: Foley, cabin: () => number, on: () => boolean = () => true) { this.m = m; this.foley = foley; this.cabin = cabin; this.on = on; }

  recorded(n: string) { return this.foley.offers(n) || (!!SOUNDS.has(n) && !!this.m.clips?.has(n)); }
  ready(n: string) { return this.foley.held(answer(n)) || this.has(this.standIn(n)[0]); }
  warm(names: readonly string[]) {
    queueMicrotask(() => {
      if (this.foley.rich) this.foley.warm(AHEAD);
      const list = [SURE, 'impact_metal', 'impact_plastic', 'impact_wood', 'hit_pole', 'hit_plastic'];
      for (const n of names) if (!this.foley.offers(answer(n))) list.push(n);
      for (const n of new Set(list)) { const d = this.standIn(n)[0]; if (d && !this.has(d) && !this.queue.includes(d)) this.queue.push(d); }
      this.feed();
    });
  }

  private standIn(n: string): [SoundDef | undefined, number] {
    const [name, gain] = own(STANDS_IN, n) ?? [n, 1];
    return [SOUNDS.get(name), gain];
  }
  private has(d: SoundDef | undefined) {
    if (!d) return false;
    return this.m.clips?.has(d.name) ? !!this.m.clips.get(d)?.length : this.made.has(d.name);
  }
  private feed() {
    if (this.making) return;
    const d = this.queue.shift();
    if (!d) return;
    this.making = true;
    this.m.load(d, () => { this.made.add(d.name); this.making = false; queueMicrotask(() => this.feed()); }, false);
  }

  private opts(s: VoiceShot, d: SoundDef, gain: number): PlayOpts {
    return { at: s.at ?? undefined, volume: s.volume * gain, pitch: s.pitch ?? 1, delay: s.delay || undefined, range: s.range ?? Math.max(d.range, 10), cutoff: s.cutoff, outside: !!s.at || undefined, force: true };
  }
  private take(s: VoiceShot, foley: string, gain: number) {
    this.foley.with(foley, gain, (d) => this.m.play(d, { ...this.opts(s, d, 1), pitch: near(s.pitch, s.extra && s.name === 'glass_break' ? 1.2 : 1) }));
  }
  private plain(s: VoiceShot) {
    const [d, gain] = this.standIn(s.name), m = this.m;
    if (!d || d.loop || !this.on()) return;
    const o = this.opts(s, d, gain);
    if (this.has(d)) { m.play(d, o); return; }
    const asked = m.ac.currentTime, limit = (s.extra ? LATE_EXTRA : LATE) + (s.delay ?? 0);
    const sure = SOUNDS.get(SURE)!;
    let done = false;
    if (!s.extra && d !== sure && this.has(sure)) { done = true; m.play(sure, { ...o, volume: (o.volume ?? 1) * 0.8 }); }
    m.load(d, () => {
      this.made.add(d.name);
      const late = m.ac.currentTime - asked;
      if (!done && late < limit && this.on()) m.play(d, { ...o, delay: Math.max(0, (s.delay ?? 0) - late) || undefined });
    }, !s.extra);
  }
  private give(s: VoiceShot, foley = s.name, gain = 1) {
    const f = this.foley;
    if (f.ready(foley)) return this.take(s, foley, gain);
    if (!f.offers(foley)) return this.plain(s);
    const asked = this.m.ac.currentTime, limit = (s.extra ? LATE_EXTRA : LATE) + (s.delay ?? 0);
    let done = false, timer: ReturnType<typeof setTimeout> | undefined;
    const after = () => { const late = this.m.ac.currentTime - asked; return { late, s: { ...s, delay: Math.max(0, (s.delay ?? 0) - late) } }; };
    if (!s.extra) timer = setTimeout(() => { if (!done) { done = true; this.plain(after().s); } }, limit * 1000);
    void f.load(foley).then(() => {
      clearTimeout(timer);
      if (done || !this.on()) return;
      const a = after();
      if (a.late > limit + (s.extra ? 0 : 0.2)) return;
      if (f.held(foley)) this.take(a.s, foley, gain); else this.plain(a.s);
    });
  }

  play(s: VoiceShot) {
    if (!this.on()) return;
    const role = s.about?.role ?? 'other';
    if (role === 'tap') return this.give(s, own(TAPS, s.name) ?? s.name);
    if (role === 'hit' || role === 'land') {
      if (!s.extra) {
        const [foley, gain] = leading(s, (n) => this.foley.offers(n));
        this.lead = s.about; this.served = this.foley.offers(foley);
        if (s.about!.family === 'fountain' || s.about!.family === 'hydrant') { this.foley.ready('foley_splash'); this.foley.ready(foley); }
        return this.give(s, foley, gain);
      }
      if (this.served && this.lead === s.about && (UNDER.has(s.name) || (s.name === 'step_gravel' && !s.delay))) return;
      if (s.name === 'touchdown_soft') return this.give(s, 'foley_turf', 0.8);
      if (s.name === 'step_gravel') return this.give(s, 'prop_tap_stone', 1.4);
    }
    const [foley, gain] = own(SWAP, s.name) ?? [s.name === 'touchdown_soft' ? 'foley_turf' : s.name, 1];
    this.give(s, foley, gain);
  }

  loop(s: VoiceShot & { at: V3 }): VoiceLoop | null {
    if (!this.on()) return null;
    const v = s.about?.voice, rub = s.about?.role === 'rub';
    const r: Rub | undefined = !rub ? undefined : s.name === 'grind_wall' && v === 'glass' ? ['foley_rake', 1.6, 1.6] : s.name === 'prop_drag_soft' && v === 'card' ? ['prop_drag_wood', 0.8, 1.5] : own(RUBS, s.name);
    const [foley, gain, ref] = r ?? [s.name, 1, own(USUAL, `${s.name.startsWith('prop_roll') ? 'roll' : 'rub'} ${v}`) ?? 1];
    const tone = rub ? (p = 1) => near(p, ref) : (p = 1) => p;
    if (rub && !this.foley.ready(foley) && this.foley.offers(foley)) return null;
    let vol = s.volume, pitch = s.pitch ?? 1, at = { ...s.at }, end = false, l: ReturnType<Mixer['loop']> | null = null, k = 1, bend: (p: number) => number = (p) => p;
    const begin = (d: SoundDef) => (l = this.m.loop(d, { at, volume: vol * k, pitch: bend(pitch), range: s.range ?? 7, cutoff: s.cutoff, outside: true, bus: 'sfx', cheap: true }));
    const cover = () => {
      const [d, g] = this.standIn(s.name);
      if (!d?.loop) return false;
      k = g; begin(d);
      return true;
    };
    const voiced = () => { bend = tone; this.foley.with(foley, gain, begin); };
    if (this.foley.ready(foley)) voiced();
    else if (this.foley.offers(foley)) void this.foley.load(foley).then(() => { if (!end) { if (this.foley.held(foley)) voiced(); else cover(); } });
    else if (!cover()) return null;
    return {
      set: (a, p, w) => { vol = a; pitch = p; at = { x: w.x, y: w.y, z: w.z }; if (l) { l.setVolume(a * k); l.setPitch(bend(p)); l.setPosition(w); } },
      stop: (fade = 0.25) => { end = true; l?.stop(fade); },
    };
  }
}
export function linkPropFx(ctx: Ctx, m: Mixer, cabin: () => number) {
  let port: PropVoices | null = null;
  const get = () => (port ??= new PropVoices(m, new Foley(m, ctx.assets, [...(ctx.assets?.entries?.values?.() ?? [])].filter(isFoley)), cabin, () => ctx.services.audio?.ready ?? true));
  ctx.events.on('propfx:link', (l) => { l.voices = get(); });
  ctx.events.on('propphys:hit', (e) => {
    if (e.outcome === 'hold' || e.again) return;
    try {
      const f = get().foley, [a, b] = own(FIRST, e.material) ?? FIRST.metal;
      if (f.rich) { f.ready(e.family === 'hydrant' || e.family === 'fountain' ? 'prop_iron' : a); f.warm([b]); if (e.family === 'hydrant') f.warm(['prop_gush']); }
    } catch (err) { console.warn('[audio]', err); }
  });
}
