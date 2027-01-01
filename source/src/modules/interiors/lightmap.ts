import type { Polygon, XZ } from '../../core/data.ts';
import { cellsOf } from './ewperf/inbuild-cells.ts';
import { paintEven, poolFixtures, poolWindows, settleSky, shadeUnder, spreadEdge, wallDistance, wallShade } from './ewperf/inbuild-light.ts';
import { Grid, clamp, type Rect } from './geom.ts';
import { Field, type Layout, type Shape } from './v2/light-field.ts';

export interface LitRoom { poly: Polygon; area: number; h: number;   bright: number; tone: [number, number, number]; skylit?: boolean;
    dusk?: number;
    shape?: Shape }
export interface Fixture { x: number; z: number; room: number;   step: number }
export interface Glazing { at: XZ; n: XZ; w: number; h: number; a: number }
export interface Occluder { x: number; z: number; yaw: number; w: number; d: number; h: number;   depth: number }

const EVEN = 1.2;
const SKY = [0.9, 0.97, 1.08];

export const LIGHT_RANGE = 2;

export class LightMap {
  readonly G: Grid;
  readonly data: Uint8Array;
  private room: Int32Array;
  private edge: Int32Array;
  private lamp!: Float32Array;
  private sky!: Float32Array;
  private base!: Float32Array;
  private rooms: LitRoom[];
  private field?: Field;

  later: Generator<void, void> | null;
  constructor(bounds: Rect, rooms: LitRoom[], fixtures: Fixture[], windows: Glazing[], layout?: Layout, later = false) {
    this.rooms = rooms;
    const cell = Math.max(0.3, Math.sqrt(((bounds.x1 - bounds.x0) * (bounds.z1 - bounds.z0)) / 120000));
    const G = (this.G = new Grid(bounds, cell, 3)), n = G.n;
    this.room = new Int32Array(n).fill(-1); this.edge = new Int32Array(n).fill(-1);
    this.data = new Uint8Array(n * 4).fill(255);
    this.later = this.lay(rooms, fixtures, windows, layout, later);
    if (!later) { while (!this.later.next().done); this.later = null; }
  }
  private *lay(rooms: LitRoom[], fixtures: Fixture[], windows: Glazing[], layout: Layout | undefined, later: boolean): Generator<void, void> {
    const G = this.G, n = G.n, room = this.room, cell = G.cell;
    for (const i of rooms.map((_, i) => i).sort((p, q) => rooms[q].area - rooms[p].area)) G.fill(rooms[i].poly, (k) => (room[k] = i));

    const pool = new Float32Array(n), sum = new Float64Array(rooms.length), cnt = new Float64Array(rooms.length);
    const cells = cellsOf(G, room, rooms.length);
    for (let i = 0; i < fixtures.length; i += 32) { yield; poolFixtures(cells, rooms, fixtures.slice(i, i + 32), pool); }
    yield;
    (() => { for (let k = 0; k < n; k++) if (room[k] >= 0) { sum[room[k]] += pool[k]; cnt[room[k]]++; } })();

    yield;
    const wall = this.distanceToWall(4);
    this.lamp = new Float32Array(n);
    const means = rooms.map((_, i) => sum[i] / cnt[i]), rims = rooms.map((r) => Math.min(2.5, Math.sqrt(r.area) * 0.35));
    const levels = rooms.map((r) => EVEN * (r.bright * (0.35 + 0.65 * r.bright)));
    yield;
    (() => {
    for (let k = 0; k < n; k++) {
      const i = room[k];
      if (i < 0) continue;
      const mean = means[i], rel = mean > 0 ? clamp(pool[k] / mean, 0, 1.6) : 1;
      const open = Math.min(1, wall[k] / rims[i]);
      this.lamp[k] = levels[i] * (0.9 + 0.1 * rel) * (0.9 + 0.1 * (1 - (1 - open) ** 2)) * (rooms[i].skylit ? 0.75 : 1);
    }
    })();

    this.sky = new Float32Array(n);
    for (let i = 0; i < windows.length; i += 8) { yield; poolWindows(cells, windows.slice(i, i + 8), this.sky); }
    yield;
    settleSky(cells, rooms, this.sky);

    yield;
    spreadEdge(room, this.edge, G.w);
    yield;
    this.base = wallShade(room, wall, cell);
    if (layout) {
      this.field = new Field(G, room, rooms, fixtures, windows, wall, this.lamp, this.sky, layout, later);
      if (this.field.later) { yield* this.field.later; this.field.later = null; }
      const gate = this.field.gate, base = this.base;
      (() => { for (let k = 0; k < n; k++) if (gate[k]) base[k] = 0.97; })();
    }
  }

  get gain() { return this.field?.gain; }

  private distanceToWall(max: number) {
    return wallDistance(this.room, this.G.w, this.G.cell, max);
  }

  reshape(room: number, box: Rect, f: (k: number, x: number, z: number) => readonly [number, number]) {
    const G = this.G;
    G.forRect(box, (k) => {
      if (this.room[k] !== room) return;
      const [a, b] = f(k, G.cx(k), G.cz(k));
      this.lamp[k] *= a; this.base[k] *= b;
    });
  }

  ground(items: Iterable<Occluder>) { const g = this.grounding(items); while (!g.next().done); }
  *grounding(items: Iterable<Occluder>): Generator<void, void> {
    const G = this.G, s = this.base.slice(), cells = cellsOf(G, this.room, this.rooms.length), list = Array.isArray(items) ? items as Occluder[] : [...items];
    for (let i = 0; i < list.length; i += 32) { yield; shadeUnder(cells, list.slice(i, i + 32), s); }
    if (this.field) yield* this.field.grounding(list, s);
    yield;
    const data = this.data;
    (() => { for (let k = 0; k < G.n; k++) data[k * 4 + 3] = (s[k] * 255 + 0.5) | 0; })();
  }

  drift(dt: number) { return this.field?.drift?.step(dt) ?? false; }

  paint(day: number) {
    const { data, edge, room, lamp, sky, rooms } = this, f = 255 / LIGHT_RANGE;
    paintEven(data, edge, room, lamp, sky, rooms, day, f, SKY, this.field?.shaped);
    this.field?.paint(data, edge, day, LIGHT_RANGE);
  }
}
