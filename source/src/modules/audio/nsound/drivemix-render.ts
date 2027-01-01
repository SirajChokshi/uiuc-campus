import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { loadClips } from '../action/offline.ts';
import { CarBank } from '../carfx/bank.ts';
import { attachCarFx, type On } from '../carfx/index.ts';
import type { Pcm } from '../dsp.ts';
import { attachEngines } from '../engineaudio/bank.ts';
import { tuneOf } from '../engineaudio/classes.ts';
import { reporter } from '../engineaudio/offline.ts';
import { Engines } from '../engines.ts';
import { SOUNDS } from '../library.ts';
import { Mixer, type Clip, type ClipSource } from '../mixer.ts';
import { Radio } from '../radio.ts';
import { Shelf, type Recording } from '../score/tracks.ts';
import { attachDriveMix } from './drivemix.ts';

const RATE = 32000, DT = 1 / 30, TOP = 48;
export const CUES = ['checkpoint', 'notify', 'countdown', 'collect'];

export interface Kit { assets: Assets; clips: ClipSource | null; song: Clip | null; cars: CarBank | null }

export async function kit(assets: Assets): Promise<Kit> {
  const clips = await loadClips(assets, [...SOUNDS.keys()].filter((n) => /^(engine_sedan|road_noise|speed_wind|skid)/.test(n) || CUES.includes(n)));
  const song = (await new Shelf(assets, RATE).get('synth')[0]?.load()) ?? null;
  const entries = [...(assets?.entries?.values() ?? [])] as AssetEntry[];
  return { assets, clips, song, cars: entries.length ? await new CarBank(null, assets, clips, entries).all() : null };
}

export interface Scene { mixed: boolean; seconds: number; at: (t: number) => { speed: number; gas: number }; cues?: [number, string][]; radio?: boolean }

export async function renderScene(k: Kit, s: Scene) {
  const ac = new OfflineAudioContext(8, Math.ceil(s.seconds * RATE), RATE);
  ac.destination.channelInterpretation = 'discrete';
  const merge = ac.createChannelMerger(8); merge.connect(ac.destination);
  const tap = (i: number) => {
    const g = ac.createGain(), sp = ac.createChannelSplitter(2);
    g.channelCount = 2; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers';
    g.connect(sp); sp.connect(merge, 0, i * 2); sp.connect(merge, 1, i * 2 + 1);
    return g;
  };
  const m = new Mixer(ac, { reverb: false });
  m.analyser.disconnect(); m.analyser.connect(tap(0));
  m.input.ui.connect(tap(3)); m.input.stinger.connect(tap(3));
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });

  const car = { id: 1, kind: 'sedan', object: { userData: { electric: false } }, position: { x: 0, y: 0, z: 0 }, size: { x: 1.8, y: 1.5, z: 4.6 }, yaw: 0, speed: 0, topSpeed: TOP, throttle: 0, rpm: 0.15, gear: 0, body: null, health: 100, driver: 'player', siren: false, slip: 0, braking: false, handling: { wheelspin: 0, handbrake: false } };
  const v = car as unknown as Vehicle, on = s.radio !== false;
  if (s.mixed) attachDriveMix(m, { vehicle: () => v, radio: () => on, scored: () => false });
  (m.drive?.car ?? m.input.sfx).connect(tap(1));
  (m.drive?.music ?? m.ducking.out.music).connect(tap(2));

  m.clips = k.clips;
  const bank = attachEngines(m, k.assets), t = tuneOf('sedan'), tune = bank && t ? bank.settle(t) : null;
  if (bank && tune) await bank.load(tune.family);
  const e = new Engines(m, () => {});
  e.ear.far = 0.2;
  const ctx = { time: 10, config: { seed: 3 }, input: { held: () => false }, services: { env: { wetness: 0 }, player: { vehicle: v, mode: 'drive' }, vehicles: {} } } as unknown as Ctx;
  if (k.cars) { k.cars.attach(m); attachCarFx(ctx, m, e, (() => {}) as On); }

  const radio = new Radio(m, null, 1);
  if (on) {
    if (k.song) { const r: Recording = { id: 'a', title: 'a', duration: k.song.buffer.duration, load: async () => k.song }; radio.setShelf({ get: () => [r, r], bytes: 0, trim() {}, clear() {} } as unknown as Shelf); }
    radio.tune('synth', false);
    await new Promise((ok) => setTimeout(ok, 0));
  }
  const tell = reporter(TOP), inp = { vehicle: v, driving: true, throttle: 0, handbrake: false, wet: 0, surfaceAt: () => 'asphalt' };
  const cues = [...(s.cues ?? [])];
  const step = (time: number, live: boolean) => {
    const f = s.at(time), r = tell(f.speed, f.gas, DT);
    car.speed = f.speed; car.throttle = f.gas; inp.throttle = f.gas > 0.6 ? 1 : 0; car.rpm = r.rpm; car.gear = r.gear;
    while (live && cues.length && cues[0][0] <= time) m.play(SOUNDS.get(cues.shift()![1])!);
    e.update(DT, [v], inp); m.update(DT); radio.update();
  };
  for (let i = 0; i < 90; i++) step(0, false);
  for (let i = 1; i * DT < s.seconds - DT; i++) void ac.suspend(i * DT).then(() => { step(i * DT, true); void ac.resume(); });
  step(0, true);
  const out = await ac.startRendering();
  const pcm = (i: number): Pcm => ({ rate: RATE, ch: [out.getChannelData(i * 2), out.getChannelData(i * 2 + 1)] });
  return { mix: pcm(0), car: pcm(1), music: pcm(2), cues: pcm(3) };
}
