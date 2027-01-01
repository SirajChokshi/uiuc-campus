import { allows } from '../../../core/peaceful.ts';

import type { Assets } from '../../../core/assets.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { stingsOf } from '../../audio/adaptive/stings.ts';
import { clamp, mulberry, type Rng } from '../../audio/dsp.ts';
import { foleyOf } from '../../audio/gamefx/index.ts';
import { SOUNDS, type SoundDef } from '../../audio/library.ts';
import type { Mixer, PlayOpts, Variant, Voice } from '../../audio/mixer.ts';
import { withSlice } from '../../audio/samples.ts';
import { GENDERS, type Appearance, type Character, type Gender } from '../../characters/api.ts';
import type { OfficerInfo, PoliceService } from '../api.ts';
import { deskOf, driverOf, personaFor, type PolicePersona } from '../people-cops/persona.ts';
import { isAiring, speakerOf, spokenBy, type Desk, type Spoken } from '../people-cops/speakers.ts';
import { signOf } from '../tactics/radio.ts';
import { call, MOODS, transmission, Voices, type Mood } from './airwaves.ts';
import { BODIES, LOUD, makeCue, PLAIN, type Cue, type Source } from './cues.ts';
import { ingredient, RATE, type Made } from './kit.ts';
import { dangerOf, moodOf, Watch, type Moment, type Reading } from './watch.ts';

type Say = (who: string, text: string, force?: boolean) => void;
type Line = { who: string; text: string; at: number; mood?: Mood; by?: Spoken };
type Cop = OfficerInfo & { sees?: boolean; ch?: Pick<Character, 'appearance' | 'gender'>; look?: Appearance };

const LOOK = 0.1;
const AFTER = 4;
const PATIENCE = 1.6;
const SEATED = 1.3;
const KEEP = 12, DECODE = 16000;
const TALK = ['police_radio', 'chatter', 'life_talk'];
const LEAD: Partial<Record<Cue, number>> = { raise: 0.55, spotted: 0.3, warn: 0.5, found: 0.6, breakaway: 0.6, opening: 0.4, search: 0.9, escaped: 0.9 };
const LENDS: Partial<Record<Cue, Mood>> = { found: 'frantic', warn: 'frantic', breakaway: 'urgent', search: 'calm', escaped: 'calm' };
const STUNG: Partial<Record<Cue, string>> = { raise: 'wanted', escaped: 'wanted_clear', busted: 'busted' };

const amp = (db: number) => 10 ** (db / 20);

export class Room {
  private stages = new Map<Voice, GainNode>();
  private m: Mixer;
  private until = 0;
  private depth = 1;
  rest = 1;
  private sent = -1;
  constructor(m: Mixer) { this.m = m; }

  dip(db: number, hold: number) {
    const now = this.m.ac.currentTime, g = amp(-db);
    this.depth = now < this.until ? Math.min(this.depth, g) : g;
    this.until = Math.max(this.until, now + hold);
    this.apply();
  }
  get gain() { return this.rest * (this.m.ac.currentTime < this.until ? this.depth : 1); }

  apply() {
    const g = this.gain, now = this.m.ac.currentTime, moved = Math.abs(g - this.sent) > 0.01;
    for (const [v] of this.stages) if (!v.alive) this.stages.delete(v);
    for (const v of this.m.voices) {
      if (!v.loop || !v.pos || !(v.name.startsWith('siren') || v.name === 'helicopter')) continue;
      let s = this.stages.get(v);
      if (!s) {
        s = this.m.ac.createGain(); s.gain.value = g;
        v.src.disconnect(); v.src.connect(s).connect(v.out);
        this.stages.set(v, s);
      } else if (moved) s.gain.setTargetAtTime(g, now, g < this.sent ? 0.04 : 0.3);
    }
    if (moved) this.sent = g;
  }
  release() {
    this.rest = 1; this.until = 0; this.apply();
    for (const [v, s] of this.stages) if (v.alive) s.gain.setTargetAtTime(1, this.m.ac.currentTime, 0.3);
  }
}

