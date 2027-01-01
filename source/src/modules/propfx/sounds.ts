import type { V3 } from '../../core/physics.ts';
import type { AudioService, SoundHandle } from '../audio/api.ts';
import type { GroundInfo, VoiceAbout, VoiceLoop, VoicePort, VoiceShot } from './api.ts';
import type { Tap } from './debris.ts';
import type { Outcome } from './events.ts';
import { clamp, lerp, ramp, weightOf, type Kind, type Voice } from './kinds.ts';

type Layer = readonly [string, number, number?, number?];
interface Set4 { hit: readonly Layer[]; land: readonly Layer[]; drag: readonly [string, number, number]; roll: readonly [string, number, number] }

export const VOICES: Record<Voice, Set4> = {
  sheet: { hit: [['impact_metal~prop_sign', 1, 1.05]], land: [['impact_metal~topple_plate', 0.9, 1.05]], drag: ['cycle_drag', 0.9, 1.1], roll: ['prop_roll_metal', 0.7, 1.4] },
  pole: { hit: [['impact_metal~prop_post', 1, 0.95]], land: [['impact_metal~topple_clang', 0.9, 1.05]], drag: ['scrape_loop', 0.35, 1.2], roll: ['prop_roll_metal', 0.7, 1.5] },
  iron: { hit: [['crash_light~prop_iron', 1, 1]], land: [['crash_light~topple_iron', 0.9, 1]], drag: ['grind_wall', 0.55, 0.9], roll: ['prop_roll_metal', 0.9, 0.65] },
  can: { hit: [['prop_box', 0.95, 1.05], ['?car_door', 0.55, 0.85]], land: [['impact_metal~topple_clang', 0.9, 0.85]], drag: ['cycle_drag', 1, 0.9], roll: ['prop_roll_metal', 1, 1] },
  frame: { hit: [['impact_metal~prop_frame', 1, 1]], land: [['impact_metal~topple_clang', 0.9, 1]], drag: ['cycle_drag', 1, 1], roll: ['prop_roll_metal', 0.8, 1.3] },
  chain: { hit: [['prop_chain', 1, 1]], land: [['impact_metal~topple_clang', 0.8, 1.2]], drag: ['fence_rake', 0.8, 1], roll: ['cycle_rattle', 1.2, 1] },
  wood: { hit: [['impact_wood~prop_timber', 1, 1]], land: [['impact_wood~topple_planks', 0.9, 0.95]], drag: ['prop_drag_wood', 1, 1], roll: ['prop_roll_wood', 1, 1] },
  plastic: { hit: [['impact_plastic~prop_bin', 1, 1], ['?car_door', 0.35, 1.35]], land: [['impact_plastic~topple_bin', 0.95, 1], ['?door_close', 0.3, 1.4]], drag: ['prop_drag_plastic', 1, 1], roll: ['prop_roll_plastic', 1.1, 1] },
  rubber: { hit: [['body_fall|impact_soft', 0.8, 1.25]], land: [['body_fall|impact_soft', 0.7, 1.2]], drag: ['prop_drag_soft', 1, 1.3], roll: ['prop_roll_soft', 1.1, 1.2] },
  stone: { hit: [['hit_masonry', 0.9, 1.05], ['?crash_light', 0.4, 0.75, 0.03]], land: [['topple_iron', 0.8, 1.15], ['?step_gravel', 1.2, 0.8], ['prop_tap_stone', 1, 0.8, 0.04]], drag: ['grind_wall', 0.6, 0.85], roll: ['road_gravel', 1, 0.9] },
  glass: { hit: [['glass_break', 0.7, 1.05]], land: [['glass_break', 0.55, 1.15]], drag: ['grind_wall', 0.35, 1.6], roll: ['prop_roll_plastic', 0.7, 1.9] },
  card: { hit: [['prop_card', 1.1, 1], ['?land', 0.6, 1.2]], land: [['prop_card', 0.8, 1.1], ['?step_carpet', 1.4, 0.9]], drag: ['prop_drag_soft', 1, 1.6], roll: ['prop_roll_soft', 1, 1.4] },
  soft: { hit: [['body_fall|impact_soft', 0.6, 1.15], ['prop_litter', 0.5, 1, 0.04]], land: [['body_fall|impact_soft', 0.55, 1.15]], drag: ['body_slide', 1, 1], roll: ['prop_roll_soft', 0.8, 1] },
  leafy: { hit: [['hit_hedge', 0.6, 1.2]], land: [['step_leaves|touchdown_soft', 1.2, 0.9]], drag: ['skid_grass', 0.5, 1.2], roll: ['road_grass', 1, 1.2] },
};
const TAP: Record<Tap, Layer> = { can: ['prop_tap_can', 1], wood: ['step_wood|impact_wood|prop_tap_wood', 1.3, 1.15], glass: ['prop_tinkle', 0.5, 1.2], metal: ['prop_tap_metal', 1], plastic: ['prop_tap_plastic', 1], stone: ['step_gravel|prop_tap_stone', 1] };

