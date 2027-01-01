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
import { Mixer, Voice, type ClipSource } from '../mixer.ts';

const RATE = 32000, DT = 1 / 30, TOP = 48;
export interface Kit { assets: Assets; clips: ClipSource | null; cars: CarBank | null }
export async function kit(assets: Assets): Promise<Kit> {
  const clips = await loadClips(assets, ['engine_sedan', 'road_noise', 'road_wet', 'speed_wind', 'puddle_splash']);
  const entries = [...(assets?.entries?.values() ?? [])] as AssetEntry[];
  return { assets, clips, cars: entries.length ? await new CarBank(null, assets, clips, entries).all() : null };
}

export interface Run { seconds: number; speed: (t: number) => number; wet?: number;   solo?: boolean; from?: number }

export async function renderWet(k: Kit, o: Run) {
  const ac = new OfflineAudioContext(2, Math.ceil(o.seconds * RATE), RATE), m = new Mixer(ac, { reverb: false });
  m.clips = k.clips;
  const heard: string[] = [];
  m.onPlay = (n) => heard.push(n);
  const wet = o.wet ?? 1;
  const car = { id: 1, kind: 'sedan', object: { userData: { electric: false } }, position: { x: o.from ?? 3, y: 0, z: 0 }, size: { x: 1.8, y: 1.5, z: 4.6 }, yaw: 0, speed: 0, topSpeed: TOP, throttle: 0, rpm: 0.15, gear: 0, body: null, health: 100, driver: 'player', siren: false, slip: 0, braking: false, handling: { wheelspin: 0, handbrake: false } };
  const v = car as unknown as Vehicle, e = new Engines(m, () => {});
  e.ear.far = 0.2;
  const bank = attachEngines(m, k.assets), t = tuneOf('sedan'), tune = bank && t ? bank.settle(t) : null;
  if (bank && tune) await bank.load(tune.family);
  if (o.solo) {
    const start = m.start.bind(m), only = ac.createGain();
    m.input.sfx.disconnect(); only.connect(m.analyser);
    m.start = (def, x, p, loop) => {
      if (!/road_wet|puddle/.test(def.name)) return start(def, x, p, loop);
      const voice = new Voice(m, def.name, x, p, !!loop, only);
      m.voices.add(voice); heard.push(def.name);
      return voice;
    };
  }
  const ctx = { time: 10, config: { seed: 3 }, input: { held: () => false }, services: { env: { wetness: wet }, player: { vehicle: v, mode: 'drive' }, vehicles: {} } } as unknown as Ctx;
  if (k.cars) { k.cars.attach(m); attachCarFx(ctx, m, e, (() => {}) as On); }
  const tell = reporter(TOP), inp = { vehicle: v, driving: true, throttle: 0, handbrake: false, wet, surfaceAt: () => 'asphalt' };
  const step = (time: number, move: boolean) => {
    const sp = o.speed(time), gas = o.speed(time + 0.2) > sp + 0.1 ? 0.7 : sp > 0.5 ? 0.35 : 0, r = tell(sp, gas, DT);
    car.speed = sp; car.throttle = gas; car.rpm = r.rpm; car.gear = r.gear; inp.throttle = gas > 0.6 ? 1 : 0;
    if (move) car.position.z -= sp * DT;
    m.setListener({ x: car.position.x, y: 1.6, z: car.position.z }, { x: 0, y: 0, z: -1 });
    e.update(DT, [v], inp); m.update(DT);
  };
  for (let i = 0; i < 60; i++) step(0, false);
  for (let i = 1; i * DT < o.seconds - DT; i++) void ac.suspend(i * DT).then(() => { step(i * DT, true); void ac.resume(); });
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard };
}
