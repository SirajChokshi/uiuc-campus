import type { Animator, Layer } from '../motion.ts';
import { layerUpper } from '../motionfx/additive.ts';
import { NB, type Rig } from '../rig.ts';
import { mixGreets } from './greetrows.ts';
import { greetLayer } from './greets.ts';
import { sampledLayer } from './mask.ts';

const OVER = 0.45;

interface Held { layer: Layer | null; w: number; row: number; t: number; from: number; fromRow: number }
const held = new WeakMap<object, Held>(), was = new Float32Array(NB * 8);

export function gestureOver(who: object, a: Animator, R: Rig, N: Rig, data: Float32Array, dt: number, jump: boolean, by?: { layered(a: Animator, L: Layer, N: Rig): boolean } | null) {
  const L = a.layer;
  let h = held.get(who);
  if (!h) { if (!L) return; held.set(who, (h = { layer: null, w: 0, row: 0, t: 1, from: 0, fromRow: 0 })); }
  if (jump) h.t = 1;
  else if (L !== h.layer && h.w > 0.05) { h.t = 0; h.from = h.w; h.fromRow = h.row; }
  let w = L ? L.w : 0;
  if (h.t < 1) {
    h.t = Math.min(1, h.t + dt / OVER);
    const k = h.t * h.t * (3 - 2 * h.t);
    const under = L ? h.from * (1 - k * k) : h.from * (1 - k);
    if (under > 0) layerUpper(R, mixGreets(data, h.fromRow, h.fromRow, 0, was, 0) ? N.read(was, 0) : N.read(data, h.fromRow), under);
    w = Math.min(w, k);
  }
  if (L && by?.layered(a, L, N)) layerUpper(R, N, w);
  else if (L && greetLayer(L, N)) { sampledLayer(N); layerUpper(R, N, w); sampledLayer(null); }
  else if (L) layerUpper(R, N.read(data, L.row), w);
  h.layer = L; h.w = w; h.row = L ? L.row : 0;
}
