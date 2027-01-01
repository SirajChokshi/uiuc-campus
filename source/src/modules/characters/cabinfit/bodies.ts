import { Vector3 } from 'three/webgpu';
import type { Model, Piece } from '../authored.ts';
import type { Body, BodyMeta } from '../body.ts';
import type { Look } from '../looks.ts';
import type { MeshData } from '../mesh.ts';
import { Fitter, figure, stature, type Figure, type Seated } from './fit.ts';
import { authoredSkin, bound, generatedHull, join, type Skin } from './hull.ts';
import type { CabinSpace } from './types.ts';

export const eyeOf = (m: BodyMeta) => new Vector3(0, m.eyes[1], m.eyes[2]);

export function levelHull(pieces: Piece[]): Skin {
  return hullOf(authoredSkin(pieces));
}

export function hullOf(s: Skin): Skin {
  const most = 12000;
  if (s.n <= most * 1.5) return bound(s);
  let top = 0;
  for (let i = 1; i < s.n; i++) if (s.pos[i * 3 + 1] > s.pos[top * 3 + 1]) top = i;
  const crown = s.pos[top * 3 + 1] - 0.12, ids: number[] = [], every = Math.ceil(s.n / most);
  for (let i = 0; i < s.n; i++) if (i % every === 0 || s.pos[i * 3 + 1] > crown) ids.push(i);
  const q: Skin = { n: ids.length, pos: new Float32Array(ids.length * 3), bone: new Uint8Array(ids.length * 4), w: new Float32Array(ids.length * 4) };
  ids.forEach((i, k) => { q.pos.set(s.pos.subarray(i * 3, i * 3 + 3), k * 3); q.bone.set(s.bone.subarray(i * 4, i * 4 + 4), k * 4); q.w.set(s.w.subarray(i * 4, i * 4 + 4), k * 4); });
  return bound(q);
}

export const shapeKey = (l: Look) => `${l.parts}:${l.fem}:${l.weight}:${l.muscle}:${l.loose}:${l.face}:${l.faceW}`;
const grid = (x: number) => Math.round(x * 50);

interface Worn { levels: Map<number, Skin>; figures: Map<number, Figure> }

export class Seating {
  readonly fitter: Fitter;
  private body: Body; private mesh: () => MeshData; private eye: Vector3;
  private worn = new WeakMap<Model, Worn>();
  private made = new Map<string, Figure>();
  private fits = new WeakMap<CabinSpace, Map<string, Seated>>();
  readonly stats = { fits: 0, ms: 0, worst: 0 };

  constructor(body: Body, mesh: () => MeshData) { this.body = body; this.mesh = mesh; this.eye = eyeOf(body.meta); this.fitter = new Fitter(body.meta.joints); }

  figure(model: Model | null, look: Look): Figure {
    if (!model) {
      const key = shapeKey(look);
      let f = this.made.get(key);
      if (!f) {
        if (this.made.size > 160) this.made.delete(this.made.keys().next().value!);
        this.made.set(key, (f = figure('g' + key, generatedHull(this.mesh(), look, this.body), this.eye)));
      }
      return f;
    }
    let w = this.worn.get(model);
    if (!w) this.worn.set(model, (w = { levels: new Map(), figures: new Map() }));
    for (const [level, pieces] of model.lods) if (!w.levels.has(level)) { w.levels.set(level, levelHull(pieces)); w.figures.clear(); }
    let f = w.figures.get(look.parts);
    if (!f) {
      const all = [...w.levels.values()];
      if (look.parts) all.push(generatedHull(this.mesh(), look, this.body, true));
      w.figures.set(look.parts, (f = figure(`${model.id}:${look.parts}:${[...w.levels.keys()].join()}`, all.length === 1 ? all[0] : join(all), this.eye, !model.kit)));
    }
    return f;
  }

  fit(c: CabinSpace, f: Figure, scale: number, manner: number, skip = false): Seated | null {
    let by = this.fits.get(c);
    if (!by) this.fits.set(c, (by = new Map()));
    const q = grid(stature(scale)), way = c.driver ? 0 : manner, key = `${f.key}|${q}|${way}`;
    let s = by.get(key);
    if (s) return s;
    if (skip) return null;
    const t = performance.now();
    s = this.fitter.fit(c, f, q / 50, way);
    const dt = performance.now() - t;
    this.stats.fits++; this.stats.ms += dt; this.stats.worst = Math.max(this.stats.worst, dt);
    if (by.size > 40) by.clear();
    by.set(key, s);
    return s;
  }
}
