import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Ear } from '../action/model.ts';
import { Clips, indexClips } from '../clips.ts';
import { clamp, type Pcm } from '../dsp.ts';
import { Engines, isHeavy } from '../engines.ts';
import { SOUNDS } from '../library.ts';
import { Mixer, type ClipSource, type PlayOpts } from '../mixer.ts';
import { bankOf, EngineBank } from './bank.ts';
import { tuneOf } from './classes.ts';
import { spread } from './drivetrain.ts';

export const RATE = 32000, DT = 1 / 30;

export interface Frame { speed: number; gas: number; spin?: number; boost?: boolean; held?: boolean; rev?: number; gear?: number }
export interface Run {
  kind: string; seconds: number; at: (t: number) => Frame;
  clips: ClipSource | null; top?: number; ear?: Partial<Ear>; low?: boolean;
    solo?: boolean;
    model?: string;
    ignition?: boolean | 'start';
}

export async function library(assets: Pick<Assets, 'fetch' | 'entries'>, before = false, preload: (b: EngineBank) => Promise<unknown> = (b) => b.all()): Promise<ClipSource | null> {
  const entries = [...assets.entries.values()] as AssetEntry[], { index, extra } = indexClips(entries);
  const ac = new OfflineAudioContext(2, 1, RATE), c = new Clips(ac, assets, index, extra);
  await Promise.all([...SOUNDS.keys()].filter((n) => /^engine_/.test(n) && c.has(n)).map((n) => c.load(n)));
  if (before) return c;
  const b = new EngineBank(new Mixer(ac), assets, entries, c);
  await preload(b);
  return b;
}

export function reporter(top: number) {
  let rpm = 0.15;
  return (speed: number, gas: number, dt: number) => {
    let target = 0.15 + gas * 0.15, gear: number;
    if (speed < -0.2) { gear = -1; target = 0.2 + 0.6 * clamp(-speed / 11); }
    else { const x = spread(speed, top), g = Math.floor(x); gear = Math.abs(speed) < 0.3 && !gas ? 0 : g + 1; if (gear) target = clamp((g ? 0.4 : 0.18) + (x - g) * (g ? 0.45 : 0.65) + gas * 0.12); }
    rpm += (target - rpm) * Math.min(1, dt * 8);
    return { rpm, gear };
  };
}

export function script(top: number) {
  const log: Frame[] = []; let v = 0;
  for (let i = 0; i < 14 / DT; i++) {
    const t = i * DT, gas = (t >= 1.5 && t < 2.6) || (t >= 3.4 && t < 9) || (t >= 10.5 && t < 12) ? 1 : 0, held = t < 3.3;
    v = held && gas ? 0 : clamp(v + DT * (gas ? top * 0.16 * (1 - v / (top * 1.1)) : t > 12 ? -top * 0.25 : -1.5), 0, top);
    log.push({ speed: v, gas, held: held && !!gas, boost: t >= 10.5 && t < 12 });
  }
  return (t: number) => log[Math.min(log.length - 1, Math.round(t / DT))];
}

const OWN = /^(gear_|exhaust_|turbo_|backfire|boost_|engine_)/;

export async function replay(o: Run) {
  const ac = new OfflineAudioContext(2, Math.ceil(o.seconds * RATE), RATE), m = new Mixer(ac, { maxVoices: o.low ? 20 : 40, reverb: !o.low && !o.solo });
  m.clips = o.clips;
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  const heard: { t: number; name: string; recorded: boolean }[] = [];
  m.onPlay = (name, recorded) => heard.push({ t: ac.currentTime, name, recorded });
  const top = o.top ?? 50, tell = reporter(top), handling = { wheelspin: 0, handbrake: false };
  const car = { id: 1, kind: o.kind, modelId: o.model, object: { userData: { electric: false } }, position: { x: 0, y: 0, z: 0 }, size: { x: 1.8, y: 1.5, z: 4.6 }, yaw: 0, speed: 0, topSpeed: top, throttle: 0, rpm: 0.15, gear: 0, body: null, health: 100, driver: 'player', siren: false, slip: 0, handling };
  const v = car as unknown as Vehicle;
  const inp = { vehicle: v as Vehicle | null, driving: true, throttle: 0, handbrake: false, wet: 0, surfaceAt: () => 'asphalt' };
  const queue: [string, PlayOpts][] = [];
  const e = new Engines(m, (n, p) => { if (!o.solo || OWN.test(n)) queue.push([n, p]); });
  Object.assign(e.ear, o.ear);
  const heavy = isHeavy(o.kind as Vehicle['kind']), revs: number[] = [], rpms: number[] = [];
  const flush = () => { for (const [n, p] of queue.splice(0)) m.play(SOUNDS.get(n)!, p); };
  const apply = (t: number) => {
    const f = o.at(t), r = tell(f.speed, f.gas, DT);
    car.speed = f.speed; car.throttle = inp.throttle = f.gas; car.rpm = f.rev ?? r.rpm; car.gear = f.gear ?? r.gear;
    handling.wheelspin = f.spin ?? 0; handling.handbrake = inp.handbrake = !!f.held; e.sense.boost = !!f.boost;
    e.update(DT, [v], inp); flush();
    if (o.solo) for (const l of m.loops) l.setVolume(0);
    const heardBox = e.tracks.get(v)?.engine;
    revs.push(heardBox?.box?.rev ?? 0); rpms.push(heardBox?.rig?.drive?.rpm ?? 0);
  };
  if (o.ignition) {
    const bank = bankOf(m), t = tuneOf(o.kind);
    bank?.expect(bank && t ? bank.settle(t) : null);
    queue.push([heavy ? 'engine_start_heavy' : o.kind === 'sports' ? 'engine_start_sport' : 'engine_start', { delay: 0.75 }]); e.delayStart(1.4);
  } else { for (let i = 0; i < 60; i++) apply(0); revs.length = rpms.length = 0; }
  const left = o.seconds - 2;
  for (let i = 1; i * DT < o.seconds - DT; i++) void ac.suspend(i * DT).then(() => {
    const t = i * DT;
    if (o.ignition === true && inp.vehicle && t >= left) {
      queue.push([o.kind === 'sports' ? 'engine_stop_sport' : 'engine_stop', { volume: 0.8 }]);
      inp.vehicle = null; Object.assign(car, { driver: 'none' });
    }
    apply(t); void ac.resume();
  });
  apply(0);
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard, revs, rpms };
}
