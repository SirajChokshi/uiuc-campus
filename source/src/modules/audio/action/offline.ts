import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { Clips, indexClips } from '../clips.ts';
import { measure, type Pcm } from '../dsp.ts';
import { Engines } from '../engines.ts';
import { SOUNDS, type Surface } from '../library.ts';
import { Mixer, type ClipSource } from '../mixer.ts';
import { reinforce } from './voicing.ts';
import { crashCues, jumpCues, landCues, stepCues, type Cue } from './model.ts';

const RATE = 32000, DT = 1 / 30;

export interface Moment { speed: number; gas: number; slip?: number; boost?: boolean; scrape?: number }
export interface Drive {
  kind?: VehicleKind; electric?: boolean;
  seconds?: number;
  at?: (t: number) => Moment;
  surface?: (t: number) => Surface;
  wet?: number; cabin?: number; health?: number; low?: boolean;
  clips?: ClipSource | null;
  solo?: boolean;
}

export const run = (top = 42) => (t: number): Moment => {
  const v = (x: number) => top * (1 - Math.exp(-Math.max(0, x - 0.8) / 6));
  return t < 0.8 ? { speed: 0, gas: 0 } : t < 8 ? { speed: v(t), gas: 1 } : t < 10.5 ? { speed: Math.max(0, v(8) - (t - 8) * 5), gas: 0 } : { speed: Math.max(0, v(8) - 12.5 - (t - 10.5) * 9), gas: 0, slip: 0.6 };
};
export const hold = (speed: number, gas: number, slip = 0) => (): Moment => ({ speed, gas, slip });

export async function loadClips(assets: Assets, names: string[]) {
  const { index, extra } = indexClips((assets?.entries?.values() ?? []) as Iterable<AssetEntry>);
  if (!index.size) return null;
  const c = new Clips(new OfflineAudioContext(2, 1, RATE), assets, index, extra);
  await Promise.all(names.filter((n) => c.has(n)).map((n) => c.load(n)));
  return c;
}

async function staged(seconds: number, low: boolean, clips: ClipSource | null | undefined, tick: (m: Mixer, t: number) => void) {
  const ac = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const m = new Mixer(ac, { maxVoices: low ? 20 : 40, reverb: !low });
  m.clips = clips ?? null;
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  const heard: string[] = [];
  m.onPlay = (n) => heard.push(n);
  for (let i = 1; i * DT < seconds - DT; i++) {
    void ac.suspend(i * DT).then(() => { tick(m, i * DT); void ac.resume(); });
  }
  tick(m, 0);
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard };
}

export function drive(o: Drive = {}) {
  const at = o.at ?? run(), kind = o.kind ?? 'sedan';
  const car = { id: 1, kind, object: { userData: { electric: o.electric } }, position: { x: 0, y: 0, z: 0 }, size: { x: 1.8, y: 1.5, z: 4.6 }, yaw: 0, speed: 0, body: null, health: o.health ?? 100, driver: 'player', siren: false, slip: 0 } as unknown as Vehicle & { speed: number; slip: number };
  let e: Engines | null = null, mix: Mixer, t0 = 0;
  const inp = { vehicle: car, driving: true, throttle: 0, handbrake: false, wet: o.wet ?? 0, surfaceAt: () => o.surface?.(t0) ?? 'asphalt' };
  const apply = (t: number) => {
    t0 = t; const s = at(t);
    car.speed = s.speed; car.slip = s.slip ?? 0; inp.throttle = s.gas;
    e!.sense.boost = !!s.boost; e!.sense.scrape = s.scrape ?? 0; e!.sense.scrapeName = 'scrape_loop';
    e!.update(DT, [car], inp);
    if (o.solo) for (const l of mix.loops) l.setVolume(0);
  };
  return staged(o.seconds ?? 12, !!o.low, o.clips, (m, t) => {
    if (!e) { mix = m;
      e = new Engines(m, (n, p) => { if (!o.solo) m.play(SOUNDS.get(n)!, p); });
      e.ear.cabin = o.cabin ?? 0;
      for (let i = 0; i < (o.at ? 90 : 20); i++) apply(0);
    }
    apply(t);
  });
}