const PLAIN: Record<string, string> = { crash_light: 'impact_metal', impact_soft: 'hit_plastic', scrape: 'hit_sideswipe' };

export function warmList(rec?: (n: string) => boolean, full = true) {
  const s = new Set<string>();
  const add = (n: string) => { s.add(n); };
  const take = ([v]: readonly [string, ...unknown[]]) => {
    if (!rec) { for (const n of v.split(/[|~]/)) add(n.replace('?', '')); return; }
    const [a, b] = v.split('~');
    if (a[0] === '?') { if (rec(a.slice(1))) add(a.slice(1)); return; }
    if (b) { add(b); if (!rec(b) && rec(a)) add(a); return; }
    add(choose(a, rec));
  };
  const extras = (all: string) => { for (const n of all.split(' ')) add(n); };
  const all = Object.values(VOICES);
  for (const set of ['hit', 'land'] as const) for (const k of ['plastic', 'sheet', 'pole', 'can', 'frame', 'wood', 'iron', 'chain', 'stone', 'rubber', 'card'] as const) take(VOICES[k][set][0]);
  extras('prop_snap hit_plastic hit_crumple glass_break touchdown_soft prop_arc prop_tap_stone splash_big splash');
  take(['?wood_break']);
  if (full) {
    extras('prop_litter hit_mass hit_cabin prop_bend prop_tinkle step_gravel paper');
    for (const v of all) for (const l of [...v.hit, ...v.land]) take(l);
    for (const l of Object.values(TAP)) take(l);
  } else {
    for (const v of all) { take(v.hit[0]); take(v.land[0]); }
    take(['?car_door']); take(['?door_close']);
  }
  extras('prop_gush');
  for (const v of all) { take(v.drag); take(v.roll); }
  extras('skid_grass skid_dirt road_grass road_gravel fountain');
  return [...s];
}

export interface Blow { kind: Kind; k: number; outcome: Outcome; broke: boolean; severed: boolean; glazed: boolean; mine: boolean }

export const choose = (names: string, rec: (n: string) => boolean) => {
  if (!names.includes('|')) return names;
  const l = names.split('|');
  return l.find(rec) ?? l[l.length - 1];
};

export interface Cue { name: string; volume: number; pitch: number; delay: number }

function layers(out: Cue[], list: readonly (Layer | false)[], gain: number, tone: number, rec: (n: string) => boolean) {
  for (const l of list) {
    if (!l) continue;
    const v = l[1] * gain, pitch = (l[2] ?? 1) * tone, delay = l[3] ?? 0;
    if (!(v > 0.06)) continue;
    if (l[0][0] === '?') { const n = l[0].slice(1); if (rec(n)) out.push({ name: n, volume: v, pitch, delay }); continue; }
    const i = l[0].indexOf('~');
    if (i < 0) { out.push({ name: choose(l[0], rec), volume: v, pitch, delay }); continue; }
    const r = l[0].slice(0, i), syn = l[0].slice(i + 1);
    if (rec(syn) || !rec(r)) out.push({ name: syn, volume: v, pitch, delay });
    else out.push({ name: syn, volume: v * 0.55, pitch, delay }, { name: r, volume: v * 0.85, pitch: pitch * 0.95, delay });
  }
  return out;
}

