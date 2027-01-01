import type { Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { crashCues, type Cue, type Stuff } from '../action/model.ts';
import { loadClips } from '../action/offline.ts';
import { reinforce } from '../action/voicing.ts';
import { lerp, mulberry, smoothstep, type Pcm } from '../dsp.ts';
import { Engines } from '../engines.ts';
import { SOUNDS, type Surface } from '../library.ts';
import { Mixer, type PlayOpts } from '../mixer.ts';
import { crashSeverity } from '../model.ts';
import { CarBank } from './bank.ts';
import { attachCarFx, type On } from './index.ts';

const RATE = 44100, DT = 1 / 30;
const LENGTH = 30;
type Key = [t: number, speed: number];
const PATH: Key[] = [[0, 0], [0.6, 0], [6, 30], [8.5, 36], [9.5, 22], [12.5, 19], [14, 20], [16.6, 20], [16.9, 4], [18, 4], [20, 14], [24, 15], [25, 14], [26.6, 21], [26.9, 2], [28, 0]];
const speedAt = (t: number) => { for (let i = 1; i < PATH.length; i++) if (t <= PATH[i][0]) return lerp(PATH[i - 1][1], PATH[i][1], (t - PATH[i - 1][0]) / (PATH[i][0] - PATH[i - 1][0])); return 0; };
const groundAt = (t: number): Surface => (t < 19.5 ? 'asphalt' : t < 21.3 ? 'brick' : t < 23 ? 'gravel' : t < 25.2 ? 'grass' : 'concrete');

export async function renderDrive(assets: Assets, recorded: boolean, seconds = LENGTH) {
  const names = [...SOUNDS.keys()].filter((n) => /^(engine_|road_|skid|crash|glass|tire|backfire|gear|car_door$|impact_|screech|handbrake)/.test(n));
  const old = await loadClips(assets, names);
  const ac = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), m = new Mixer(ac, { maxVoices: 40 });
  if (recorded) (await new CarBank(m, assets, old, assets?.entries?.values() ?? []).all()).attach(m); else m.clips = old;
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  const heard: string[] = [];
  m.onPlay = (n, a) => heard.push(a ? n : `~${n}`);

  const H = { drift: 0, driftAngle: 0.5, airborne: false, airTime: 0, load: 0, wheelspin: 0 };
  const at = { x: 0, y: 0, z: 0 };
  const car = { id: 1, kind: 'sports', object: { userData: {} }, position: at, size: { x: 1.8, y: 1.4, z: 4.6 }, yaw: 0, speed: 0, body: null, health: 100, driver: 'player', siren: false, slip: 0, braking: false, handling: H } as unknown as Vehicle & { speed: number; slip: number; braking: boolean };
  const ctx = { time: 10, config: { seed: 3 }, input: { held: () => false }, services: { env: { wetness: 0 }, player: { vehicle: car, mode: 'drive' }, vehicles: {} } };
  let t = 0;
  const inp = { vehicle: car, driving: true, throttle: 0, handbrake: false, wet: 0, surfaceAt: () => groundAt(t) };
  const e = new Engines(m, (n, o) => { m.play(SOUNDS.get(n)!, o); });
  const box = new Map<string, ((p: object) => void)[]>();
  const send = (n: string, p: object) => { for (const f of box.get(n) ?? []) f({ vehicle: car, ...p }); };
  const lay = (list: Cue[]) => {
    for (const c of list) { const p = { volume: c.volume, pitch: c.pitch, delay: c.delay || undefined, force: c.force }; m.play(SOUNDS.get(c.name)!, p); reinforce(m, c.name, p); }
  };
  const fx = attachCarFx(ctx as unknown as Ctx, m, e, ((n: string, f: (p: object) => void) => box.set(n, [...(box.get(n) ?? []), f])) as unknown as On);
  const rng = mulberry(5, 'render');
  const crash = (force: number, stuff: Stuff) => {
    const k = crashSeverity(force);
    lay([{ name: k > 0.7 ? 'crash_heavy' : k > 0.25 ? 'crash' : 'crash_light', volume: 0.6 + k * 0.5 }, ...crashCues({ k, stuff, glance: false, heavy: false, mine: true, cabin: 0, small: false }, true, rng)]);
    fx?.crash(car, k, stuff, false);
  };
  const one = (name: string, volume: number, o: PlayOpts = {}) => { m.play(SOUNDS.get(name)!, { volume, ...o }); };
  const pass = (name: string, x: number, volume = 1) => one(name, volume, { at: { x, y: 1.6, z: 0 }, range: 10 });
  const land = () => { const k = smoothstep(1.5, 8, 7); send('vehicle:land', { force: 7, airTime: 1 }); lay([{ name: 'bump_suspension', volume: 0.7 + k * 0.9, pitch: 0.95 - k * 0.15 }, { name: 'hit_mass', volume: k * 0.6 }, { name: 'tire_chirp', volume: 0.4, delay: 0.02 }]); };
  const script: [number, () => void][] = [
    [0.7, () => one('tire_chirp', 0.6)], [4.6, () => pass('whoosh_car', -3)], [5.4, () => pass('whoosh_post', 2.5)], [6.6, () => pass('whoosh_heavy', -3.4)],
    [7.4, () => one('bump_suspension', 0.5)], [8.6, () => one('bump_suspension', 1)], [9.2, () => one('handbrake', 1)],
    [15, land], [16.6, () => crash(9, 'car')],
    [26.6, () => crash(17, 'wall')],
  ];
  const tick = (now: number) => {
    t = now; ctx.time = 10 + t;
    const sp = speedAt(t), gain = speedAt(t + 0.1) - sp, drift = t > 9.2 && t < 12.3;
    car.speed = sp; car.braking = gain < -0.3 && !drift; at.z -= sp * DT;
    inp.throttle = gain > 0.02 || drift ? 1 : Math.abs(gain) < 0.02 && sp > 1 ? 0.4 : 0;
    H.drift = drift ? 1 : 0; H.load = t > 3 && t < 3.8 ? 1 : 0.3;
    car.slip = drift ? 0.85 : t > 22.2 && t < 22.9 ? 0.7 : t > 24.3 && t < 25 ? 0.7 : 0;
    H.airTime = t > 14 && t < 15 ? t - 14 : 0; H.airborne = e.sense.air = t > 14 && t < 15;
    e.sense.boost = t > 2.2 && t < 3.6; e.sense.scrape = t > 15.6 && t < 16.4 ? 0.8 : 0; e.sense.scrapeName = 'grind_wall';
    while (script.length && script[0][0] <= t) script.shift()![1]();
    fx?.tick(DT);
    e.update(DT, [car], inp);
    m.update(DT);
  };
  for (let i = 1; i * DT < seconds - DT; i++) void ac.suspend(i * DT).then(() => { tick(i * DT); void ac.resume(); });
  tick(0);
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard, fx: !!fx };
}
