import type { Assets } from '../../../core/assets.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { loadClips } from '../action/offline.ts';
import type { Stage } from '../action/stage.ts';
import type { Pcm } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import { Mixer, type ClipSource } from '../mixer.ts';
import { Horns, type Style } from './horns.ts';

const RATE = 32000, DT = 1 / 30;
export const hornClips = (assets: Assets) => loadClips(assets, ['horn', 'horn_double', 'horn_long', 'horn_hold', 'horn_truck', 'horn_truck_hold', 'train_horn']);

export interface Honk { t: number; id: number; kind: VehicleKind; style: Style; x: number; z: number; yaw?: number; speed?: number }

const ahead = { x: 3, z: -12, yaw: Math.PI };
export const HONKS: Honk[] = [
  { t: 0.2, id: 3, kind: 'sedan', style: 'tap', ...ahead },
  { t: 1.6, id: 8, kind: 'hatchback', style: 'double', ...ahead, x: -6 },
  { t: 3.8, id: 21, kind: 'pickup', style: 'long', x: -4, z: -22, yaw: Math.PI, speed: 20 },
  { t: 6.2, id: 5, kind: 'truck', style: 'tap', ...ahead, x: 8 },
  { t: 7.8, id: 14, kind: 'bus', style: 'long', ...ahead, x: -8 },
  { t: 10.4, id: 30, kind: 'suv', style: 'double', ...ahead },
];

export async function renderHorns(clips: ClipSource | null, list: Honk[] = HONKS, seconds = 12, before = false) {
  const ac = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE), m = new Mixer(ac, { maxVoices: 40 });
  m.clips = clips;
  m.setListener({ x: 0, y: 1.6, z: 0 }, { x: 0, y: 0, z: -1 });
  const cars = list.map((h) => ({ id: h.id, kind: h.kind, position: { x: h.x, y: 0, z: h.z }, yaw: h.yaw ?? 0, speed: h.speed ?? 0, driver: 'ai', object: { userData: {} } }));
  const ctx = { config: { seed: 3 }, services: { player: { vehicle: null }, vehicles: { all: cars } } };
  const horns = before ? null : new Horns({ ctx, m, on() {} } as unknown as Stage);
  horns?.finish();
  const heard: { name: string; recorded: boolean }[] = [];
  m.onPlay = (name, recorded) => heard.push({ name, recorded });
  let next = 0;
  const step = (time: number) => {
    cars.forEach((c, i) => {
      const h = list[i], d = c.speed * (time - h.t);
      c.position.x = h.x - Math.sin(c.yaw) * d; c.position.z = h.z - Math.cos(c.yaw) * d;
    });
    for (; next < list.length && list[next].t <= time; next++) {
      const h = list[next], c = cars[next], at = { x: c.position.x, y: 1, z: c.position.z };
      if (horns) horns.honk(c as unknown as Vehicle, h.style, { at, outside: true });
      else {
        const big = h.kind === 'bus' || h.kind === 'truck' || h.kind === 'firetruck';
        m.play(SOUNDS.get(big ? 'horn_truck' : h.style === 'tap' ? 'horn' : `horn_${h.style}`)!, { at, outside: true });
      }
    }
    horns?.update();
    m.update(DT);
  };
  for (let i = 1; i * DT < seconds - DT; i++) void ac.suspend(i * DT).then(() => { step(i * DT); void ac.resume(); });
  step(0);
  const out = await ac.startRendering();
  return { pcm: { rate: RATE, ch: [out.getChannelData(0), out.getChannelData(1)] } as Pcm, heard };
}
