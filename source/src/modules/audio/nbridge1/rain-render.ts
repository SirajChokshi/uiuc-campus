import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { loadClips } from '../action/offline.ts';
import { Ambience } from '../ambience.ts';
import { CarBank } from '../carfx/bank.ts';
import { attachCarFx, type On } from '../carfx/index.ts';
import { mulberry, type Pcm } from '../dsp.ts';
import { attachEngines } from '../engineaudio/bank.ts';
import { tuneOf } from '../engineaudio/classes.ts';
import { reporter } from '../engineaudio/offline.ts';
import { Engines } from '../engines.ts';
import { Mixer, type ClipSource } from '../mixer.ts';
import type { Surroundings } from '../model.ts';
import { Director } from '../space/director.ts';
import { blankScene, sealOf } from '../space/scene.ts';
import { CarRain } from './carrain.ts';

const RATE = 32000, DT = 1 / 30, TOP = 48;

export interface Kit { assets: Assets; clips: ClipSource | null; cars: CarBank | null }
export async function kit(assets: Assets): Promise<Kit> {
  const clips = await loadClips(assets, ['amb_rain', 'amb_rain_heavy', 'amb_wind', 'engine_sedan', 'road_noise', 'road_wet', 'speed_wind']);
  const entries = [...(assets?.entries?.values() ?? [])] as AssetEntry[];
  return { assets, clips, cars: entries.length ? await new CarBank(null, assets, clips, entries).all() : null };
}

export interface Moment { rain: number; speed: number; gas?: number; shelter?: number }
export interface Scene { seconds: number; at: (t: number) => Moment; inside?: boolean; kind?: VehicleKind; car?: boolean }

export async function renderRain(k: Kit, s: Scene) {
  const ac = new OfflineAudioContext(6, Math.ceil(s.seconds * RATE), RATE);
  ac.destination.channelInterpretation = 'discrete';
  const merge = ac.createChannelMerger(6); merge.connect(ac.destination);
  const tap = (i: number) => {
    const g = ac.createGain(), sp = ac.createChannelSplitter(2);
    g.channelCount = 2; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers';
    g.connect(sp); sp.connect(merge, 0, i * 2); sp.connect(merge, 1, i * 2 + 1);
    return g;
  };
  const m = new Mixer(ac, { reverb: false });
  m.analyser.disconnect(); m.analyser.connect(tap(0));
  m.input.sfx.connect(tap(1)); m.ducking.out.ambience.connect(tap(2));
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  m.clips = k.clips;

  const kind = s.kind ?? 'sedan', inside = !!s.inside;
  const car = { id: 1, kind, object: { userData: { electric: false } }, position: { x: 0, y: 0, z: 0 }, size: { x: 1.8, y: 1.5, z: 4.6 }, yaw: 0, speed: 0, topSpeed: TOP, throttle: 0, rpm: 0.15, gear: 0, body: null, health: 100, driver: 'player', siren: false, slip: 0, braking: false, handling: { wheelspin: 0, handbrake: false } };
  const v = car as unknown as Vehicle;
  const e = new Engines(m, () => {});
  e.ear.far = inside ? 0 : 0.2; e.ear.cabin = inside ? 1 : 0; if (inside) e.ear.behind = 0;
  if (s.car !== false) {
    const bank = attachEngines(m, k.assets), t = tuneOf(kind), tune = bank && t ? bank.settle(t) : null;
    if (bank && tune) await bank.load(tune.family);
    const ctx = { time: 10, config: { seed: 3 }, input: { held: () => false }, services: { env: { wetness: 1 }, player: { vehicle: v, mode: 'drive' }, vehicles: {} } } as unknown as Ctx;
    if (k.cars) { k.cars.attach(m); attachCarFx(ctx, m, e, (() => {}) as On); }
  }

  const env: Surroundings = { night: 0, hour: 14, weather: 'rain', crowd: 0, traffic: 0, green: 0, urban: 0.5, water: 0, works: 0, indoor: null, rain: 0, wind: 0 };
  const cabin = { kind, speed: 0, inside, doors: false }, sc = blankScene({ cabin, recorded: (n) => m.hasClip(n) });
  const over = { shelter: 0, leaves: 0, look() {}, reset() {} };
  const rain = new CarRain(m, mulberry(5, 'rain'), over);
  const amb = new Ambience(m, mulberry(2, 'amb'));
  amb.externalThunder = true;
  const space = Object.assign(Object.create(Director.prototype), {
    scene: sc, b: { beds: 0 }, rain,
    update(dt: number, w: Surroundings) { const z = sealOf(w, sc); m.seal(z.amb, z.sfx, 0.12); rain.update(dt, w, v, cabin); },
    mix(w: Surroundings) { const x = Director.prototype.mix.call(this, w) as Record<string, number>; for (const n in x) if (!/rain|wind/.test(n)) x[n] = 0; return x; },
  }) as Director;
  amb.space = space;

  const tell = reporter(TOP), inp = { vehicle: v, driving: true, throttle: 0, handbrake: false, wet: 1, surfaceAt: () => 'asphalt' };
  const step = (t: number, instant = false) => {
    const f = s.at(t), gas = f.gas ?? (f.speed > 0 ? 0.4 : 0), r = tell(f.speed, gas, DT);
    car.speed = cabin.speed = f.speed; car.throttle = gas; inp.throttle = gas > 0.6 ? 1 : 0; car.rpm = r.rpm; car.gear = r.gear;
    env.rain = f.rain; env.wind = f.rain > 0.8 ? 1 : 0.5; env.weather = f.rain > 0.8 ? 'storm' : 'rain';
    over.shelter = f.shelter ?? 0; sc.room.cover = over.shelter;
    amb.update(DT, env, instant); if (s.car !== false) e.update(DT, [v], inp); m.update(DT);
  };
  for (let i = 0; i < 90; i++) step(0, true);
  for (let i = 1; i * DT < s.seconds - DT; i++) void ac.suspend(i * DT).then(() => { step(i * DT); void ac.resume(); });
  const out = await ac.startRendering();
  const pcm = (i: number): Pcm => ({ rate: RATE, ch: [out.getChannelData(i * 2), out.getChannelData(i * 2 + 1)] });
  return { mix: pcm(0), car: pcm(1), weather: pcm(2) };
}
