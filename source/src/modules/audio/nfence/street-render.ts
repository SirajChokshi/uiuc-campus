import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { Action } from '../action/index.ts';
import { loadClips } from '../action/offline.ts';
import { CarBank } from '../carfx/bank.ts';
import type { Pcm } from '../dsp.ts';
import { attachEngines } from '../engineaudio/bank.ts';
import { tuneOf } from '../engineaudio/classes.ts';
import { reporter } from '../engineaudio/offline.ts';
import { Engines, isHeavy } from '../engines.ts';
import { SOUNDS } from '../library.ts';
import { Mixer, type ClipSource, type PlayOpts } from '../mixer.ts';

const RATE = 32000, DT = 1 / 30, TOP = 48;

export interface Kit { assets: Assets; clips: ClipSource | null; cars: CarBank | null }

export async function kit(assets: Assets): Promise<Kit> {
  const clips = await loadClips(assets, [...SOUNDS.keys()].filter((n) => /^(engine_|road_|speed_wind|whoosh_|pass_by)/.test(n)));
  const entries = [...(assets?.entries?.values() ?? [])] as AssetEntry[];
  return { assets, clips, cars: entries.length ? await new CarBank(null, assets, clips, entries).all() : null };
}

export interface Other { kind: VehicleKind; t: number; side: number; speed: number; electric?: boolean }
export interface Street {
  seconds: number;
  own?: number;
  others: Other[];
  wet?: number;
  solo?: boolean;
}

export const STREETS: Record<string, Street> = {
  town: { seconds: 4, own: 12, others: [{ kind: 'sedan', t: 2, side: -3.6, speed: -12 }] },
  fast: { seconds: 4, own: 24, others: [{ kind: 'suv', t: 2, side: -3.6, speed: -18 }] },
  bus: { seconds: 5, own: 13, others: [{ kind: 'bus', t: 2.5, side: -3.8, speed: -11 }] },
  overtake: { seconds: 5, own: 26, others: [{ kind: 'pickup', t: 2.5, side: 3.4, speed: 12 }] },
  curb: { seconds: 6, others: [{ kind: 'sedan', t: 3, side: 4, speed: 14 }] },
  drive: {
    seconds: 12, own: 16,
    others: [
      { kind: 'sedan', t: 2, side: -3.6, speed: -13 }, { kind: 'hatchback', t: 3.4, side: -3.6, speed: -13 },
      { kind: 'bus', t: 6, side: -3.8, speed: -11 }, { kind: 'pickup', t: 8.6, side: 3.5, speed: 4 }, { kind: 'suv', t: 10.2, side: -3.6, speed: -15 },
    ],
  },
};

const make = (id: number, kind: VehicleKind, driver: string, electric = false) => ({
  id, kind, object: { userData: { electric } }, position: { x: 0, y: 0, z: 0 }, size: isHeavy(kind) ? { x: 2.5, y: 3.2, z: kind === 'bus' ? 12 : 8 } : { x: 1.8, y: 1.5, z: 4.6 },
  yaw: 0, speed: 0, topSpeed: TOP, throttle: 0, rpm: 0.15, gear: 0, body: null, health: 100, driver, siren: false, slip: 0, braking: false, kinematic: driver !== 'player',
});

export async function renderStreet(k: Kit, s: Street) {
  const ac = new OfflineAudioContext(2, Math.ceil(s.seconds * RATE), RATE), m = new Mixer(ac, { maxVoices: 40 });
  m.clips = k.clips;
  if (s.solo) {
    const start = m.start.bind(m), dead = ac.createGain();
    dead.gain.value = 0;
    (m.input as Record<string, GainNode>).sfx = dead;
    m.start = (d, v, o, loop) => start(d, v, o.at ? { ...o, outside: true } : o, loop);
  }
  const heard: { t: number; name: string; recorded: boolean }[] = [];
  const queue: [string, PlayOpts][] = [];
  const shot = (n: string, o: PlayOpts) => { if (!s.solo || o.at) queue.push([n, o]); };
  const e = new Engines(m, shot);
  e.max = 7;
  const own = s.own ?? 0, me = make(1, 'sedan', 'player'), mine = s.own === undefined ? null : (me as unknown as Vehicle);
  const others = s.others.map((o, i) => Object.assign(make(10 + i * 3, o.kind, 'ai', o.electric), { speed: Math.abs(o.speed), yaw: o.speed < 0 ? Math.PI : 0 }));
  const all = [...(mine ? [mine] : []), ...(others as unknown as Vehicle[])];
  const ctx = { time: 10, config: { seed: 3, quality: 'high' }, assets: k.assets, input: { held: () => false }, events: { on() {} }, services: { env: { wetness: s.wet ?? 0 }, player: { position: me.position, velocity: { x: 0, y: 0, z: 0 }, vehicle: mine, mode: mine ? 'drive' : 'foot' }, vehicles: { all } } };
  if (mine) m.seal(0.62, 0.4, 0);
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  const bank = attachEngines(m, k.assets);
  if (mine && k.cars) k.cars.attach(m);
  const act = new Action(ctx as unknown as Ctx, m, e, shot, () => 'asphalt', (f) => f());
  for (const v of all) {
    const t = tuneOf(v.kind), tune = bank && t ? bank.settle(t) : null;
    if (bank && tune) await bank.load(tune.family);
  }
  m.onPlay = (name, recorded) => heard.push({ t: ac.currentTime, name, recorded });

  const tell = reporter(TOP), gas = own > 1 ? 0.4 : 0;
  const inp = { vehicle: mine, driving: !!mine, throttle: 0, handbrake: false, wet: s.wet ?? 0, surfaceAt: () => 'asphalt' };
  const step = (time: number) => {
    ctx.time = 10 + time;
    const r = tell(own, gas, DT);
    me.speed = own; me.throttle = gas; me.rpm = r.rpm; me.gear = r.gear; me.position.z = -own * time;
    others.forEach((o, i) => { const q = s.others[i]; o.position.x = q.side; o.position.z = -own * q.t - q.speed * (time - q.t); });
    m.setListener({ x: 0, y: 1.6, z: me.position.z }, { x: 0, y: 0, z: -1 });
    act.update(DT);
    e.update(DT, all, inp);
    for (const [n, o] of queue.splice(0)) m.play(SOUNDS.get(n)!, o);
    m.update(DT);
  };
  for (let i = 60; i > 0; i--) step(-i * DT);
  heard.length = 0;
  for (let i = 1; i * DT < s.seconds - DT; i++) void ac.suspend(i * DT).then(() => { step(i * DT); void ac.resume(); });
  step(0);
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard };
}