export class ChaseSound {
  readonly heard: string[] = [];
  readonly spoke: { who: string; seed: string | number; gender: Gender; voice: Gender }[] = [];
  readonly watch = new Watch();
  readonly room: Room;
  voices: Voices;
  recorded = false;
  private ctx: Ctx;
  private m: Mixer;
  private rng: Rng;
  private parts = new Map<string, { x: Float32Array; real: boolean }>();
  private made = new Map<string, Variant & { seconds: number }>();
  private loading: Promise<void> | null = null;
  private ready = false;
  private broken = false;
  private on = false;
  private acc = 0;
  private after = 0;
  private line: Line | null = null;
  private voice: Voice | null = null;
  private busy = 0;
  private hold = 0;
  private lent: { mood: Mood; until: number } | null = null;
  private threat: { at: V3; t: number } | null = null;
  private quietFor = 0;
  private errors = 0;
  private tapped = false;
  private reading: Reading = { level: 0, state: 'responding', searching: false, shake: 0, arrest: 0, escape: 0, left: Infinity, danger: 0 };
  private readonly src: Source = (n) => this.parts.get(n)?.x ?? new Float32Array(1);

  constructor(ctx: Ctx, m: Mixer) {
    this.ctx = ctx; this.m = m; this.rng = mulberry(ctx.config?.seed ?? 1, 'police-sound');
    this.voices = new Voices(this.rng); this.room = new Room(m);
  }

  private get now() { return this.m.ac.currentTime; }
  private get police(): PoliceService | undefined { return this.ctx.services.police; }
  private guard(f: () => void) { try { f(); } catch (e) { if (this.errors++ < 3) console.warn('[audio] chase', e); } }

  bind() {
    const ev = this.ctx.events, m = this.m;
    ev.on('police:level', (e) => this.guard(() => { if (e?.level > 0) this.open(); }));
    ev.on('police:escaped', () => this.guard(() => { if (this.on) { this.after = AFTER; this.cue({ cue: 'escaped' }); } }));
    ev.on('police:busted', (e) => this.guard(() => {
      if (!this.on) return;
      this.hush(); this.after = 0.5;
      if (!(e as { staged?: unknown } | undefined)?.staged) this.cue({ cue: 'busted' });
    }));
    ev.on('police:tactic', (e) => { if (e?.at && e.tactic !== 'intercept' && e.tactic !== 'flank') this.threat = { at: { x: e.at[0], y: m.listener.y, z: e.at[1] }, t: this.now }; });
    ev.on('player:died', () => this.guard(() => this.hush()));
    const play = m.play.bind(m);
    m.play = (def, o) => (!this.broken && def.name === 'police_radio' && (this.on || (!!this.police && isAiring(this.police))) ? this.stand(o) : play(def, o));
    this.tap();
    if ((this.police?.level ?? 0) > 0) this.open();
  }

  private stand(o?: PlayOpts) {
    if (!this.on) {
      const by = spokenBy(this.police!) ?? undefined;
      const go = () => this.guard(() => {
        if (this.on) return;
        this.line = { who: by?.who.role === 'dispatch' ? 'Dispatch' : 'Unit', text: 'x'.repeat(40), at: this.now, by, mood: 'calm' };
        this.hold = this.busy = 0;
        this.speak();
        this.room.release();
      });
      if (this.voices.list.length) go(); else void this.prepare().then(go);
      return null;
    }
    if (!this.tapped || o?.at) this.guard(() => { if (!this.line) this.line = { who: 'Unit', text: 'x'.repeat(40), at: this.now }; });
    return null;
  }

  private tap() {
    const f = this.police as (PoliceService & { say?: Say }) | undefined;
    if (this.tapped || !f || typeof f.say !== 'function') return;
    const say = f.say.bind(f);
    this.tapped = true;
    f.say = (who, text, force) => {
      const hud = this.ctx.services.hud;
      if (!this.on || !hud || typeof hud.subtitle !== 'function') return say(who, text, force);
      const show = hud.subtitle;
      let got: [string, string] | null = null;
      hud.subtitle = (w, t, s) => { got = [w, t]; return show.call(hud, w, t, s); };
      try { say(who, text, force); } finally { hud.subtitle = show; }
      const g = got as [string, string] | null;
      if (g?.[1]) this.line = { who: g[0], text: g[1], at: this.now, by: spokenBy(f) ?? undefined };
    };
  }

  private open() {
    this.after = 0;
    if (this.on) return;
    this.on = true; this.acc = LOOK; this.quietFor = 0;
    this.watch.reset(); this.reading.level = 0;
    this.tap();
    void this.prepare();
    const m = this.m, update = m.update;
    const tick = (dt: number) => {
      update.call(m, dt);
      if (this.ctx.state?.paused) return;
      if ((this.acc += dt) < LOOK) return;
      const step = Math.min(this.acc, 0.5); this.acc = 0;
      this.guard(() => this.step(step));
      if (!this.on && m.update === tick) m.update = update;
    };
    m.update = tick;
  }

