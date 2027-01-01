import type { Vehicle } from '../vehicles/api.ts';
import { Ambience } from './ambience.ts';
import { ringChimes, ringConcert } from './chimes.ts';
import { measure, mulberry, rmsOf, type Pcm } from './dsp.ts';
import { Engines } from './engines.ts';
import { SOUNDS } from './library.ts';
import { Mixer } from './mixer.ts';
import type { Surroundings } from './model.ts';
import { STATIONS } from './music.ts';
import { Radio } from './radio.ts';

export interface Report { name: string; peak: number; rms: number; loudness: number; left: number; right: number; finite: boolean; centroid: number }

function centroid(b: Float32Array) {
  let z = 0;
  for (let i = 1; i < b.length; i++) if ((b[i] >= 0) !== (b[i - 1] >= 0)) z++;
  return z / b.length;
}
function report(name: string, p: Pcm, whole: boolean): Report {
  const m = measure(p, whole);
  return { name, peak: m.peak, rms: m.rms, loudness: m.loudness, finite: m.finite, left: rmsOf(p.ch[0]), right: rmsOf(p.ch[1] ?? p.ch[0]), centroid: centroid(p.ch[0]) * p.rate };
}
const pcmOf = (b: AudioBuffer): Pcm => ({ rate: b.sampleRate, ch: [b.getChannelData(0), b.getChannelData(1)] });

async function render(seconds: number, build: (m: Mixer) => void) {
  const rate = 24000, ac = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  const m = new Mixer(ac, { maxVoices: 64 });
  m.setListener({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -1 });
  build(m);
  const out = await ac.startRendering();
  return { m, pcm: pcmOf(out) };
}

async function catalog(names: string[]) {
  const res: Report[] = [];
  for (let i = 0; i < names.length; i += 30) {
    const slots: { n: string; t: number; d: number; loop: boolean }[] = [];
    let t = 0.05;
    for (const n of names.slice(i, i + 30)) { const s = SOUNDS.get(n)!, d = s.loop ? 1.5 : s.dur; slots.push({ n, t, d, loop: !!s.loop }); t += d + 0.4; }
    const off = new Mixer(new OfflineAudioContext(2, Math.ceil(t * 24000), 24000), { reverb: false, maxVoices: 100 });
    for (const s of slots) {
      const def = SOUNDS.get(s.n)!;
      if (s.loop) off.load(def, (v) => off.start(def, v, { delay: s.t }, true).src.stop(s.t + s.d));
      else off.play(def, { delay: s.t, force: true });
    }
    const p = pcmOf(await (off.ac as OfflineAudioContext).startRendering());
    for (const s of slots) res.push(report(s.n, { rate: p.rate, ch: p.ch.map((c) => c.subarray(Math.floor(s.t * p.rate), Math.floor((s.t + s.d) * p.rate))) }, s.loop));
  }
  return res;
}

const day: Surroundings = { night: 0, hour: 13, weather: 'clear', crowd: 0.3, traffic: 0.5, green: 0.5, urban: 0.4, water: 0, works: 0, indoor: null };

function fakeCar(kind: Vehicle['kind'], speed: number, electric?: boolean, name?: string) { return { id: 1, name, object: { userData: { electric } }, kind, position: { x: 0, y: 0, z: 0 }, yaw: 0, speed, body: null, health: 100, driver: 'player', siren: false } as unknown as Vehicle; }

async function engine(kind: Vehicle['kind'], speed: number, throttle: number, electric?: boolean, name?: string) {
  const v = fakeCar(kind, speed, electric, name);
  return render(1.2, (m) => {
    const e = new Engines(m, () => {});
    for (let i = 0; i < 150; i++) e.update(1 / 30, [v], { vehicle: v, driving: true, throttle, handbrake: false, wet: 0, surfaceAt: () => 'asphalt' });
    for (const x of m.voices) if (x.name.startsWith('road')) x.setVolume(0);
  });
}

