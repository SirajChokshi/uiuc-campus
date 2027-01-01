import type { Assets, AssetEntry } from '../../core/assets.ts';
import type { VehicleKind } from '../vehicles/api.ts';
import { isScoreEntry } from './adaptive/entry.ts';
import { ENGINES, SOUNDS, clipStem, isMusicClip, matchClip, normName, type SoundDef } from './library.ts';
import { matchGainLater } from './hillclimb/fzarrive-gain.ts';
import { Beds, streams } from './hillclimb/stpeak-beds.ts';
import { measured, packable, packed } from './hillclimb/mem-sfx-pack.ts';
import type { Clip, ClipSource } from './mixer.ts';
import { STATIONS } from './music.ts';
import { OWN_STINGERS } from './score/stingers.ts';
import { byRegister, entryRegister, hasVoices } from './voice/register.ts';

interface Slot { entries: AssetEntry[]; clips: Clip[]; loading: Promise<void> | null; settled: boolean }

const FALLBACK: Record<string, string> = {
  door_heavy: 'door', door_auto: 'door_open', horn_double: 'horn', crash: 'crash_heavy', kick: 'punch_heavy', hurt: 'punch', step_dirt: 'step_gravel', bus_door_close: 'bus_door', pay: 'buy', amb_room: 'amb_hallway', amb_office: 'amb_library', amb_classroom: 'amb_office', engine_start_sport: 'engine_start', engine_stop_sport: 'engine_stop', engine_firetruck: 'engine_truck', engine_ambulance: 'engine_truck', elevator_door: 'door_auto',
  thunder: 'thunder_close', thunder_far: 'thunder', thunder_close: 'thunder', punch_heavy: 'punch', step_brick: 'step_concrete', step_asphalt: 'step_concrete',
};

function engineKinds(e: AssetEntry): (VehicleKind | 'bus_electric' | 'car_electric' | 'cart_electric' | 'moped')[] {
  const words = new Set(normName(`${e.id} ${e.extra?.engine ?? ''} ${(Array.isArray(e.tags) ? e.tags : []).join(' ')}`).split('_'));
  const kinds = (Object.keys(ENGINES) as VehicleKind[]).filter((k) => ENGINES[k].cyl && k !== 'ambulance');
  const ev = words.has('electric') || words.has('ev');
  if (!ev && (words.has('moped') || words.has('motorcycle') || words.has('motorbike'))) return ['moped'];
  if (words.has('scooter')) return ['scooter'];
  if (ev) return words.has('bus') || words.has('truck') ? ['bus_electric'] : words.has('cart') ? ['cart_electric'] : ['car_electric'];
  if (words.has('diesel') || words.has('truck') || words.has('bus')) return ['truck', 'bus', 'firetruck', 'ambulance'];
  const cyl = Number(e.extra?.cylinders) || 0;
  const light = kinds.filter((k) => !ENGINES[k].clatter);
  if (cyl === 4) return light.filter((k) => ENGINES[k].cyl === 4);
  if (cyl === 6) return words.has('sport') || words.has('sports') ? ['sports'] : ['suv', 'van'];
  if (cyl === 8) return ['pickup', 'police', 'suv', 'van'];
  const named = kinds.filter((k) => words.has(k));
  return named.length || cyl ? named : light;
}

function kept(name: string, entries: AssetEntry[]) {
  if (entries.length <= 6 || !hasVoices({ name, group: 'Assets' })) return entries.slice(0, 6);
  const tagged = byRegister(entries.map((e) => ({ e, voice: entryRegister(e) })), 3).map((t) => t.e);
  return [...tagged, ...entries.filter((e) => !tagged.includes(e))].slice(0, 6);
}

function isImpact(e: AssetEntry) {
  const words = `${e.id} ${e.name ?? ''} ${Array.isArray(e.tags) ? e.tags.join(' ') : ''}`;
  return /impact|punch|hit/i.test(words) && !/voice|grunt|groan|ouch|scream|pain|cry|yell/i.test(words);
}

