import { allows } from '../../../core/peaceful.ts';

import { apart, keepLatest } from '../backlog.ts';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Services } from '../../../core/types.ts';
import { isGender, type Appearance, type Gender } from '../../characters/api.ts';
import { lookGender } from '../../player/voice/gender.ts';
import { clamp } from '../dsp.ts';
import { firstRefusal, jackVoices } from '../entry-jackfeel/voices.ts';
import { SOUNDS } from '../library.ts';
import { matchGain, type Clip, type Mixer, type PlayOpts } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { FightVoices, HERO, heroBlow, meleeVoices, pedBlow, type Bark } from './fight-voices.ts';
import { overFights, takesGrunt } from '../entry-fraysound/index.ts';
import { Melee } from './melee.ts';
import { IDLE } from './reels.ts';
import { REGISTERS, entryRegister, genderOfRegister, takeRegister, type Register } from '../voice/register.ts';
import { heroSpeaker, speakerFor, speakerOf, type Speaker } from '../voice/speakers.ts';
import type { Part, Stage } from './stage.ts';

interface Take { start: number; length: number; voice?: Register; gender?: string; trim_db?: number }
interface Voice { entry: AssetEntry; level: number; clips: Record<Register, Clip[]> | null; loading: Promise<void> | null; failed: boolean; last: Clip | null }

const LEVEL: Record<string, number> = { grunt_effort: 0.07, grunt_heavy: 0.09 };
const EACH = 8;
const REF = 0.04;
const fin = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);

export const speaker = (id: number, who?: Gender | object | null): Speaker => speakerFor(id, who);
export const heroVoice = (s: Partial<Services>): Register => heroSpeaker(s).voice;

interface Looked { look?: unknown; ped?: Looked; fighter?: Looked; actor?: Looked; body?: Looked }

export function fighterLook(e: unknown, s?: Partial<Services>): Gender | undefined {
  const k = e as Looked | undefined;
  for (const p of [k?.ped, k?.fighter?.ped, k?.fighter?.actor, k?.fighter?.body, k]) {
    const look = p?.look as Appearance | null | undefined;
    if (look && isGender(look.gender)) return lookGender(look, s?.characters) ?? look.gender;
  }
  return undefined;
}

export class Grunts {
  private m: Mixer; private assets: Pick<Assets, 'fetch'>;
  private sets = new Map<string, Voice>();
  private used = 0;

  constructor(m: Mixer, assets: Pick<Assets, 'fetch' | 'entries'> | undefined) {
    this.m = m; this.assets = assets!;
    if (typeof OfflineAudioContext === 'undefined') return;
    for (const e of assets?.entries?.values() ?? []) {
      const n = e?.extra?.takes_for;
      if (e.category === 'audio' && e.path && typeof n === 'string' && Object.hasOwn(LEVEL, n) && Array.isArray(e.extra!.takes) && !this.sets.has(n)) {
        this.sets.set(n, { entry: e, level: LEVEL[n], clips: null, loading: null, failed: false, last: null });
      }
    }
  }
  get bytes() { let b = 0; for (const s of this.sets.values()) for (const c of [...(s.clips?.low ?? []), ...(s.clips?.high ?? [])]) b += c.buffer.length * 4; return b; }

  load() {
    this.used = this.m.ac.currentTime;
    return Promise.all([...this.sets.values()].map((s) => (s.clips || s.failed ? null : (s.loading ??= this.decode(s).catch(() => null).then((c) => {
      s.clips = c; s.failed = !c; s.loading = null;
    })))));
  }
  trim(idle = IDLE) {
    if (this.m.ac.currentTime - this.used < idle) return;
    for (const s of this.sets.values()) { s.clips = null; s.last = null; }
  }

  private async decode(s: Voice) {
    const r = await this.assets.fetch(s.entry.path);
    if (!r.ok) return null;
    const all = await new OfflineAudioContext(1, 1, Math.round(fin(s.entry.extra?.decode_rate, 22050, 16000, 48000))).decodeAudioData(await r.arrayBuffer());
    const sr = all.sampleRate, out: Record<Register, Clip[]> = { low: [], high: [] };
    const whole = entryRegister(s.entry);
    for (const reg of REGISTERS) {
      const mine = (s.entry.extra!.takes as Take[]).filter((t) => t && (takeRegister(t) ?? whole) === reg), step = Math.max(1, mine.length / EACH);
      for (let i = 0; i < mine.length; i += step) {
        const t = mine[Math.floor(i)], a = Math.round(fin(t.start, 0, 0, all.duration) * sr), n = Math.min(all.length - a, Math.round(fin(t.length, 0, 0, 5) * sr));
        if (n < sr * 0.05) continue;
        const buffer = this.m.ac.createBuffer(1, n, sr), up = Math.round(sr * 0.006), down = Math.min(n >> 2, Math.round(sr * 0.03));
        withSlice(all, 0, a, n, (d) => {
          for (let j = 0; j < up; j++) d[j] *= j / up;
          for (let j = 0; j < down; j++) d[n - 1 - j] *= j / down;
          buffer.copyToChannel(d, 0);
        });
        const gain = (matchGain(buffer, REF, false) / REF) * 10 ** (fin(t.trim_db, 0, -24, 12) / 20) * s.level;
        if (gain > 0) out[reg].push({ buffer, gain, voice: reg });
        await new Promise((ok) => setTimeout(ok, 0));
      }
    }
    return out.low.length || out.high.length ? out : null;
  }