export function blowCues(b: Blow, rec: (n: string) => boolean, full = true): Cue[] {
  const K = b.kind, V = VOICES[K.voice], w = weightOf(K.mass), gain = lerp(0.45, 1.3, b.k) * (b.outcome === 'shove' ? 0.7 : 1), tone = lerp(1.2, 0.82, w);
  const out = layers([], full ? V.hit : V.hit.slice(0, 1), gain, tone, rec);
  return layers(out, extraCues(b, full, w, rec), Math.max(0.6, gain), lerp(1.1, 0.9, w), rec);
}

const pane = (K: Kind) => (K.family === 'lamp' ? 1 : 0.6);

function extraCues(b: Blow, full: boolean, w: number, rec: (n: string) => boolean): (Layer | false)[] {
  const K = b.kind, gives = b.broke || b.severed, m = K.material, l: (Layer | false)[] = [];
  if (gives) {
    if (m === 'wood') l.push(rec('wood_break') ? ['wood_break', 0.7, 1, 0.01] : ['?door_close', 0.5, 1.25, 0.03], full && b.k > 0.5 && ['topple_planks', 0.4, 1.1, 0.3]);
    else if (m === 'metal') l.push(b.severed ? ['prop_snap', 0.8, 1, 0.005] : ['hit_crumple', 0.6, 1.1, 0.01]);
    else if (m === 'plastic') l.push(['hit_plastic', 0.8, 1.1, 0.01], ['?car_door', 0.3, 1.5]);
    else if (m === 'cardboard') l.push(['prop_card', 0.7, 0.85, 0.03]);
    else if (m === 'stone') l.push(['prop_tap_stone', 1.3, 0.8, 0.1]);
  }
  if (b.outcome === 'bend' && m === 'metal') l.push(full ? ['prop_bend', 1.5, 1, 0.04] : false, b.k > 0.3 && ['hit_crumple', 0.4, 1.25, 0.02]);
  if (b.glazed && m !== 'glass') l.push(['glass_break', 0.55 * pane(K), 1.25, 0.03], full && pane(K) > 0.8 && ['prop_tinkle', 0.7, 1.1, 0.35]);
  if (K.live && (gives || (K.fixed && b.outcome !== 'shove'))) l.push(['prop_arc', 1, 1, 0.06]);
  if (full && K.spill === 'litter') l.push(['prop_litter', 0.9, 1, 0.08]);
  if (full && K.spill === 'paper' && gives) l.push(['paper', 1.2, 1, 0.05]);
  if (full && w > 0.5 && b.k > 0.4) l.push(['hit_mass', (w - 0.3) * b.k * 1.2, 1.15]);
  return l;
}

export function landCues(K: Kind, k: number, g: GroundInfo, rec: (n: string) => boolean, full = true, glazed = false): Cue[] {
  const w = weightOf(K.mass), gain = lerp(0.45, 1.2, k) * lerp(0.75, 1.1, w), tone = lerp(1.2, 0.82, w);
  const out: Cue[] = [];
  if (g.kind === 'water') return layers(out, [[w > 0.4 ? 'splash_big' : 'splash', 0.8 * lerp(0.6, 1, w)]], Math.max(0.7, gain), 1, rec);
  const V = VOICES[K.voice].land;
  if (g.kind === 'hard' || g.kind === 'turf') layers(out, full ? V : V.slice(0, 1), gain * (g.kind === 'turf' ? 0.75 : 1), tone, rec);
  else {
    layers(out, V.slice(0, 1), gain * 0.7, tone * 0.9, rec);
    layers(out, [['touchdown_soft', 1.3, lerp(1, 0.75, w)], full && g.dust >= 0.8 && ['step_gravel', 1.4, 0.8, 0.01]], gain, 1, rec);
  }
  if (glazed) layers(out, [['glass_break', 0.6 * pane(K), 1.2], full && pane(K) > 0.8 && ['prop_tinkle', 0.8, 1, 0.12]], Math.max(0.8, gain), 1, rec);
  return out;
}

