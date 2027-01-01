import { Ambience } from '../ambience.ts';
import type { Clips } from '../clips.ts';
import { mulberry, rmsOf, type Pcm, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import { Mixer } from '../mixer.ts';
import type { Surroundings } from '../model.ts';
import { Radio } from '../radio.ts';
import { analyze, lufs, slice, type Analysis } from './analyze.ts';
import { readCrowd, type Person } from './crowd.ts';
import { chooseDetail } from './detail.ts';
import { Emitters, crowdPlaced } from './director.ts';
import type { Enclosure } from './geometry.ts';
import { blankScene, districtMix, emptySurround, placedMix, reverbOf, sealOf, type Scene } from './scene.ts';
import type { Source, Surround, ZoneMix } from './zones.ts';

export const DAY: Surroundings = { night: 0, hour: 14, weather: 'clear', crowd: 0.3, traffic: 0.5, green: 0.6, urban: 0.4, water: 0, works: 0, indoor: null, wind: 0.22 };
const L = { x: 0, y: 1.6, z: 0 };
const src = (x: number, z: number, kind = '', up = 1): Source => ({ at: { x, y: up, z }, dist: Math.hypot(x, z), kind, id: kind || 'x' });

export function people(n: number, rng: Rng, cx = 0, cz = 0, spread = 25): Person[] {
  const out: Person[] = [];
  for (let i = 0; i < n; i++) {
    const prev = out[i - 1], pair = prev && i % 3 === 1;
    const x = pair ? prev.position.x + 0.8 : cx + (rng() * 2 - 1) * spread, z = pair ? prev.position.z : cz + (rng() * 2 - 1) * spread;
    const state = pair || (i % 3 === 0 && i % 2 === 0) ? 'chat' : 'walk';
    out.push({ id: i, position: { x, y: 0, z }, state, velocity: { x: state === 'walk' ? 1.3 : 0, y: 0, z: 0 } });
  }
  return out;
}

const walls = (d: number, h: number): Enclosure => ({ closed: 0.8, canyon: 0.9, cover: 0, clearance: 4, bowl: 0, walls: [{ dist: d, dx: 1, dz: 0, height: h }, { dist: d * 1.3, dx: -1, dz: 0, height: h }] });

export interface Setup { s: Surroundings; sc: Scene; people: Person[] }
function setup(z: Partial<ZoneMix>, n: number, extra: Partial<Surround> = {}, s: Partial<Surroundings> = {}, sc: Partial<Scene> = {}): Setup {
  const ppl = people(n, mulberry(5, Object.keys(z).join()));
  return { s: { ...DAY, ...s }, people: ppl, sc: blankScene({ at: { ...emptySurround(z), ...extra }, crowd: readCrowd(ppl, L), ...sc }) };
}
const road = (x: number, z: number, weight = 0.8) => ({ ...src(x, z, 'secondary'), weight, dx: 0, dz: 1 });

export const SETUPS: Record<string, () => Setup> = {
  quad: () => setup({ quad: 1 }, 45, {}, { green: 1 }),
  street: () => setup({ street: 1 }, 30, { road: road(6, 0, 0.6), patio: src(-10, -5, 'patio'), food: src(-12, 8, 'food') }, { green: 0.5, traffic: 0.9 }, { room: walls(10, 12) }),
  night_street: () => setup({ street: 1 }, 25, { road: road(6, 0, 0.6), bar: src(12, -6, 'bar') }, { night: 1, hour: 23, traffic: 0.5 }, { room: walls(10, 12) }),
  downtown: () => setup({ downtown: 1 }, 25, { road: road(-12, 0, 1) }, { green: 0.3, traffic: 1 }, { room: walls(14, 25) }),
  stadium: () => setup({ stadium: 1 }, 10, { venue: { ...src(130, 0, 'venue', 20), dist: 20, size: 1, indoor: false, inside: false, radius: 110 } }, { hour: 15.375, green: 0.3 }),
  creek: () => setup({ creek: 1, quad: 0.2 }, 8, { creek: src(4, 3, 'creek', 0.3) }, { traffic: 0.5 }),
  dorm: () => setup({ dorm: 1 }, 12, { window: src(-18, -8, 'window', 6), pitch: src(25, 10, 'basketball') }, { hour: 18.5 }),
  homes: () => setup({ homes: 1 }, 2, {}, { green: 1, traffic: 0.6 }),
};

export interface Made { pcm: Pcm; ms: number; stats: Analysis }

export async function film(sec: number, build: (m: Mixer) => ((t: number, dt: number) => void) | void, o: { clips?: Clips | null; reverb?: boolean; rate?: number; every?: number } = {}): Promise<Made> {
  const rate = o.rate ?? 32000, ac = new OfflineAudioContext(2, Math.ceil(sec * rate), rate);
  const m = new Mixer(ac, { maxVoices: 64, reverb: o.reverb ?? true });
  m.clips = o.clips ?? null;
  m.setListener(L, { x: 0, y: 0, z: -1 });
  const tick = build(m), every = o.every ?? 0.25;
  m.setVolume(1);
  if (tick) for (let t = every; t < sec - every; t += every) {
    const at = t;
    void ac.suspend(at).then(() => { tick(at, every); m.update(every); void ac.resume(); });
  }
  const t0 = performance.now(), out = await ac.startRendering(), ms = performance.now() - t0;
  const pcm = { rate, ch: [out.getChannelData(0), out.getChannelData(1)] };
  return { pcm, ms, stats: analyze(slice(pcm, Math.min(1, sec / 4), sec)) };
}

export function stage(m: Mixer, su: Setup, o: { details?: boolean } = {}) {
  const recorded = (n: string) => m.hasClip(n), sc = (su.sc = { ...su.sc, recorded });
  const mix = districtMix(su.s, sc), seal = sealOf(su.s, sc), crowd = readCrowd(su.people, L);
  for (const [k, v] of Object.entries(mix)) if (v > 0.05) m.loop(SOUNDS.get(k)!, { volume: v, outside: true, bus: 'ambience' });
  m.seal(seal.amb, seal.sfx, 0);
  m.reflect(reverbOf(su.s, sc), 0);
  const em = new Emitters(m);
  em.set([...placedMix(su.s, sc, L), ...crowdPlaced(crowd)], true);
  const rng = mulberry(9, 'cues'), last = new Map<string, number>();
  let next = 0.6;
  const tick = (t: number, dt: number) => {
    em.update(dt);
    if (o.details !== false && t >= next) {
      next = t + 1.5 + rng() * 2;
      const c = chooseDetail(su.s, sc, crowd, rng, { l: L, last, now: t });
      if (c) m.play(SOUNDS.get(c.name)!, { at: c.at, volume: c.volume, range: c.range, pitch: c.pitch, cutoff: c.cutoff, outside: true, bus: 'ambience' });
    }
  };
  return tick;
}

async function loadClips(c: Clips | null | undefined) {
  if (c) await Promise.all(['amb_day', 'amb_night', 'amb_street', 'amb_traffic', 'amb_wind', 'amb_stadium', 'amb_classroom', 'cheer'].filter((n) => c.has(n)).map((n) => c.load(n)));
}

export async function district(name: string, sec = 8, clips?: Clips | null, details = true) {
  await loadClips(clips);
  return film(sec, (m) => stage(m, SETUPS[name](), { details }), { clips });
}

export async function measureAll(quick = false, only?: string) {
  const res: Record<string, Record<string, number | string | number[]>> = {};
  const want = (k: string) => !only || k === only;
  const sec = quick ? 4 : 8;

  if (want('districts')) for (const n of Object.keys(SETUPS)) res[`district.${n}`] = { ...(await district(n, sec, null, false)).stats };
  if (want('before')) for (const n of ['quad', 'street', 'downtown', 'dorm']) {
    const su = SETUPS[n]();
    res[`plain.${n}`] = { ...(await film(sec, (m) => new Ambience(m, mulberry(1)).update(1, { ...su.s, crowd: su.sc.crowd!.level }, true))).stats };
  }
  if (want('crowd')) {
    for (const n of [0, 6, 20, 60]) {
      const su = setup({ quad: 1 }, n);
      const f = await film(4, (m) => { const e = new Emitters(m); e.set(crowdPlaced(readCrowd(su.people, L)), true); });
      res[`crowd.${n}`] = { lufs: f.stats.lufs, level: Math.round(su.sc.crowd!.level * 100) / 100 };
    }
    const f = await film(3, (m) => { new Emitters(m).set(crowdPlaced(readCrowd(people(12, mulberry(2), -12, 0, 3), L)), true); });
    res['crowd.side'] = { left: rmsOf(f.pcm.ch[0]), right: rmsOf(f.pcm.ch[1]) };
  }
  if (want('occlusion')) for (const o of [0, 0.5, 1]) {
    const f = await film(2.5, (m) => { m.occluder = { occlude: () => o }; m.loop(SOUNDS.get('horn_hold')!, { at: { x: 15, y: 1, z: -20 }, outside: true, range: 20, volume: 0.5 }); m.loop(SOUNDS.get('road_wet')!, { at: { x: 15, y: 1, z: -20 }, outside: true, range: 20 }); });
    res[`occlusion.${o}`] = { lufs: f.stats.lufs, centroid: f.stats.centroid };
  }
  if (want('reverb')) {
    const burst = (m: Mixer) => { const def = SOUNDS.get('clap')!; m.load(def, (v) => { const b = m.ac.createBuffer(1, 960, 32000), d = b.getChannelData(0), r = mulberry(3); for (let i = 0; i < 960; i++) d[i] = (r() * 2 - 1) * 0.5; m.start(def, { ...v, buffer: b, gain: 1 }, { delay: 0.2 }); }); };
    const cases: [string, Surroundings, Partial<Scene>][] = [
      ['open', DAY, {}], ['canyon', DAY, { room: walls(12, 20) }],
      ['underpass', DAY, { room: { ...walls(6, 4), cover: 1, clearance: 4.5 } }],
      ['room', { ...DAY, indoor: { bed: 'amb_room', crowd: 0, reverb: 0.3, muffle: 0.9 } }, {}],
      ['hall', { ...DAY, indoor: { bed: 'amb_gym', crowd: 0, reverb: 0.8, muffle: 0.9 } }, {}],
    ];
    for (const [n, s, sc] of cases) {
      const f = await film(3, (m) => { m.reflect(reverbOf(s, blankScene(sc)), 0); burst(m); });
      res[`reverb.${n}`] = { early: energyDb(f.pcm, 0.25, 0.5), late: energyDb(f.pcm, 0.6, 1.6), dry: energyDb(f.pcm, 0.2, 0.24) };
    }
  }
  if (want('cabin')) for (const [n, c] of [['open', null], ['car', { kind: 'sedan', speed: 10, inside: false, doors: false }], ['cockpit', { kind: 'sedan', speed: 10, inside: true, doors: false }]] as const) {
    const su = SETUPS.creek(); su.sc = { ...su.sc, cabin: c, since: 5 };
    res[`cabin.${n}`] = { ...(await film(3, (m) => { stage(m, su, { details: false }); })).stats };
  }
  if (want('transition')) {
    const f = await transition(6, false);
    const steps: number[] = [];
    for (let t = 0; t < 6; t += 0.25) steps.push(Math.round(lufs(slice(f.pcm, t + 0.01, t + 0.25)) * 10) / 10);
    res.transition = { steps };
  }
  if (want('duck')) {
    const f = await film(6, (m) => {
      m.loop(SOUNDS.get('amb_rain')!, { outside: true });
      m.setBus('stinger', 0);
      m.play(SOUNDS.get('activity_success')!, { delay: 1.5 });
    });
    const at = (a: number) => Math.round(lufs(slice(f.pcm, a, a + 0.5)) * 10) / 10;
    res.duck = { before: at(1), during: at(1.9), after: at(5.5) };
  }
  if (want('balance')) {
    const b: Record<string, number> = {
      'beds.quad': (await district('quad', 4, null, false)).stats.lufs,
      'beds.street': (await district('street', 4, null, false)).stats.lufs,
      engine: (await film(3, (m) => { m.loop(SOUNDS.get('engine_sedan')!, { volume: 0.65 * 0.6, cutoff: 2500, pitch: 1.1 }); })).stats.lufs,
      radio: (await film(6, (m) => { const r = new Radio(m, null, 3); r.tune('synth', false); r.update(6); })).stats.lufs,
      siren: (await film(3, (m) => { m.loop(SOUNDS.get('siren')!, { at: { x: 40, y: 1, z: 0 }, outside: true }); })).stats.lufs,
      footsteps: (await film(4, (m) => { for (let i = 0; i < 8; i++) m.play(SOUNDS.get('step_concrete')!, { delay: i * 0.5, volume: 0.8 }); })).stats.lufs,
    };
    res.balance = b;
  }
  if (want('cost')) {
    const cases: [string, boolean, (m: Mixer) => void][] = [
      ['plain', true, (m) => { new Ambience(m, mulberry(1)).update(1, SETUPS.street().s, true); }],
      ['street', true, (m) => { stage(m, SETUPS.street(), { details: false }); }],
      ['street_low', false, (m) => { stage(m, SETUPS.street(), { details: false }); }],
    ];
    for (const [n, reverb, f] of cases) {
      let best = Infinity;
      for (let i = 0; i < 3; i++) best = Math.min(best, (await film(5, f, { reverb, rate: 48000 })).ms);
      res[`cost.${n}`] = { msPerSecond: Math.round(best / 5) };
    }
  }
  return res;
}

function energyDb(p: Pcm, a: number, b: number) { const s = slice(p, a, b); return Math.round(20 * Math.log10(Math.max(1e-7, rmsOf(s.ch[0]), rmsOf(s.ch[1]))) * 10) / 10; }

export function transition(sec = 9, doors = true) {
  return film(sec, (m) => {
    const su = SETUPS.street();
    stage(m, su, { details: false });
    const inside: Surroundings = { ...su.s, indoor: { bed: 'amb_hallway', crowd: 0, reverb: 0.5, muffle: 0.9 } };
    const room = m.loop(SOUNDS.get(inside.indoor!.bed)!, { volume: 0, bus: 'ambience' });
    const a = sec / 3, b = (sec * 2) / 3;
    let was = false, lvl = 0;
    return (t, dt) => {
      const now = t >= a && t < b, s = now ? inside : su.s, sc = { ...su.sc, since: t - (t >= b ? b : a), doorway: 0 };
      if (now !== was) { was = now; if (doors) m.play(SOUNDS.get('door_heavy')!, { volume: 0.8 }); m.reflect(reverbOf(s, sc), 0.3); }
      if (t >= a) { const k = sealOf(s, sc); m.seal(k.amb, k.sfx, k.tau); }
      lvl += ((now ? 1 : 0) - lvl) * (1 - Math.exp(-dt * 1.8)); room.setVolume(lvl);
    };
  }, { every: 0.1 });
}

export function encodeWav(p: Pcm) {
  const n = p.ch[0].length, v = new DataView(new ArrayBuffer(44 + n * 4));
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, p.rate, true); v.setUint32(28, p.rate * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) v.setInt16(44 + i * 4 + c * 2, Math.max(-1, Math.min(1, p.ch[c][i])) * 32767, true);
  const u = new Uint8Array(v.buffer), parts: string[] = [];
  for (let i = 0; i < u.length; i += 8192) parts.push(String.fromCharCode(...u.subarray(i, i + 8192)));
  return btoa(parts.join(''));
}
