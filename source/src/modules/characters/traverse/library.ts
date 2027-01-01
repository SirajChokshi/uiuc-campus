import { Quaternion } from 'three/webgpu';
import { bakeClips, type Baked } from '../anims.ts';
import { clamp } from '../motionfx/pose.ts';
import { NB, type Rig } from '../rig.ts';
import type { Recorded } from './course.ts';

const q = new Quaternion();
const OTHER = Array.from({ length: NB }, (_, i) => (i < 6 ? i : i < 11 ? i + 5 : i < 16 ? i - 5 : i < 20 ? i + 4 : i - 4));

export function flip(r: Rig, data: Float32Array, row: number) {
  r.read(data, row);
  for (let i = 0; i < NB; i++) { const j = OTHER[i]; if (j > i) { q.copy(r.local[i]); r.local[i].copy(r.local[j]); r.local[j].copy(q); } }
  for (let i = 0; i < NB; i++) { const o = r.local[i]; o.y = -o.y; o.z = -o.z; }
  r.root.x = -r.root.x;
  return r.fk();
}

export interface Take { clip: Recorded; pose(r: Rig, u: number, flipped: boolean): Rig }

export class Library {
  static now = new Library();
  private takes = new Map<string, Take>();
  bytes = 0;

  static of(rig: Rig, clips: Recorded[]) {
    const L = new Library();
    if (!clips.length) return L;
    const { table, data } = bakeClips(rig, clips.map(({ name, dur, loop, frames, pose }) => ({ name, dur, loop, frames, pose })));
    L.bytes = data.byteLength;
    table.forEach((b: Baked, i) => {
      const at = (u: number) => b.start + clamp(u) * b.frames;
      const clip: Recorded = { ...clips[i], pose: (r, u) => { r.read(data, at(u)); } };
      L.takes.set(clip.name, { clip, pose: (r, u, flipped) => (flipped ? flip(r, data, at(u)) : r.read(data, at(u))) });
    });
    return L;
  }
  get(name: string) { return this.takes.get(name); }
  get names() { return [...this.takes.keys()]; }
}
