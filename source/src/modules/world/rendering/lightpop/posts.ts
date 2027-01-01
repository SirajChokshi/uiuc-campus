import { pacingOf } from '../../../../core/pipelines.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Lens } from '../../build-props.ts';
import { marksOf, type Spec } from '../../realism/civic-models.ts';
import { Grid, chunkId } from '../../util.ts';
import type { Carrier, PostGlow } from './postglow.ts';
import { PostLights, type Dimmer, type Post } from './postlight.ts';

type At = { x: number; y: number; z: number };
type Off = () => void;

const JUMP = 60;
const SAME = 0.05;
const LOOK = 0.2;

export interface Modelled { x: number; z: number; post: Post; lenses: () => Lens[] }

export class LensPosts {
  private byChunk = new Map<number, Modelled[]>();
  private known = new Map<number, Grid<{ l: Lens; post: Post }>>();
  private of = new WeakMap<Lens, Post | null>();
  private all: Lens[] = [];
  private shown: boolean[] = [];

  add(m: Modelled) {
    const k = chunkId(m.x, m.z), l = this.byChunk.get(k);
    if (l) l.push(m); else this.byChunk.set(k, [m]);
  }

  private find(l: Lens): Post | null {
    let p = this.of.get(l);
    if (p !== undefined) return p;
    p = null;
    search: for (const [a, b] of [[0, 0], [-20, 0], [20, 0], [0, -20], [0, 20], [-20, -20], [20, -20], [-20, 20], [20, 20]]) {
      const k = chunkId(l.x + a, l.z + b);
      for (const q of this.index(k)?.at(l.x, l.z) ?? []) if (q.l.slot === l.slot && Math.abs(q.l.x - l.x) < SAME && Math.abs(q.l.y - l.y) < SAME && Math.abs(q.l.z - l.z) < SAME) { p = q.post; break search; }
    }
    this.of.set(l, p);
    return p;
  }
  private index(k: number) {
    let g = this.known.get(k);
    if (g) return g;
    const list = this.byChunk.get(k);
    if (!list) return undefined;
    this.known.set(k, (g = new Grid(8)));
    for (const m of list) for (const l of m.lenses()) g.add({ l, post: m.post }, l.x - SAME, l.z - SAME, l.x + SAME, l.z + SAME);
    return g;
  }
  private shows(l: Lens) { return this.find(l)?.stands(0, 0) ?? true; }

  keep(list: Lens[]) {
    this.all = list; this.shown = list.map((l) => this.shows(l));
    return list.filter((_, i) => this.shown[i]);
  }
  moved() { return this.all.some((l, i) => this.shows(l) !== this.shown[i]); }
}

interface Library<O extends Carrier<O>> { posts: PostGlow<O>; streamer?: { onShow?: () => void; dirty: boolean } }
type Spot = At & { yaw: number; beacon?: unknown };
interface Placed { x: number; z: number; cx: number; cz: number; mid: boolean; away?: boolean; p: { s: Spec; far: number } }
interface Civic { placed: ReadonlyMap<object, Placed>; home: { x: number; z: number } }
interface Lenses { dirty: boolean; keep?: (l: Lens[]) => Lens[] }

export class Posts<O extends Carrier<O>> {
  private lights?: PostLights;
  private glow: PostGlow<O>;
  private cut = true;
  private last = { x: 0, z: 0, t: 0 };
  private look = 0;

  constructor(ctx: Pick<Ctx, 'camera' | 'events' | 'renderer' | 'render' | 'time' | 'config'>, env: Dimmer | undefined, lib: Library<O>, civic: Civic | undefined, lenses: Lenses) {
    const G = (this.glow = lib.posts), st = lib.streamer, L = env?.dimLamp ? (this.lights = new PostLights(env)) : undefined;
    G.watch(() => pacingOf(ctx.renderer));
    G.changed = () => { if (st) st.dirty = true; L?.touch(); };
    if (st && L) { const shown = st.onShow; st.onShow = () => { shown?.(); L.touch(); }; }
    let P: LensPosts | undefined;
    if (civic) {
      const M = (P = new LensPosts());
      for (const [at, o] of civic.placed) {
        if (!o.p.s.marks || !('c' in at || (at as Spot).beacon)) continue;
        M.add({ x: o.x, z: o.z, lenses: () => { const l: Lens[] = []; marksOf(o.p.s, at as Spot, [], l); return l; }, post: { stands: () => {
          if (o.away || o.mid) return !o.away;
          const h = civic.home, e = h.x < 1e9 ? h : ctx.camera.position;
          return Math.hypot(o.cx - e.x, o.cz - e.z) < o.p.far;
        } } });
      }
      lenses.keep = (l) => M.keep(l);
    }
    if (!L && !P) return;
    ctx.events.on('player:teleport', () => { this.cut = true; });
    const render = ctx.render;
    ctx.render = () => {
      const { x, z } = ctx.camera.position, t = ctx.time, was = this.last;
      const snap = this.cut || ctx.config.capture || Math.hypot(x - was.x, z - was.z) > JUMP;
      this.cut = false;
      const dt = Math.max(0, t - was.t);
      was.x = x; was.z = z; was.t = t;
      L?.update(x, z, dt, snap);
      if (P && (snap || (this.look -= dt) <= 0)) { this.look = LOOK; if (P.moved()) lenses.dirty = true; }
      render();
    };
  }

  tie(off: Off | undefined, at: At, key: At = at): Off | undefined {
    if (!off || !this.lights) return off;
    return this.lights.tie(off, at, this.glow.post(key));
  }
}