export function rubLoop(K: Kind, roll: boolean, g: GroundInfo, rec: (n: string) => boolean): { name: string; volume: number; pitch: number } | null {
  if (g.kind === 'water') return null;
  const [n, v, p] = VOICES[K.voice][roll ? 'roll' : 'drag'];
  if (g.kind === 'hard' || g.kind === 'turf') return { name: choose(n, rec), volume: v, pitch: p * lerp(1.25, 0.8, weightOf(K.mass)) };
  const loose = g.dust >= 0.8;
  return { name: roll ? (loose ? 'road_gravel' : 'road_grass') : loose ? 'skid_dirt' : 'skid_grass', volume: 0.7, pitch: 1.2 };
}

const TAPPING: VoiceAbout = { role: 'tap' }, OTHER: VoiceAbout = { role: 'other' };

export interface Rub { set(level: number, at: V3): void; stop(): void }

export class Voices {
  port: VoicePort | null = null;
  plain: AudioService | undefined;
  readonly heard: string[] = [];
  private busy: number[] = [];
  private recentHits = 0;
  private lastHit = -9;
  private lastTap = -9;
  private lastName = new Map<string, number>();
  loops = 0;
  private rubs = 0;
  played = 0;
  now = 0;
  private max: number; private maxLoops: number; private full: boolean;
  private rnd: () => number;
  private rec = (n: string) => this.port?.recorded(n) ?? false;
  private warmed = false;
  private about = OTHER;
  private tell(role: VoiceAbout['role'], K: Kind) { this.about = { role, voice: K.voice, family: K.family }; }

  constructor(rnd: () => number, detail: boolean) { this.rnd = rnd; this.full = detail; this.max = detail ? 9 : 4; this.maxLoops = detail ? 3 : 1; }

  warm() { if (!this.warmed && this.port) { this.warmed = true; this.port.warm(warmList(this.rec, this.full), this.full); } }

  private out(c: Cue, at: V3 | null, gain = 1, cutoff?: number, range?: number, extra = false) {
    const vol = c.volume * gain * (0.9 + this.rnd() * 0.2), pitch = c.pitch * (0.94 + this.rnd() * 0.12);
    this.played++; this.heard.push(c.name); if (this.heard.length > 24) this.heard.shift();
    if (this.port) { const s: VoiceShot = { name: c.name, volume: vol, pitch, delay: c.delay, at, cutoff, range, extra, about: this.about }; this.port.play(s); }
    else this.plain?.play(PLAIN[c.name] ?? c.name, { at: at ?? undefined, volume: vol, pitch });
  }

  private admit(cost: number, key: string, important: boolean) {
    while (this.busy.length && this.busy[0] <= this.now) this.busy.shift();
    const cap = important ? this.max : Math.ceil(this.max * 0.7);
    if (this.busy.length + cost > cap) return 0;
    if (this.now - (this.lastName.get(key) ?? -9) < 0.07) return 0;
    this.lastName.set(key, this.now);
    for (let i = 0; i < cost; i++) this.busy.push(this.now + 0.35);
    return 1 / Math.sqrt(1 + this.busy.length * 0.15);
  }
  private cut() { const c = this.port?.cabin() ?? 0; return c > 0.05 ? 14000 * (3000 / 14000) ** c : undefined; }

  blow(b: Blow, at: V3) {
    this.tell('hit', b.kind);
    this.recentHits = this.now - this.lastHit < 0.4 ? this.recentHits + 1 : 0;
    if (this.recentHits > (this.full ? 3 : 1)) return false;
    const full = this.full && this.recentHits === 0;
    const cues = blowCues(b, this.rec, full);
    if (!cues.length) return false;
    const g = this.admit(Math.min(cues.length, 3), `h${b.kind.voice}`, b.mine);
    if (!g) return false;
    this.lastHit = this.now;
    const lag = this.recentHits * 0.05;
    const cab = b.mine && full && b.k > 0.3 ? this.port?.cabin() ?? 0 : 0;
    if (cab > 0.2 && b.kind.mass > 15) cues.push({ name: 'hit_cabin', volume: cab * b.k * 0.6, pitch: 1, delay: 0 });
    cues.forEach((c, i) => { c.delay += lag; this.out(c, b.mine ? null : at, g * (1 - this.recentHits * 0.15), this.cut(), undefined, i > 0); });
    return true;
  }

