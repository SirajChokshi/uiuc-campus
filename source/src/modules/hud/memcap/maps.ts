import { memcap, type Budget, type Tier } from '../../../core/memcap/index.ts';

export const REST = 15;
const BACKDROP = -2;
const AHEAD = 120;

type Canvas = Pick<HTMLCanvasElement, 'width' | 'height' | 'isConnected'>;

interface View { canvas: Canvas; level: number; cx: number; cz: number; hx: number; hz: number; at: number }

export interface TileStore {
  tiles: Map<string, Canvas>;
  partial: Map<string, { t: Canvas }>;
  edge: number;
}

const bytesOf = (c: Canvas) => (c.width > 1 && c.height > 1 ? c.width * c.height * 4 : 0);
const empty = (c: Canvas) => { c.width = c.height = 0; };

export class MapViews {
  readonly views: View[] = [];
  store: TileStore | null = null;
  watch?: (v: View) => void;
  now: () => number;
  constructor(now = () => performance.now() / 1000) { this.now = now; }

  saw(canvas: Canvas, level: number, cx: number, cz: number, hx: number, hz: number) {
    let v = this.views.find((x) => x.canvas === canvas);
    if (!v) {
      for (let i = this.views.length - 1; i >= 0; i--) if (!this.views[i].canvas.width) this.views.splice(i, 1);
      this.views.push((v = { canvas, level, cx, cz, hx, hz, at: 0 }));
    }
    v.level = level; v.cx = cx; v.cz = cz; v.hx = hx; v.hz = hz; v.at = this.now();
    this.watch?.(v);
  }
}

function under(v: View, edge: number, level: number, i: number, j: number, pad = 0) {
  const s = edge / 2 ** level, x = v.hx + pad, z = v.hz + pad;
  return i >= Math.floor((v.cx - x) / s) && i <= Math.floor((v.cx + x) / s) && j >= Math.floor((v.cz - z) / s) && j <= Math.floor((v.cz + z) / s);
}

export interface MapHost {
  views: MapViews;
  mini: Canvas;
  full: Canvas;
  open(): boolean;
  me(): readonly [number, number];
}

export function holdMaps(h: MapHost, budget: Budget = memcap): () => void {
  const { views: V } = h;
  let shut = -Infinity, was = false;
  let first: View | null = null, seen = false;
  V.watch = (v) => {
    if (v.canvas !== h.full || seen) return;
    const [x, z] = h.me();
    first = { ...v, cx: v.cx - x, cz: v.cz - z }; seen = true;
  };
  const closedFor = () => {
    const now = V.now(), open = h.open();
    if (!open) seen = false;
    if (open || was) shut = now;
    was = open;
    return open ? -1 : now - shut;
  };

  const held = () => {
    closedFor();
    const S = V.store;
    let cpu = bytesOf(h.full);
    if (S) cpu += (S.tiles.size + S.partial.size) * S.edge * S.edge * 4;
    return { cpu };
  };

  const evict = (tier: Tier, want: number) => {
    const S = V.store, now = V.now(), away = closedFor();
    let got = 0;
    if (tier === 'spare' && away >= REST) {
      const n = bytesOf(h.full);
      if (n) { h.full.width = h.full.height = 1; got += n; }
    }
    if (!S || got >= want) return got;
    const mini = V.views.find((v) => v.canvas === h.mini);
    const live = V.views.filter((v) => v !== mini && (v.canvas === h.full ? away < REST : v.canvas.isConnected || now - v.at < REST));
    const [x, z] = h.me(), next = first && { ...first, cx: first.cx + x, cz: first.cz + z };
    const offer = (key: string): Tier | null => {
      const [level, i, j] = key.split('/').map(Number);
      if (level <= BACKDROP) return null;
      for (const v of live) if (level <= v.level && under(v, S.edge, level, i, j)) return null;
      if (mini) {
        const d = level - mini.level;
        if (d === 0 && under(mini, S.edge, level, i, j, AHEAD)) return null;
        if (d !== 0 && d >= -2 && d <= 2 && under(mini, S.edge, level, i, j, d < 0 ? mini.hx * (2 ** -d - 1) * 0.5 : 0)) return null;
        if (d < -2 && under(mini, S.edge, level, i, j)) return null;
      }
      return next && level === next.level && under(next, S.edge, level, i, j) ? 'idle' : 'spare';
    };
    if (tier === 'spare' && !live.some((v) => now - v.at < REST)) {
      for (const [k, p] of S.partial) {
        if (got >= want) return got;
        if (offer(k) === null) continue;
        got += bytesOf(p.t); empty(p.t); S.partial.delete(k);
      }
    }
    for (const [k, t] of S.tiles) {
      if (got >= want) break;
      if (offer(k) !== tier) continue;
      got += bytesOf(t); empty(t); S.tiles.delete(k);
    }
    return got;
  };

  return budget.hold({ name: 'hud.maps', tiers: ['spare', 'idle'], held, evict });
}
