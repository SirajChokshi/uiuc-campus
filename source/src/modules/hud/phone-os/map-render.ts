import type { XZ } from '../../../core/data.ts';
import type { App } from '../app.ts';
import { shortStreet } from '../util.ts';
import { brief, layout, prepareStreets, sorting, Taken, wrap, type Place, type Placed, type Street } from './map-labels.ts';
import { badge, balloon, chip, dot, lift, measure, mover, paint, puck, rgb, route, text, zone } from './map-marks.ts';
import { FAMILY, inkFor, PALETTES, type Look } from './map-style.ts';
import { rest } from './map-rest.ts';
import { tilesFor } from './map-tiles.ts';
import { sameView, shapeOf, type Pin, type Spec, type View } from './map-view.ts';

export interface Scene { spec: Spec; path: readonly XZ[]; me: XZ; heading?: number; look: Look; w: number; h: number }
export interface Hit { x0: number; y0: number; x1: number; y1: number; ref: unknown; pin: boolean }

export function density(el: Element) {
  const host = el.closest<HTMLElement>('.gc-screens');
  const ui = host ? Number(host.style.getPropertyValue('--ui')) || 1 : 1;
  return Math.min(2.5, Math.max(1.5, Math.round((devicePixelRatio || 1) * ui * 4) / 4));
}

export function lookOf(el: Element, app: App): Look {
  const l = el.closest<HTMLElement>('[data-look]')?.dataset.look;
  return (l ?? app.ctx?.services?.phone?.appearance) === 'dark' ? 'dark' : 'light';
}

export function headingOf(app: App): number | undefined {
  const y = app.ctx?.services?.player?.yaw;
  return typeof y === 'number' && Number.isFinite(y) ? y : undefined;
}


interface Names { from: number; places: Place[]; streets: Street[]; job?: Generator<void, Place[]> }
const names = new WeakMap<object, Names>();
function namesOf(app: App, now: boolean): Names | null {
  const P = app.places;
  if (!P?.labels) return null;
  let n = names.get(P);
  const from = P.labels.length + (P.interiors?.length ?? 0) * 1e5;
  if (!n || n.from !== from) {
    names.set(P, (n = { from, places: n?.places ?? [], streets: n?.streets ?? prepareStreets(P.streets ?? [], shortStreet), job: sorting(P.labels) }));
    if (!now) return n;
  }
  if (n.job) {
    const until = performance.now() + 1.5;
    do {
      const r = n.job.next();
      if (r.done) { n.places = r.value; n.job = undefined; break; }
    } while (now || performance.now() < until);
  }
  return n;
}


const watchers = new Map<Element, { obs: MutationObserver; subs: Map<Element, () => void> }>();
export function watchLook(el: Element, fn: () => void) {
  const host = el.closest('[data-look]');
  if (!host || typeof MutationObserver === 'undefined') return;
  let w = watchers.get(host);
  if (!w) {
    for (const [h, o] of watchers) if (!h.isConnected) { o.obs.disconnect(); watchers.delete(h); }
    const subs = new Map<Element, () => void>();
    let was = host.getAttribute('data-look');
    const obs = new MutationObserver(() => {
      const now = host.getAttribute('data-look');
      if (now === was) return;
      was = now;
      for (const [e, f] of subs) if (e.isConnected) f(); else subs.delete(e);
    });
    obs.observe(host, { attributes: true, attributeFilter: ['data-look'] });
    watchers.set(host, (w = { obs, subs }));
  }
  if (w.subs.size > 24 && !w.subs.has(el)) for (const e of w.subs.keys()) if (!e.isConnected) w.subs.delete(e);
  w.subs.set(el, fn);
}


interface Mark { p: Pin; x: number; y: number; r: number; shape: 'balloon' | 'round' | 'dot' | 'mover'; color: string; lines?: string[]; lx?: number; ly?: number; align?: CanvasTextAlign }

export class MapRenderer {
  readonly canvas: HTMLCanvasElement;
  hits: Hit[] = [];
  private app: App;
  private el: HTMLElement;
  private g: CanvasRenderingContext2D | null;
  private dpr = 0;
  private laid: { v: View; key: string; list: Placed[] } | null = null;
  custom?: (g: CanvasRenderingContext2D, cx: number, cz: number, rx: number, rz: number, k: number) => boolean;

  constructor(app: App, el: HTMLElement) {
    this.app = app; this.el = el;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.g = this.canvas.getContext('2d', { alpha: false });
  }

