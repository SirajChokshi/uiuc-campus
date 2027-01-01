
import type { Inst, Piece } from '../bake.ts';
import type { Walls } from './inoutside.ts';

type Group = { pieces: Piece[]; list: Inst[] };
interface Shape { r: number; y0: number; y1: number; n: number }

const SURPLUS = 0.3;

interface Held { pieces: Piece[]; n: number; turn: number; on: boolean }

export class SeenProps {
  private shapes = new WeakMap<Piece[], Shape>();
  private held = new Map<Inst, Held>();
  private out: Group[] = [];
  private last: Group[] | null = null;
  private rev = -1;
  private turn = 0;

  private shape(pieces: Piece[]) {
    let s = this.shapes.get(pieces);
    if (s) return s;
    let r = 0, y0 = Infinity, y1 = -Infinity, n = 0;
    for (const p of pieces) {
      n += p.idx.length;
      for (let i = 0; i < p.pos.length; i += 3) { r = Math.max(r, Math.hypot(p.pos[i], p.pos[i + 2])); y0 = Math.min(y0, p.pos[i + 1]); y1 = Math.max(y1, p.pos[i + 1]); }
    }
    this.shapes.set(pieces, (s = { r, y0, y1, n }));
    return s;
  }

  take(list: Group[], walls: Walls): Group[] {
    this.last = list; this.rev = walls.revision;
    const held = this.held, turn = ++this.turn;
    let shown = 0, extra = 0, changed = false;
    for (const g of list) {
      const s = this.shape(g.pieces);
      for (const o of g.list) {
        const r = s.r * Math.max(o.sx, o.sz ?? 1) + 0.5;
        const on = !s.n || !walls.hidesBox(o.x - r, o.y + s.y0 * o.sy - 0.5, o.z - r, o.x + r, o.y + s.y1 * o.sy + 0.5, o.z + r);
        let h = held.get(o);
        if (h && h.pieces !== g.pieces) { held.delete(o); h = undefined; changed = true; }
        if (on) {
          shown += s.n;
          if (!h) { held.set(o, (h = { pieces: g.pieces, n: s.n, turn, on })); changed = true; }
        } else if (h) extra += s.n;
        if (h) { h.turn = turn; h.on = on; }
      }
    }
    const prune = extra > shown * SURPLUS;
    for (const [o, h] of held) if (h.turn !== turn || (prune && !h.on)) { held.delete(o); changed = true; }
    if (changed) {
      this.out = [];
      for (const [o, h] of held) {
        const g = this.out[this.out.length - 1];
        if (g?.pieces === h.pieces) g.list.push(o); else this.out.push({ pieces: h.pieces, list: [o] });
      }
    }
    return this.out;
  }

  again(walls: Walls): Group[] | null {
    if (!this.last || walls.revision === this.rev) return null;
    const was = this.out, now = this.take(this.last, walls);
    return now === was ? null : now;
  }

  drop(): Group[] | null {
    const l = this.last;
    if (l) { this.last = null; this.held.clear(); this.out = []; }
    return l;
  }
}
