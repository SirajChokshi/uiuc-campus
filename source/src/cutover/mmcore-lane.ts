

import { REST, mapKeeper, type MapHost } from '../modules/hud/memcap/maps.ts';
import { cut, type Lane } from './api.ts';

type View = MapHost['views']['views'][number];
type Canvas = MapHost['full'];

export const EVERY = 3, GRACE = 5;
const AHEAD = 160;
export const SLACK = 4;
const BACKDROP = -2;
const WIDE = 1500;

const empty = (c: Canvas) => { c.width = c.height = 0; };

function under(v: View, edge: number, level: number, i: number, j: number, pad = 0) {
  const s = edge / 2 ** level, x = v.hx + pad, z = v.hz + pad;
  return i >= Math.floor((v.cx - x) / s) && i <= Math.floor((v.cx + x) / s) && j >= Math.floor((v.cz - z) / s) && j <= Math.floor((v.cz + z) / s);
}

export class MapTrim {
  readonly stats = { tiles: 0, canvases: 0, freedMB: 0 };
  private h: MapHost;
  private next = 0;
  private shut = -Infinity;
  private was = false;
  private seen = false;
  private first: View | null = null;

  constructor(h: MapHost) {
    this.h = h;
    const V = h.views, watch = V.watch;
    V.watch = (v) => {
      watch?.(v);
      if (v.canvas !== h.full || this.seen) return;
      this.was = true;
      this.seen = true;
      const [x, z] = h.me(), dx = v.cx - x, dz = v.cz - z;
      if (Math.abs(dx) < v.hx * 0.6 && Math.abs(dz) < v.hz * 0.6) this.first = { ...v, cx: dx, cz: dz };
    };
  }

  step() {
    const h = this.h, now = h.views.now();
    if (h.open()) { this.was = true; return; }
    if (this.was) {
      this.was = this.seen = false; this.shut = now;
      this.stats.canvases++; this.stats.freedMB += (h.full.width * h.full.height * 4) / 1048576;
      h.full.width = h.full.height = 1;
    }
    if (now < this.next || now - this.shut < GRACE) return;
    this.next = now + EVERY;
    this.sweep(now);
  }

  sweep(now = this.h.views.now()) {
    const h = this.h, V = h.views, S = V.store;
    if (!S) return;
    const mini = V.views.find((v) => v.canvas === h.mini);
    if (!mini) return;
    const live = V.views.filter((v) => v !== mini && v.canvas !== h.full && v.canvas.width > 0 && (v.canvas.isConnected || now - v.at < REST));
    const [x, z] = h.me(), next = this.first && { ...this.first, cx: this.first.cx + x, cz: this.first.cz + z };
    const here = { ...mini, cx: x, cz: z, hx: 0, hz: 0 };
    const wanted = (key: string) => {
      const [level, i, j] = key.split('/').map(Number);
      if (level <= BACKDROP && under(here, S.edge, level, i, j, WIDE)) return true;
      for (const v of live) if (level <= v.level && under(v, S.edge, level, i, j)) return true;
      if (next && level === next.level && under(next, S.edge, level, i, j)) return true;
      const d = level - mini.level;
      if (d === 0) return under(mini, S.edge, level, i, j, AHEAD);
      if (d >= -2 && d <= 2) return under(mini, S.edge, level, i, j, d < 0 ? mini.hx * (2 ** -d - 1) * 0.5 : 0);
      return d < -2 && under(mini, S.edge, level, i, j);
    };
    const bytes = (S.edge * S.edge * 4) / 1048576;
    if (!live.some((v) => now - v.at < REST)) for (const [k, p] of S.partial) {
      if (wanted(k)) continue;
      empty(p.t); S.partial.delete(k); this.stats.freedMB += bytes;
    }
    const spare: string[] = [];
    for (const k of S.tiles.keys()) if (!wanted(k)) spare.push(k);
    for (let n = 0; n < spare.length - SLACK; n++) {
      empty(S.tiles.get(spare[n])!); S.tiles.delete(spare[n]);
      this.stats.tiles++; this.stats.freedMB += bytes;
    }
  }
}

let trim: MapTrim | null = null;
mapKeeper.take = (h) => { trim = new MapTrim(h); cut.notes.mmcore = trim.stats; };

export const lane: Lane = { lateUpdate() { trim?.step(); } };