  say(name: string, voice: Register, o: PlayOpts) {
    if (takesGrunt(this.m, name, { ...o, voice })) return true;
    const s = this.sets.get(name);
    const list = s?.clips?.[voice];
    if (!s || !list?.length) return false;
    const pool = list.length > 1 ? list.filter((c) => c !== s.last) : list;
    const c = (s.last = pool[Math.floor(this.m.rng() * pool.length)]);
    this.used = this.m.ac.currentTime;
    this.m.start(SOUNDS.get(name)!, { ...c, authored: true }, { ...o, voice, gender: genderOfRegister(voice), range: 8, pitch: clamp(o.pitch ?? 1, 0.9, 1.1) * (0.97 + this.m.rng() * 0.06) });
    return true;
  }
}

export const fights = (s: Stage): Part | null => (allows('fight') ? overFights(s, plainFights) : {});
function plainFights({ ctx, m, shot, out, on, queue, held }: Stage): Part | null {
  const melee = new Melee(ctx, m, out, on, queue, held);
  const voices = new FightVoices(ctx.rng('fight-voices')), grunts = new Grunts(m, ctx.assets);
  const due: { b: Bark; id: number; at?: V3; who: Speaker }[] = [];
  let combo = 0, swung = -9, look = 0;
  const say = (b: Bark | null, id = HERO, at?: V3, e?: unknown) => { if (b) keepLatest(due, { b, id, at, who: at ? speakerOf(ctx.services, e, at, id, fighterLook(e, ctx.services)) : heroSpeaker(ctx.services) }); };
  const drop = (id: number) => { const n = due.length; for (let i = n - 1; i >= 0; i--) if (due[i].id === id && due[i].b.name !== 'grunt_effort') due.splice(i, 1); return n > due.length; };
  const bus = { on } as unknown as typeof ctx.events;
  meleeVoices(bus, voices, () => ctx.time, say, drop);
  for (const k of ['melee:engage', 'melee:swing']) (on as unknown as (k: string, f: () => void) => void)(k, () => { void grunts.load(); });
  on('player:attack', (e) => {
    void grunts.load();
    combo = e.combo ?? 0; swung = ctx.time;
    if (!(e as { move?: string }).move) say(voices.swing(HERO, combo, ctx.time));
  });
  on('player:knocked', (e) => melee.fromFall(e.kind === 'stagger' ? 'stagger' : 'knockdown', e.source, e.strength));
  on('ped:hit', (e) => {
    const at = Number.isFinite(e.x) ? e : e.ped?.position, id = e.ped?.id ?? 0;
    const car = e.cause ? e.cause === 'vehicle' : e.byPlayer && ctx.services.player.mode === 'drive';
    if (!at || car || voices.covered(id, ctx.time)) return;
    const b = pedBlow(e.ped, !!e.byPlayer && combo >= 2 && ctx.time - swung < 0.6, false, e.speed);
    say(voices.hurt(id, b.force, b.heavy, ctx.time), id, { x: at.x, y: at.y, z: at.z }, e);
  });
  on('player:damaged', (e) => {
    if (e.source !== 'fight' || (e.amount ?? 1) < 1 || voices.covered(HERO, ctx.time)) return;
    void grunts.load();
    const b = heroBlow(e.amount ?? 1);
    say(voices.hurt(HERO, b.force, b.heavy, ctx.time));
  });
  const jacked = jackVoices(ctx, grunts, shot, on, () => heroVoice(ctx.services), (seed, driver) => speaker(seed, driver));
  return firstRefusal(jacked, {
    request(def, o) { melee.request(def, o); return false; },
    update(dt) { melee.follow(dt); if ((look -= dt) <= 0) { look = 5; grunts.trim(); } },
    settle() {
      apart(() => melee.update());
      for (const { b, at, who } of due.splice(0)) apart(() => {
        const o: PlayOpts = { ...(at ? { at: { x: at.x, y: at.y + 1.6, z: at.z } } : {}), volume: b.volume, delay: b.delay || undefined, pitch: who.pitch * b.pitch, voice: who.voice, gender: who.gender };
        if (at && m.dist(at) > 30) return;
        if (grunts.say(b.name, who.voice, o)) {
          if (at && b.name === 'grunt_heavy') for (let i = queue.length - 1; i >= 0; i--) { const q = queue[i]; if (q.def.name === 'grunt' && q.o.at?.x === at.x && q.o.at?.z === at.z) queue.splice(i, 1); }
          return;
        }
        if (b.name === 'grunt_effort') return;
        shot('grunt', o);
      });
    },
  });
}