  draw(s: Scene, v: View, o: { aim?: View; fade?: boolean } = {}): boolean {
    const { g, canvas, app } = this, { w, h, look, spec } = s;
    if (!g) return true;
    if (!this.dpr || canvas.width !== Math.round(w * this.dpr)) this.dpr = density(this.el);
    const dpr = this.dpr, W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const P = PALETTES[look];
    rest.busy = () => !!app.ctx?.services?.phone?.isOpen;
    rest.touch();
    const x0 = v.cx - v.ox / v.k, z0 = v.cz - v.oy / v.k;
    let done = true;
    try {
      const data = app.ctx?.data;
      if (this.custom || !data?.manifest) {
        g.setTransform(1, 0, 0, 1, W / 2, H / 2);
        const cx = x0 + w / 2 / v.k, cz = z0 + h / 2 / v.k;
        done = this.custom ? this.custom(g, cx, cz, W / 2, H / 2, v.k * dpr) : app.atlas ? app.atlas.draw(g, cx, cz, W / 2, H / 2, v.k * dpr, 4) !== false : true;
      } else {
        const aim = o.aim ? (Math.abs(Math.log2(o.aim.k / v.k)) > 1 ? Math.min(o.aim.k, v.k) : o.aim.k) : v.k;
        done = tilesFor(data, app.ctx.config?.quality === 'low').draw(g, look, x0, z0, w, h, v.k, dpr, { now: app.tileBudget === Infinity, aim, fade: o.fade });
      }
    } catch (e) {
      console.warn('[phone] map', e);
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = P.ground.land; g.fillRect(0, 0, W, H);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalAlpha = 1;
    const X = (p: XZ) => v.ox + (p[0] - v.cx) * v.k, Y = (p: XZ) => v.oy + (p[1] - v.cz) * v.k;
    const small = h < 160;

    for (const z of spec.zones ?? []) zone(g, X(z.at), Y(z.at), z.radius * v.k, paint(z.color, 'orange', look, this.el), look);

    const marks = this.marks(s, v);
    const showMe = spec.me ?? true, mx = X(s.me), my = Y(s.me);
    const known = this.custom ? null : namesOf(app, app.tileBudget === Infinity);
    if (known?.job) done = false;
    const list = known ? this.labels(known, s, o.aim ?? v, !!o.aim) : [];
    this.hits = [];
    for (const l of list) {
      const x = X(l.at), y = Y(l.at);
      if (x < -120 || x > w + 120 || y < -60 || y > h + 60) continue;
      if (l.kind === 'street') {
        g.save(); g.translate(x, y); g.rotate(l.angle); text(g, l.lines, 0, 0.5, l.weight, l.size, P.street, look); g.restore();
      } else if (l.kind === 'region') {
        if ('letterSpacing' in g) g.letterSpacing = '1.2px';
        text(g, l.lines, x, y, l.weight, l.size, P.region, look);
        if ('letterSpacing' in g) g.letterSpacing = '0px';
      }
    }

    const lw = small ? 4 : 5;
    for (const l of spec.lines ?? []) route(g, l.path, v, paint(l.color, P.route, look, this.el), look, lw - 1);
    if (s.path.length > 1) {
      const col = paint(spec.color, P.route, look, this.el);
      const a = s.path[0], b = s.path[s.path.length - 1];
      const ends = spec.ends ?? (spec.route && !spec.path?.length ? [spec.route.from, spec.route.to] as const : undefined);
      if (ends && !spec.direct) {
        if (Math.hypot(ends[0][0] - a[0], ends[0][1] - a[1]) * v.k > 8) route(g, [ends[0], a], v, col, look, lw - 1.5, true);
        if (Math.hypot(ends[1][0] - b[0], ends[1][1] - b[1]) * v.k > 8) route(g, [b, ends[1]], v, col, look, lw - 1.5, true);
      }
      route(g, s.path, v, col, look, lw, !!spec.direct);
    }

    for (const l of list) {
      if (l.kind !== 'place' || !l.place) continue;
      const x = X(l.at), y = Y(l.at);
      if (x < -120 || x > w + 120 || y < -40 || y > h + 40) continue;
      const fam = FAMILY[l.place.family];
      const col = l.r ? inkFor(rgb(fam), look) : P.text;
      const align: CanvasTextAlign = l.dx > 0 ? 'left' : l.dx < 0 ? 'right' : 'center';
      text(g, l.lines, x + l.dx + (l.dx > 0 ? -l.w / 2 : l.dx < 0 ? l.w / 2 : 0), y + l.dy, l.weight, l.size, col, look, align);
      if (l.r) badge(g, x, y, l.r, fam, l.place.glyph, look, dpr);
      const ref = l.place.src;
      this.hits.push({ x0: x + l.dx - l.w / 2 - 3, y0: y + l.dy - l.h / 2 - 3, x1: x + l.dx + l.w / 2 + 3, y1: y + l.dy + l.h / 2 + 3, ref, pin: false });
      if (l.r) this.hits.push({ x0: x - 13, y0: y - 13, x1: x + 13, y1: y + 13, ref, pin: false });
    }

    for (const z of spec.zones ?? []) if (z.label) chip(g, z.label, X(z.at), Y(z.at), paint(z.color, 'orange', look, this.el), look);

    for (const m of marks) if (m.lines) text(g, m.lines, m.lx!, m.ly!, 600, small ? 11 : 12, inkFor(rgb(m.color), look), look, m.align);
    for (const m of marks) {
      if (m.shape === 'balloon') continue;
      if (m.shape === 'mover') mover(g, m.x, m.y, m.r, m.p.heading!, m.color, m.p.glyph, look, dpr);
      else if (m.shape === 'dot') dot(g, m.x, m.y, m.r, m.color, dpr);
      else badge(g, m.x, m.y, m.r, m.color, m.p.glyph, look, dpr);
      if (m.p.ref !== undefined) this.hits.push({ x0: m.x - 16, y0: m.y - 16, x1: m.x + 16, y1: m.y + 16, ref: m.p.ref, pin: true });
    }
    if (showMe) puck(g, mx, my, s.heading, look, dpr, small);
    for (const m of marks) if (m.shape === 'balloon') {
      balloon(g, m.x, m.y, m.r, m.color, m.p.glyph, look, dpr);
      if (m.p.ref !== undefined) this.hits.push({ x0: m.x - m.r - 4, y0: m.y - lift(m.r) - m.r - 4, x1: m.x + m.r + 4, y1: m.y + 4, ref: m.p.ref, pin: true });
    }
    return done;
  }

  private marks(s: Scene, v: View): Mark[] {
    const pins = s.spec.pins ?? [], small = s.h < 160, out: Mark[] = [];
    for (const p of pins) {
      if (!p?.at) continue;
      const x = v.ox + (p.at[0] - v.cx) * v.k, y = v.oy + (p.at[1] - v.cz) * v.k;
      if (x < -80 || x > s.w + 80 || y < -60 || y > s.h + 80) continue;
      const color = paint(p.color, 'red', s.look, this.el);
      if (p.heading !== undefined) { out.push({ p, x, y, r: p.size ?? 7, shape: 'mover', color }); continue; }
      const shape = shapeOf(p, pins.length, s.h);
      const r = shape === 'balloon' ? p.size ?? (small ? 10 : 13) : shape === 'dot' ? p.size ?? 4.5 : p.size !== undefined ? (p.glyph ? Math.max(p.size, 7) : p.size) : small ? 8.5 : 10;
      out.push({ p, x, y, r, shape, color });
    }
    const rank = (m: Mark) => (m.shape === 'dot' ? 0 : m.shape === 'round' ? 1 : m.shape === 'mover' ? 2 : 3);
    const order = [...out];
    out.sort((a, b) => rank(a) - rank(b) || a.y - b.y);
    if (!order.some((m) => m.p.label)) return out;
    const taken = new Taken(), size = small ? 11 : 12;
    for (const m of out) if (m.shape !== 'dot') this.occupy(taken, m);
    if (s.spec.me ?? true) { const x = v.ox + (s.me[0] - v.cx) * v.k, y = v.oy + (s.me[1] - v.cz) * v.k; taken.add(x - 11, y - 11, x + 11, y + 11); }
    for (const b of s.spec.clear ?? []) taken.add(b[0], b[1], b[2], b[3]);
    const pad = s.spec.padding, floor = s.h - (pad?.bottom ?? 0) - (pad?.bottom ? 6 : 0), ceil = Math.min(pad?.top ?? 0, 60);
    for (const m of order) {
      if (!m.p.label) continue;
      const lines = wrap(m.shape === 'round' && m.p.shape ? brief(m.p.label) : m.p.label, 18);
      let w = 0; for (const l of lines) w = Math.max(w, measure(l, 600, size));
      const h = lines.length * (size + 1.5), r = m.shape === 'mover' ? m.r * 1.25 : m.r;
      const cy = m.shape === 'balloon' ? m.y - lift(r) : m.y, below = m.shape === 'balloon' ? m.y + 5 : m.y + r + 5;
      const clampX = Math.min(s.w - w / 2 - 6, Math.max(w / 2 + 6, m.x));
      const opts: [number, number, CanvasTextAlign][] = [[clampX, below + h / 2, 'center'], [m.x + r + 6 + w / 2, cy, 'left'], [m.x - r - 6 - w / 2, cy, 'right'], [clampX, cy - r - 5 - h / 2, 'center']];
      if (m.shape === 'balloon') opts.splice(3, 0, [m.x + r + 4 + w / 2, m.y, 'left'], [m.x - r - 4 - w / 2, m.y, 'right']);
      const fits = ([cx, y]: [number, number, CanvasTextAlign]) => cx - w / 2 >= 2 && cx + w / 2 <= s.w - 2 && y - h / 2 >= ceil && y + h / 2 <= floor;
      const free = ([cx, y]: [number, number, CanvasTextAlign]) => taken.free(cx - w / 2, y - h / 2, cx + w / 2, y + h / 2);
      const must = m.shape === 'balloon' || order.length <= 3;
      const at = opts.find((q) => fits(q) && free(q)) ?? (must ? opts.find(fits) ?? opts[0] : undefined);
      if (!at) continue;
      taken.add(at[0] - w / 2 - 3, at[1] - h / 2 - 2, at[0] + w / 2 + 3, at[1] + h / 2 + 2);
      m.lines = lines; m.align = at[2]; m.ly = at[1];
      m.lx = at[2] === 'left' ? at[0] - w / 2 : at[2] === 'right' ? at[0] + w / 2 : at[0];
    }
    return out;
  }

  private occupy(t: Taken, m: Mark, gap = 2) {
    if (m.shape === 'balloon') t.add(m.x - m.r - gap, m.y - lift(m.r) - m.r - gap, m.x + m.r + gap, m.y + gap);
    else t.add(m.x - m.r - gap, m.y - m.r - gap, m.x + m.r + gap, m.y + m.r + gap);
  }

  private labels(n: Names, s: Scene, v: View, moving: boolean): Placed[] {
    const { spec } = s, pad = spec.padding ?? {};
    let key = `${s.w}x${s.h}|${spec.places ?? ''}|${pad.top ?? 0},${pad.bottom ?? 0},${pad.left ?? 0},${pad.right ?? 0}|${spec.hide?.size ?? 0}|${n.from}|${n.places.length}`;
    for (const p of spec.pins ?? []) if (p?.at && p.heading === undefined) key += `|${Math.round(p.at[0])},${Math.round(p.at[1])}${p.shape ?? ''}${p.label ? 'l' : ''}`;
    const was = this.laid;
    if (was && was.key === key && (sameView(was.v, v) || (!moving && was.v.k === v.k && was.v.ox === v.ox && was.v.oy === v.oy && Math.hypot(was.v.cx - v.cx, was.v.cz - v.cz) * v.k < 0.5))) return was.list;
    const taken = new Taken();
    for (const b of spec.clear ?? []) taken.add(b[0], b[1], b[2], b[3]);
    const marks = this.marks(s, v);
    for (const m of marks) {
      this.occupy(taken, m, 3);
      if (m.lines) {
        let w = 0; for (const l of m.lines) w = Math.max(w, measure(l, 600, 12));
        const cx = m.align === 'left' ? m.lx! + w / 2 : m.align === 'right' ? m.lx! - w / 2 : m.lx!, hh = m.lines.length * 7;
        taken.add(cx - w / 2, m.ly! - hh, cx + w / 2, m.ly! + hh);
      }
    }
    if (spec.me ?? true) { const x = v.ox + (s.me[0] - v.cx) * v.k, y = v.oy + (s.me[1] - v.cz) * v.k; taken.add(x - 14, y - 14, x + 14, y + 14); }
    for (const z of spec.zones ?? []) if (z.label) { const x = v.ox + (z.at[0] - v.cx) * v.k, y = v.oy + (z.at[1] - v.cz) * v.k, w = measure(z.label, 700, 12) / 2 + 8; taken.add(x - w, y - 11, x + w, y + 11); }
    const density = spec.places ?? (s.h < 130 ? 'none' : (spec.pins?.length ?? 0) > 3 || s.h < 220 ? 'few' : 'all');
    const list = layout(n.places, n.streets, { v, w: s.w, h: s.h, top: pad.top ?? 4, bottom: pad.bottom ?? 4, left: pad.left ?? 0, right: pad.right ?? 0 }, taken, measure,
      { density, hide: spec.hide, avoid: (spec.pins ?? []).filter((p) => p?.at && p.heading === undefined).map((p) => p.at) });
    this.laid = { v: { ...v }, key, list };
    return list;
  }

  hit(x: number, y: number): Hit | undefined {
    let found: Hit | undefined;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x < h.x0 || x > h.x1 || y < h.y0 || y > h.y1) continue;
      if (h.pin) return h;
      found ??= h;
    }
    return found;
  }
}
