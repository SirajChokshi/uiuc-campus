import type { Ctx } from '../../../core/types.ts';
import { companions, type Companion } from '../../activities/companions/api.ts';
import { hostileAt, hostileRun, hostileWords } from '../../activities/companions/hostile.ts';
import { isOurs, liftOf, tend, turned } from '../../activities/companions/roster.ts';
import { place, project, type Box, type Spot } from './layout.ts';
import { walled } from './walls.ts';

export const FAR = 70;
const LOOK = 0.15;

export interface Tag extends Spot {
  c: Companion; name: string; role: string; with: boolean;
  ax: number; ay: number; d: number; wx: number; wz: number;
  shown: boolean; hidden: boolean; look: number; bad: boolean; frame: number;
}

const before = (a: Tag, b: Tag) => (+b.with - +a.with) || a.d - b.d;

export class Board {
  readonly tags = new Map<Companion, Tag>();
  readonly shown: Tag[] = [];
  private ctx: Ctx;
  private frame = 0;
  private now = 0;
  private p = { x: 0, y: 0, d: 0 };
  private make: (c: Companion) => Tag;
  private drop: (t: Tag) => void;
  private word: (t: Tag) => void;
  private runBad = false;
  private runLook = 0;
  private foreign: Tag[] = [];

  constructor(ctx: Ctx, make: (c: Companion) => Tag, word: (t: Tag) => void, drop: (t: Tag) => void) {
    this.ctx = ctx; this.make = make; this.word = word; this.drop = drop;
  }

  update(dt: number, W: number, H: number, taken: Box[], n: number) {
    this.now += dt; this.frame++;
    tend(this.now);
    const ctx = this.ctx, cam = ctx.camera, list = this.shown;
    list.length = 0; this.foreign.length = 0;
    if (this.now >= this.runLook) { this.runLook = this.now + 0.5; this.runBad = hostileRun(ctx); }
    let ready = false;
    for (const c of companions()) {
      let t = this.tags.get(c);
      if (!t) { t = this.make(c); this.tags.set(c, t); t.look = 0; this.word(t); }
      else if (t.name !== c.name || t.role !== c.role) { this.word(t); t.look = 0; }
      t.frame = this.frame; t.shown = false;
      let at = null;
      try { at = c.at(); } catch { at = null; }
      if (!at || !Number.isFinite(at.x + at.y + at.z)) continue;
      if (!ready) { cam.updateMatrixWorld(); ready = true; }
      const lift = liftOf(c), eye = cam.position;
      if ((at.x - eye.x) ** 2 + (at.z - eye.z) ** 2 > FAR * FAR) { t.look = 0; continue; }
      if (!project(cam.matrixWorldInverse.elements, cam.projectionMatrix.elements, at.x, at.y + lift, at.z, W, H, this.p)) { t.look = 0; continue; }
      const mine = turned(c);
      if (this.now >= t.look) {
        t.look = this.now + LOOK + (t.d % 0.05);
        t.bad = mine === undefined && (hostileWords(c.name) || hostileWords(c.role) || hostileAt(ctx, at, c.name));
        t.hidden = walled(ctx, eye, at.x, at.y + lift * 0.8, at.z);
      }
      if (this.runBad || (mine ?? t.bad) || t.hidden) continue;
      try { t.with = c.with(); } catch { t.with = false; }
      t.ax = this.p.x; t.ay = this.p.y; t.d = this.p.d; t.wx = at.x; t.wz = at.z;
      list.push(t);
      if (!isOurs(c)) this.foreign.push(t);
    }
    for (const t of this.tags.values()) if (t.frame !== this.frame) { this.tags.delete(t.c); this.drop(t); }
    if (list.length > 1) list.sort(before);
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (this.foreign.length && this.twice(t)) { t.placed = false; continue; }
      if (!place(t, t.ax, t.ay, W, H, taken, n)) continue;
      const b = taken[n] ?? (taken[n] = { x: 0, y: 0, w: 0, h: 0 });
      b.x = t.x; b.y = t.y; b.w = t.w; b.h = t.h;
      n++;
      t.shown = true;
    }
  }

  private twice(t: Tag) {
    if (!isOurs(t.c)) return false;
    for (const f of this.foreign) if (f.c.name === t.c.name || (f.wx - t.wx) ** 2 + (f.wz - t.wz) ** 2 < 0.25) return true;
    return false;
  }

  rest(dt: number) {
    this.now += dt;
    tend(this.now);
    this.frame++;
    this.shown.length = 0;
    for (const c of companions()) { const t = this.tags.get(c); if (t) { t.frame = this.frame; t.shown = false; t.look = 0; } }
    for (const t of this.tags.values()) if (t.frame !== this.frame) { this.tags.delete(t.c); this.drop(t); }
  }
}