  land(K: Kind, k: number, g: GroundInfo, at: V3, glazed: boolean) {
    this.tell('land', K);
    const busy = this.busy.length > this.max / 2;
    const cues = landCues(K, k, g, this.rec, this.full && !busy, glazed);
    if (!cues.length) return false;
    const a = this.admit(Math.min(cues.length, 2), `l${K.voice}`, glazed);
    if (!a) return false;
    cues.forEach((c, i) => this.out(c, at, a, this.cut(), 16, i > 0));
    return true;
  }

  tap(t: Tap, speed: number, at: V3) {
    if (!this.full || this.now - this.lastTap < 0.09) return;
    this.about = TAPPING;
    const l = TAP[t], g = this.admit(1, `t${t}`, false);
    if (!g) return;
    this.lastTap = this.now;
    this.out({ name: choose(l[0], this.rec), volume: l[1] * lerp(0.5, 1.1, ramp(1, 6, speed)), pitch: l[2] ?? 1, delay: 0 }, at, g, this.cut(), undefined, true);
  }

  one(name: string, volume: number, pitch: number, at: V3, delay = 0, must = false) {
    this.about = OTHER;
    const g = must ? 1 : this.admit(1, name, false);
    if (g) this.out({ name, volume, pitch, delay }, at, g, this.cut(), undefined, true);
  }

  private start(name: string, at: V3, pitch: number, range: number): VoiceLoop | null {
    if (!this.port && !this.plain) return null;
    let l: VoiceLoop;
    if (this.port) { const p = this.port.loop({ name, at, volume: 0, pitch, range, cutoff: this.cut(), about: this.about }); if (!p) return null; l = p; }
    else {
      const h: SoundHandle = this.plain!.loop(name, { at, volume: 0 });
      l = { set: (v, p, q) => { h.setVolume(v); h.setPitch(p); h.setPosition(q); }, stop: () => h.stop() };
    }
    this.loops++;
    this.heard.push(name); if (this.heard.length > 24) this.heard.shift();
    let on = true;
    return { set: l.set, stop: (f) => { if (on) { on = false; this.loops--; l.stop(f); } } };
  }

  rub(K: Kind, roll: boolean, g: GroundInfo, at: V3): Rub | null {
    if (this.rubs >= this.maxLoops) return null;
    this.tell('rub', K);
    const c = rubLoop(K, roll, g, this.rec), l = c && this.start(c.name, { x: at.x, y: at.y, z: at.z }, c.pitch, 8);
    if (!c || !l) return null;
    this.rubs++;
    const gain = c.volume * lerp(0.35, 0.7, weightOf(K.mass)), tone = c.pitch * (0.95 + this.rnd() * 0.1);
    let on = true;
    return { set: (v, p) => { v = clamp(v); l.set(gain * (0.3 + v) * Math.min(1, v * 6), tone * (0.85 + v * 0.35), p); }, stop: () => { if (on) { on = false; this.rubs--; l.stop(0.2); } } };
  }

  water(big: boolean, at: V3): Rub | null {
    this.one(big ? 'splash_big' : 'splash', big ? 0.9 : 0.8, big ? 0.9 : 1.1, at, 0.05, true);
    const l = this.start(big ? 'prop_gush' : 'fountain', { x: at.x, y: at.y + 1, z: at.z }, big ? 0.95 : 1.1, big ? 12 : 4);
    return l && { set: (v, p) => l.set(clamp(v, 0, 1.2) * (big ? 0.55 : 1.2), (big ? 0.8 : 1) + v * 0.2, p), stop: () => l.stop(0.8) };
  }
}
