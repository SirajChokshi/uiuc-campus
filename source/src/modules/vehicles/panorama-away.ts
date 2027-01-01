import type { Building } from '../../core/data.ts';
import { PANO_H, PANO_W, Panorama, type Crown, type Light } from './panorama.ts';

export const trim = ({ id, kind, polygon, baseY, height, levels, floorHeight, roof, facade, parts }: Building) => ({
  id, kind, polygon, baseY, height, levels, floorHeight,
  roof: roof && { shape: roof.shape, height: roof.height },
  facade: facade && { material: facade.material, color: facade.color, windowStyle: facade.windowStyle, glazing: facade.glazing, bayWidth: facade.bayWidth },
  parts: parts?.map((q) => ({ polygon: q.polygon, height: q.height, minHeight: q.minHeight })),
}) as Building;

export interface View {
  at: [number, number, number];
  light: Light;
  fresh: [number, Building][];
  known: Int32Array;
  trees: Float64Array;
}
export interface Painted { ring: Uint8Array<ArrayBuffer>; depth: Uint8Array<ArrayBuffer>; gain: number }

export class Painter {
  private P = new Panorama();
  private buildings: Building[] = [];
  private t: Crown = { x: 0, y: 0, z: 0, height: 0, radius: 0 };

  paint({ at, light, fresh, known, trees: T }: View): Painted {
    const { P, t } = this;
    for (const [id, b] of fresh) this.buildings[id] = b;
    P.begin(at[0], at[1], at[2], light);
    for (const id of known) P.building(this.buildings[id]);
    for (let i = 0; i < T.length; i += 6) {
      t.x = T[i]; t.y = T[i + 1]; t.z = T[i + 2]; t.height = T[i + 3]; t.radius = T[i + 4]; t.evergreen = T[i + 5] === 1;
      P.tree(t);
    }
    const ring = new Uint8Array(PANO_W * PANO_H * 4), depth = new Uint8Array(PANO_W * 4);
    return { ring, depth, gain: P.encode(ring, depth) };
  }
}

export class PainterAway {
  private w: Worker;
  private fail: () => void;
  private ids = new Map<Building, number>();
  private waiting: ((p: Painted) => void)[] = [];

  static open(make: () => Worker, failed: () => void): PainterAway | null {
    if (typeof Worker === 'undefined') return null;
    try { return new PainterAway(make(), failed); } catch { return null; }
  }

  constructor(w: Worker, failed: () => void) {
    this.w = w;
    this.fail = () => { w.terminate(); this.waiting.length = 0; this.ids.clear(); failed(); };
    w.onmessage = (e: MessageEvent<Painted | null>) => { if (e.data) this.waiting.shift()?.(e.data); else this.fail(); };
    w.onerror = (e) => { e.preventDefault(); this.fail(); };
    w.onmessageerror = () => this.fail();
  }

  ask(at: View['at'], light: Light, buildings: Iterable<Building>, list: readonly Crown[], take: (p: Painted) => void) {
    try {
      const fresh: View['fresh'] = [], ids: number[] = [];
      for (const b of buildings) {
        let id = this.ids.get(b);
        if (id === undefined) { this.ids.set(b, (id = this.ids.size)); fresh.push([id, trim(b)]); }
        ids.push(id);
      }
      const known = Int32Array.from(ids), trees = new Float64Array(list.length * 6);
      for (let i = 0, o = 0; i < list.length; i++, o += 6) {
        const t = list[i];
        trees[o] = t.x; trees[o + 1] = t.y; trees[o + 2] = t.z; trees[o + 3] = t.height; trees[o + 4] = t.radius; trees[o + 5] = t.evergreen ? 1 : 0;
      }
      const view: View = { at, light, fresh, known, trees };
      this.w.postMessage(view, [known.buffer, trees.buffer]);
      this.waiting.push(take);
    } catch { this.fail(); }
  }
}