export const scenes: Record<string, () => Promise<{ pcm: Pcm }>> = {
  day: () => render(5, (m) => { new Ambience(m, mulberry(1)).update(1, day, true); m.play(SOUNDS.get('bird')!, { at: { x: -12, y: 6, z: -5 }, delay: 1 }); }),
  night: () => render(5, (m) => new Ambience(m, mulberry(1)).update(1, { ...day, night: 1, hour: 23, crowd: 0, traffic: 0.2 }, true)),
  storm: () => render(6, (m) => { const a = new Ambience(m, mulberry(1)); a.update(1, { ...day, weather: 'storm' }, true); a.thunder(300, { x: 300, y: 200, z: 0 }); }),
  indoors: () => render(4, (m) => new Ambience(m, mulberry(1)).update(1, { ...day, weather: 'rain', indoor: { bed: 'amb_room', crowd: 0, reverb: 0.3, muffle: 0.9 } }, true)),
  rain: () => render(4, (m) => new Ambience(m, mulberry(1)).update(1, { ...day, weather: 'rain' }, true)),
  pileup: () => render(3, (m) => { for (const n of ['crash_heavy', 'explosion', 'horn_long', 'activity_success', 'crash']) m.play(SOUNDS.get(n)!, { volume: 2 }); m.loop(SOUNDS.get('siren')!, { volume: 2 }); }),
  left: () => render(0.8, (m) => m.play(SOUNDS.get('horn')!, { at: { x: -8, y: 0, z: 0 } })),
  right: () => render(0.8, (m) => m.play(SOUNDS.get('horn')!, { at: { x: 8, y: 0, z: 0 } })),
  far: () => render(0.8, (m) => m.play(SOUNDS.get('horn')!, { at: { x: 100, y: 0, z: 0 } })),
  helicopter: () => render(4, (m) => m.loop(SOUNDS.get('helicopter')!, { at: { x: 50, y: 40, z: -20 }, volume: 0.9, outside: true })),
  concert: () => render(10, (m) => ringConcert(m, { x: 150, y: 40, z: 0 }, () => {})),
  chimes: () => render(14, (m) => ringChimes(m, 3, { x: 150, y: 40, z: 0 }, 60, () => {})),
};

export async function runOffline(quick = false) {
  const all = [...SOUNDS.keys()];
  const sounds = await catalog(quick ? all.filter((_, i) => i % 6 === 0) : all);
  const radio: Report[] = [];
  for (const s of STATIONS) radio.push(report(s.id, (await render(6, (m) => { const r = new Radio(m, null, 3); r.tune(s.id, false); r.update(6); })).pcm, true));
  const engines: Report[] = [];
  for (const [k, sp, th] of [['sedan', 0, 0], ['sedan', 8, 1], ['sedan', 25, 1], ['bus', 10, 0.6], ['sports', 20, 1], ['scooter', 6, 1], ['bike', 6, 0], ['bike', 7, 1]] as const) engines.push(report(`${k}@${sp}`, (await engine(k, sp, th)).pcm, true));
  for (const [n, k, sp, th, ev, label] of [['ebus@10', 'bus', 10, 0.6, true], ['ecar@15', 'pickup', 15, 0.7, true], ['cart@6', 'hatchback', 6, 0.8, true, 'Utility cart'], ['moped@0', 'scooter', 0, 0, false], ['moped@9', 'scooter', 9, 1, false]] as const)
    engines.push(report(n, (await engine(k, sp, th, ev, label)).pcm, true));
  const sc: Report[] = [];
  for (const [n, f] of Object.entries(scenes)) sc.push(report(n, (await f()).pcm, true));
  return { sounds, radio, engines, scenes: sc };
}

export async function wav(kind: string) {
  let p: Pcm;
  if (scenes[kind]) p = (await scenes[kind]()).pcm;
  else if (kind.startsWith('radio:')) p = (await render(12, (m) => { const r = new Radio(m, null, 3); r.tune(kind.slice(6), false); r.update(12); })).pcm;
  else { const d = SOUNDS.get(kind)!; p = (await render(d.dur + 0.3, (m) => (d.loop ? m.loop(d) : m.play(d)))).pcm; }
  const c = p.ch[0], buf = new DataView(new ArrayBuffer(44 + c.length * 2));
  const str = (o: number, s: string) => [...s].forEach((ch, i) => buf.setUint8(o + i, ch.charCodeAt(0)));
  str(0, 'RIFF'); buf.setUint32(4, 36 + c.length * 2, true); str(8, 'WAVEfmt '); buf.setUint32(16, 16, true); buf.setUint16(20, 1, true); buf.setUint16(22, 1, true);
  buf.setUint32(24, p.rate, true); buf.setUint32(28, p.rate * 2, true); buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); str(36, 'data'); buf.setUint32(40, c.length * 2, true);
  c.forEach((v, i) => buf.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  const u = new Uint8Array(buf.buffer); let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