export function indexClips(entries: Iterable<AssetEntry>) {
  const index = new Map<string, AssetEntry[]>();
  const add = (k: string, e: AssetEntry) => { const l = index.get(k); if (l) l.push(e); else index.set(k, [e]); };
  const extra = new Map<string, SoundDef>();
  for (const e of entries) {
    if (e.category !== 'audio' || !e.path) continue;
    if (isScoreEntry(e) || e.extra?.takes_for) continue;
    const name = matchClip(e), stem = clipStem(e.id);
    if (e.audio?.loop && (e.subcategory === 'engine' || typeof e.extra?.rpm === 'number') && !SOUNDS.has(stem)) {
      for (const k of engineKinds(e)) add(`engine_${k}`, e);
    } else if (isMusicClip(e)) {
      const words = new Set(normName(`${e.id} ${e.subcategory ?? ''} ${(Array.isArray(e.tags) ? e.tags : []).join(' ')}`).split('_'));
      const st = STATIONS.find((s) => words.has(s.id) || normName(s.genre).split('_').some((w) => w.length > 2 && words.has(w)));
      add(st ? `music:${st.id}` : 'music:*', e);
    } else if (/^(altgeld_|tower_)?chimes$/.test(stem) || (e.subcategory === 'chimes' && e.extra?.melody)) add('chimes_concert', e);
    else if (name && !(OWN_STINGERS.has(name) && !e.extra?.sound)) add(name, e);
    const raw = normName(e.id);
    if (!SOUNDS.has(raw) && raw !== name) {
      extra.set(raw, { name: raw, group: 'Assets', desc: e.name ?? e.id, dur: e.audio?.duration_s ?? 1, make: () => {}, level: e.audio?.loop ? 0.06 : 0.1, bus: e.audio?.loop && !e.audio.spatial ? 'ambience' : 'sfx', loop: e.audio?.loop ? 'exact' : undefined, vars: 1, jitter: 0, range: 8, gap: 0.03, rate: 24000 });
      add(raw, e);
    }
  }
  const spare = index.get('music:*') ?? [];
  index.delete('music:*');
  for (const st of STATIONS) {
    if (!spare.length) break;
    if (!index.has(`music:${st.id}`)) index.set(`music:${st.id}`, [spare.shift()!]);
  }
  return { index, extra };
}

export class Clips implements ClipSource {
  private slots = new Map<string, Slot>();
  readonly extra: Map<string, SoundDef>;
  private ac: BaseAudioContext;
  private assets: Pick<Assets, 'fetch'>;
  private beds: Beds | null | undefined;
  private once = new Map<string, Promise<AudioBuffer>>();

  constructor(ac: BaseAudioContext, assets: Pick<Assets, 'fetch'>, index: Map<string, AssetEntry[]>, extra: Map<string, SoundDef>) {
    this.ac = ac; this.assets = assets; this.extra = extra;
    for (const [k, entries] of index) this.slots.set(k, { entries: k.startsWith('music:') ? entries.slice(0, 1) : kept(k, entries), clips: [], loading: null, settled: false });
    for (const [k, f] of Object.entries(FALLBACK)) if (!this.slots.has(k) && this.slots.has(f)) this.slots.set(k, { ...this.slots.get(f)!, clips: [] });
  }

  has(name: string) { const s = this.slots.get(name); return !!s && (!s.settled || s.clips.length > 0); }

  load(name: string): Promise<Clip[]> {
    const s = this.slots.get(name);
    if (!s) return Promise.resolve([]);
    const def = SOUNDS.get(name) ?? this.extra.get(name);
    s.loading ??= Promise.all(s.entries.map(async (e): Promise<Clip | null> => {
      try {
        const r = await this.assets.fetch(e.path);
        if (!r.ok) return null;
        const data = await r.arrayBuffer();
        const trim = 10 ** (Math.max(-12, Math.min(12, Number(e.extra?.gain_db) || 0)) / 40);
        let bed: { buffer: AudioBuffer; gain: number } | null = null;
        if (streams(def, e.path, e.audio?.duration_s)) {
          if (this.beds === undefined) this.beds = Beds.open(this.ac);
          const refetch = async () => { const again = await this.assets.fetch(e.path); if (!again.ok) throw new Error(e.path); return again.arrayBuffer(); };
          bed = (await this.beds?.load(e.path, data, def?.level ?? 0.055, refetch)) ?? null;
        }
        const share = !bed && packable(this.ac, def);
        let got = share ? this.once.get(e.path) : undefined;
        if (share && !got) this.once.set(e.path, (got = this.ac.decodeAudioData(data).then((b) => packed(this.ac, b, def))));
        const buffer = bed?.buffer ?? await (got ?? (name.startsWith('music:') ? new OfflineAudioContext(2, 1, 32000) : this.ac).decodeAudioData(data));
        const gain = (bed?.gain ?? await measured(buffer, (b) => matchGainLater(this.ac, b, def?.level ?? 0.055, !def || !!def.loop))) * trim;
        const rpm = Number(e.extra?.rpm ?? e.extra?.base_rpm) || undefined;
        const speed = Number(e.extra?.speed_mps) || undefined;
        const title = typeof e.extra?.title === 'string' ? e.extra.title : e.name;
        const voice = name.startsWith('music:') ? undefined : entryRegister(e);
        const impact = !voice && name === 'hurt' && isImpact(e);
        return gain > 0 ? { buffer, gain, rpm, speed, title, ...(voice && { voice }), ...(impact && { impact }) } : null;
      } catch { return null; }
    })).then((list) => { s.clips = list.filter((c): c is Clip => !!c).sort((a, b) => (a.rpm ?? 0) - (b.rpm ?? 0)); s.settled = true; });
    return s.loading.then(() => s.clips);
  }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const s = this.slots.get(def.name);
    if (!s) return [];
    if (s.settled) return s.clips;
    const p = this.load(def.name);
    if (!ready) return [];
    void p.then(ready);
    return null;
  }
}