  prepare() {
    return (this.loading ??= (async () => {
      const m = this.m;
      const foley = foleyOf(this.ctx.services.audio);
      if (foley) { void foley.open(); await within(foley.want('police'), 1500); }
      await Promise.all([...PLAIN.map((n) => this.part(n, false)), ...BODIES.map((n) => this.part(n, true))]);
      const talk = this.gather().catch(() => {});
      const first = this.police?.level ?? 0;
      if (first > 0) { await new Promise((ok) => setTimeout(ok, 0)); this.build('raise', first); }
      this.ready = true;
      void this.warm();
      await talk;
      for (const g of GENDERS) this.voices.fill(g);
    })().catch((e) => { this.broken = !this.ready; console.warn('[audio] chase', e); }));
  }

  private synth(name: string) {
    const def = SOUNDS.get(name);
    return new Promise<Variant | null>((ok) => {
      if (!def) return ok(null);
      const t = setTimeout(() => ok(null), 4000);
      this.m.job({ kind: 'sound', name, variant: Math.floor(this.rng() * def.vars) }, (d) => { clearTimeout(t); ok({ buffer: this.m.buffer(d.pcm), gain: 1, authored: false }); });
    });
  }

  private async part(name: string, real: boolean) {
    const def = SOUNDS.get(name), m = this.m;
    if (!def) return;
    let v: Variant | null = null;
    if (real && m.hasClip(name)) v = await within(new Promise<Variant>((ok) => m.load(def, ok)), 1500);
    v ??= await this.synth(name);
    if (v) this.parts.set(name, { x: copy(v.buffer), real: v.authored });
  }

  private async gather() {
    const assets: Pick<Assets, 'fetch' | 'entries'> | undefined = this.ctx.assets;
    if (!assets?.entries?.size || typeof OfflineAudioContext === 'undefined') return;
    const ac = new OfflineAudioContext(1, 1, DECODE);
    for (const name of TALK) {
      const e = [...assets.entries.values()].find((q) => q.category === 'audio' && q.path && q.extra?.takes_for === name && Array.isArray(q.extra.takes));
      if (!e) continue;
      try {
        const r = await assets.fetch(e.path);
        if (!r.ok) continue;
        const all = await ac.decodeAudioData(await r.arrayBuffer());
        const takes = (e.extra!.takes as { start: number; length: number; voice?: string; gender?: string }[]).filter((t) => t && t.start >= 0 && t.length > 0.8 && t.length < 10);
        const n = Math.min(KEEP, takes.length);
        for (let i = 0; i < n; i++) {
          const t = takes[Math.floor((i * takes.length) / n)], a = Math.round(t.start * all.sampleRate), len = Math.min(all.length - a, Math.round(t.length * all.sampleRate));
          if (len <= 0) continue;
          const kept = this.voices.add(withSlice(all, 0, a, len, (x) => ingredient(x, all.sampleRate)), name === 'police_radio', t);
          if (!kept) continue;
          this.recorded = true;
          if (i % 4 === 3) await new Promise((ok) => setTimeout(ok, 0));
        }
      } catch {   }
    }
  }