export function cues(seconds: number, list: [number, Cue[]][], clips?: ClipSource | null) {
  const todo = [...list].sort((a, b) => a[0] - b[0]);
  return staged(seconds, false, clips, (m, t) => {
    while (todo.length && todo[0][0] < t + DT / 2) for (const c of todo.shift()![1]) { const o = { volume: c.volume, pitch: c.pitch, delay: c.delay, force: true }; m.play(SOUNDS.get(c.name)!, o); reinforce(m, c.name, o); }
  });
}

export function walkScene(surfaces: Surface[] = ['concrete', 'grass', 'gravel']) {
  const list: [number, Cue[]][] = [];
  let t = 0.1, foot = 0;
  surfaces.forEach((surface, k) => {
    for (const [speed, n] of [[1.7, 3], [4.3, 4], [7.2, 6]]) for (let i = 0; i < n; i++) {
      list.push([t, [{ name: `step_${surface}`, volume: 0.55 + Math.min(1, speed / 7) * 0.75 }, ...stepCues({ surface, speed, foot: (foot ^= 1), x: k, z: i, wet: 0, detail: true })]]);
      t += speed < 2 ? 0.46 : speed < 6 ? 0.34 : 0.29;
    }
  });
  list.push([t, [{ name: 'jump', volume: 1 }, ...jumpCues('concrete', 7)]]);
  list.push([t + 0.65, [{ name: 'land', volume: 0.64 }, { name: 'step_concrete', volume: 1.3 }, ...landCues('concrete', 6.4, 7)]]);
  list.push([t + 1.5, [{ name: 'land', volume: 1.3 }, ...landCues('concrete', 13, 0)]]);
  return { list, seconds: t + 2.6 };
}

export function crashScene() {
  const hits: [number, Parameters<typeof crashCues>[0]['stuff'], boolean][] = [[0.15, 'car', false], [0.3, 'car', true], [0.5, 'pole', false], [0.6, 'tree', false], [0.95, 'wall', false]];
  return { seconds: hits.length * 2.4 + 1, list: hits.map(([k, stuff, glance], i): [number, Cue[]] => [0.2 + i * 2.4, [{ name: k > 0.7 ? 'crash_heavy' : k > 0.25 ? 'crash' : 'crash_light', volume: 0.6 + k * 0.5 }, ...crashCues({ k, stuff, glance, heavy: false, mine: true, cabin: 0, small: false }, true, () => 0.5)]]) };
}

export function gauge(p: Pcm, from = 0.3, to = Infinity) {
  const a = Math.floor(from * p.rate), b = Math.min(p.ch[0].length, Math.floor(to * p.rate));
  const c = p.ch[0].slice(a, b), m = measure({ rate: p.rate, ch: [c] }, true);
  let z = 0, hi = 0, all = 1e-12;
  const k = 1 - Math.exp((-2 * Math.PI * 1500) / p.rate);
  for (const x of c) { z += (x - z) * k; hi += (x - z) ** 2; all += x * x; }
  return { loud: m.loudness, peak: m.peak, bright: hi / all, finite: m.finite };
}

export function wav(p: Pcm) {
  const n = p.ch[0].length, chs = p.ch.length, buf = new DataView(new ArrayBuffer(44 + n * chs * 2));
  const str = (o: number, s: string) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); buf.setUint32(4, 36 + n * chs * 2, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, chs, true);
  buf.setUint32(24, p.rate, true); buf.setUint32(28, p.rate * 2 * chs, true); buf.setUint16(32, 2 * chs, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, n * chs * 2, true);
  for (let i = 0; i < n; i++) for (let c = 0; c < chs; c++) buf.setInt16(44 + (i * chs + c) * 2, Math.max(-1, Math.min(1, p.ch[c][i])) * 32767, true);
  const u = new Uint8Array(buf.buffer); let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