  private read(): Reading {
    const f = this.police!, s = f.status, r = this.reading;
    r.level = f.level; r.searching = !!f.searching;
    r.state = s?.state ?? (r.searching ? 'searching' : f.pursuing ? 'chasing' : 'responding');
    if (r.searching) r.state = 'searching'; else if (r.state === 'searching') r.state = 'chasing';
    r.shake = s?.shake || 0; r.arrest = f.arrest || 0; r.escape = f.escape || 0; r.left = s?.left ?? Infinity;
    r.warn = s?.warn; r.help = s?.help; r.danger = 0;
    const me = this.ctx.services.player?.position;
    if (r.searching && me && s?.sight) {
      const look = (p: V3, yaw: number) => {
        const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz) || 1, [fx, fz] = yawForward(yaw);
        r.danger = Math.max(r.danger, dangerOf(d, s.sight, (dx * fx + dz * fz) / d));
      };
      for (const u of f.units) if (u.siren) look(u.position, u.yaw);
      for (const o of f.officers ?? []) if (o.state === 'search') look(o.position, o.yaw);
    }
    return r;
  }

  step(dt: number) {
    const f = this.police;
    if (!f) return this.close();
    if (f.level > 0) {
      this.after = 0;
      if (!this.ready) return;
      const r = this.read();
      if (this.line && !this.watch.now) this.line.at = this.now;
      for (const c of this.watch.step(r, dt)) this.cue(c);
      this.room.rest = r.searching ? amp(-5 - 4 * clamp(r.escape)) : r.state === 'losing' ? amp(-2.5) : 1;
      this.fill(r, dt);
    } else {
      this.reading.level = 0; this.reading.searching = false; this.reading.warn = undefined;
      this.watch.reset();
      this.room.rest = 1;
      if ((this.after -= dt) <= 0 && this.now > this.busy) return this.close();
    }
    this.room.apply();
    this.speak();
  }

  private close() { this.on = false; this.line = null; this.room.release(); this.watch.reset(); }

  private fill(r: Reading, dt: number) {
    this.quietFor += dt;
    const mood = moodOf(r), gap = r.searching ? 14 : [0, 16, 12, 8][MOODS.indexOf(mood)];
    if (this.quietFor < gap || this.line || r.state === 'responding') return;
    this.quietFor = -this.rng() * 3;
    const u = this.police!.units.find((q) => q.siren);
    if (u || r.searching) this.line = { who: u ? signOf(u.id) : 'Dispatch', text: 'x'.repeat(20), at: this.now, mood, by: { who: u ? this.aboard(u) : deskOf('Dispatch') } };
  }

  private get seated() { return !!this.ctx.services.player?.vehicle; }

  private start(name: string, v: Variant, o: PlayOpts) {
    const def: SoundDef = { ...SOUNDS.get('police_radio')!, name, dur: v.buffer.duration, bus: 'sfx' };
    return this.m.start(def, v, { bus: 'sfx', ...o });
  }
  private variant(c: Made, real: boolean) { return { buffer: this.m.buffer({ rate: RATE, ch: [c.x] }), gain: c.gain, authored: real, seconds: c.seconds }; }
  private note(s: string) { this.heard.push(s); if (this.heard.length > 60) this.heard.shift(); }

  private lean(side: number, at?: V3 | null): PlayOpts {
    const l = this.m.listener, f = this.m.facing;
    let a = 0.6, s = side;
    if (!side && at) {
      const dx = at.x - l.x, dz = at.z - l.z, d = Math.hypot(dx, dz);
      if (d > 1) { a = (dx * f.x + dz * f.z) / d; s = (dz * f.x - dx * f.z) / d; }
    }
    if (Math.abs(s) < 0.15 && !at) return {};
    return { at: { x: l.x + (a * f.x - s * f.z) * 2, y: l.y, z: l.z + (a * f.z + s * f.x) * 2 }, range: 10, carry: 1, outside: false };
  }

  cue(c: Moment) {
    if (!this.ready) return;
    const now = this.now, lead = LEAD[c.cue], lends = LENDS[c.cue];
    if (lends) this.lent = { mood: lends, until: now + 2.5 };
    if (lead) { this.hold = now + lead; if (c.cue !== 'opening' && c.cue !== 'spotted') { this.voice?.stop(0.1); this.busy = 0; } }
    const stung = STUNG[c.cue], st = stung ? stingsOf(this.m) : undefined;
    if (stung && (!st || !st.quiet || st.level(stung) !== null)) {
      if (c.cue !== 'raise') return;
      c = { ...c, volume: 0.5 };
    }
    const key = `${c.cue}${c.n ?? ''}`, v = this.build(c.cue, c.n);
    const from = c.cue === 'warn' ? this.lean(c.side ?? 0, this.threat && now - this.threat.t < 4 ? this.threat.at : this.nearest(true)?.position) : {};
    const volume = (c.volume ?? 1) * (this.seated ? SEATED : 1) * (from.at ? 1.5 : 1);
    this.start(`chase_${c.cue}`, v, { ...from, volume, pitch: c.pitch ?? 1 });
    if (lead) {
      this.room.dip(c.cue === 'spotted' || c.cue === 'opening' ? 5 : 9, Math.min(1.2, v.seconds));
      this.m.ducking.event({ name: 'police_radio', bus: 'sfx', dur: Math.min(1.5, v.seconds), level: 1 });
    }
    this.note(key);
  }

  private build(cue: Cue, n?: number) {
    const key = `${cue}${n ?? ''}`;
    let v = this.made.get(key);
    if (!v) this.made.set(key, (v = this.variant(makeCue(cue, this.src, n), this.parts.get('countdown')?.real ?? false)));
    return v;
  }
  private async warm() {
    for (const cue of Object.keys(LOUD) as Cue[]) {
      await new Promise((ok) => setTimeout(ok, 50));
      this.guard(() => { this.build(cue, cue === 'raise' ? Math.min(5, (this.police?.level ?? 0) + 1) : undefined); });
    }
  }

  private nearest(cars: boolean): { position: V3; cop?: Cop } | null {
    const f = this.police!, l = this.m.listener;
    let best: { position: V3; cop?: Cop } | null = null, gap = Infinity;
    for (const o of (f.officers ?? []) as readonly Cop[]) {
      if (o.state === 'down' || o.state === 'leave' || o.state === 'return') continue;
      const d = Math.hypot(o.position.x - l.x, o.position.z - l.z) * (o.sees ? 0.6 : 1);
      if (d < gap) { gap = d; best = { position: o.position, cop: o }; }
    }
    if (cars) for (const u of f.units) { const d = Math.hypot(u.position.x - l.x, u.position.z - l.z); if (u.siren && d < gap) { gap = d; best = { position: u.position }; } }
    return best;
  }

  private aboard(v: PoliceService['units'][number]): PolicePersona {
    const C = this.ctx.services.characters, crews = (this.police as unknown as Desk).crews;
    return personaFor(C, crews && C ? crews.driver(C, v) : driverOf(C, v));
  }

  private high(o: Cop) { return personaFor(this.ctx.services.characters, o.ch?.appearance ?? o.look, o.ch, o.id).voice.register === 'high'; }

  private speaker(l: Line): Spoken {
    if (l.by) return l.by;
    const f = this.police as unknown as Desk;
    if (f.cops && f.cars) return speakerOf(f, l.who, signOf);
    const o = l.who === 'Officer' ? this.nearest(false)?.cop : undefined;
    return o ? { who: personaFor(this.ctx.services.characters, o.ch?.appearance ?? o.look, o.ch, o.id), cop: o } : { who: deskOf(l.who) };
  }

  private other(s: Spoken): PolicePersona | null {
    const u = this.police?.units.find((q) => q.siren && q !== s.car?.v);
    if (u) return this.aboard(u);
    return s.who.role === 'dispatch' ? null : deskOf('Dispatch');
  }

  private speak() {
    const l = this.line, now = this.now;
    if (!l || now < this.hold) return;
    if (!this.voices.list.length) { if (now - l.at > PATIENCE) this.line = null; return; }
    const lent = this.lent && now < this.lent.until ? this.lent.mood : null;
    if (now < this.busy && !lent) { if (now - l.at > PATIENCE) this.line = null; return; }
    this.line = null; this.lent = null;
    const mood = l.mood ?? lent ?? moodOf(this.reading);
    const s = this.speaker(l), by = s.cop as Cop | undefined;
    const far = by ? this.m.dist(by.position) : Infinity;
    const aloud = !!by && far < 45 && !this.seated;
    const c = aloud ? call(this.voices, s.who, mood, this.rng) : transmission(this.voices, this.src, s.who, mood, this.rng, l.text.length, l.who === 'Dispatch', this.other(s));
    this.voice?.stop(0.08);
    const from = aloud ? this.lean(0, by!.position) : {};
    const volume = (this.seated ? SEATED : 1) * (c.made ? 0.6 : 1) * (l.mood ? 0.7 : 1) * (from.at ? 1.6 * (1 - 0.25 * clamp(far / 45)) : 1);
    this.voice = this.start(aloud ? 'chase_officer' : 'chase_radio', this.variant(c, !c.made), { ...from, volume });
    this.spoke.push({ who: l.who, seed: s.who.seed, gender: s.who.gender, voice: c.gender });
    if (this.spoke.length > 60) this.spoke.shift();
    this.busy = now + c.seconds + 1; this.quietFor = Math.min(this.quietFor, 0);
    this.room.dip(l.mood ? 4 : 7, c.seconds);
    this.m.ducking.event({ name: 'police_radio', bus: 'sfx', dur: c.seconds, level: l.mood ? 0.5 : 1 });
    this.note(`${aloud ? 'officer' : 'radio'}:${mood}`);
  }

  private hush() { this.line = null; this.voice?.stop(0.1); this.voice = null; this.busy = 0; }
}

const copy = (b: AudioBuffer) => withSlice(b, 0, 0, Math.min(b.length, b.sampleRate * 3), (x) => ingredient(x, b.sampleRate));
const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);

const hosts = new WeakMap<object, ChaseSound>();
export const chaseSoundOf = (service: object | undefined) => (service && hosts.get(service)) || null;

export function chaseSound(ctx: Ctx, m: Mixer) {
  if (!allows('police')) return null;
  const c = new ChaseSound(ctx, m);
  c.bind();
  if (ctx.services.audio) hosts.set(ctx.services.audio, c);
  return c;
}
