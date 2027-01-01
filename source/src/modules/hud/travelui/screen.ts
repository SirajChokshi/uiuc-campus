import type { Polygon, XZ } from '../../../core/data.ts';
import type { App } from '../app.ts';
import { MAP, polyPath } from '../atlas.ts';
import { badge, chip, h, hint, icon, text } from '../dom.ts';
import { FONT } from '../draw.ts';
import { DISPLAY, inkOn, north, surround } from '../look/marks.ts';
import { clock } from '../util.ts';
import { Meter } from './meter.ts';
import type { Motion, Moves } from './motion.ts';
import { along, beside, DONE, finish, frame, KICKER, layout, lengths, overlaps, pick, pointAt, simplify, splitTitle, vivid, WORDS, type Pace, type Pt, type Rect, type Trip } from './trip.ts';

export interface Scene extends Trip {
  title: string; from: XZ; to: XZ; route: Pt[]; metres: number; direct?: boolean;
  still?: boolean;
  outline?: Polygon;
  skippable?: boolean;
}

const MOVER: Record<string, string> = { bus: 'bus', wait: 'bus' };

const at = (e: HTMLElement, [x, y]: Pt) => { e.style.left = `${x.toFixed(1)}px`; e.style.top = `${y.toFixed(1)}px`; return e; };

export class TripScreen {
  readonly el: HTMLElement;
  readonly meter: Meter;
  private m: Motion;
  private app: App;
  private s: Scene;
  private g: Moves;
  private run: Moves;
  private pace: Pace;
  private W = Math.max(1, innerWidth);
  private H = Math.max(1, innerHeight);
  private dpr: number;
  private base = h('canvas', 'gct-base');
  private over = h('canvas', 'gct-over');
  private view: ReturnType<typeof frame>;
  private pts: Pt[];
  private cum: number[];
  private tint: string;
  private legs: { el: HTMLElement; a: number; b: number }[] = [];
  private marks: { el: HTMLElement; f: number }[] = [];
  private mover: HTMLElement;
  private end: HTMLElement;
  private painted = false;
  private arrived = false;

  constructor(app: App, m: Motion, s: Scene, pace: Pace, host: HTMLElement, delay = 0) {
    this.app = app; this.m = m; this.s = s; this.pace = pace;
    this.g = m.group(); this.run = m.group();
    const { W, H } = this, L = layout(W, H), u = L.u;
    this.dpr = Math.min(devicePixelRatio || 1, app.ctx.config.quality === 'low' ? 1 : 1.75, 2600 / W);
    this.tint = s.kind === 'travel' && !s.color ? '#ff7a2e' : vivid(s.line?.color ?? s.color);
    this.el = h('div', `gct kind-${s.kind}${L.tall ? ' tall' : ''}${m.calm ? ' calm' : ''}`);
    this.el.setAttribute('role', 'status');
    const st = this.el.style;
    st.setProperty('--k', this.tint); st.setProperty('--on-k', inkOn(this.tint));
    st.setProperty('--side', `${L.side}px`); st.fontSize = `${u}px`;
    const hidden = host.hidden;
    host.hidden = false;
    host.prepend(this.el);

    const [title, aside] = s.kind === 'bus' || s.kind === 'wait' ? splitTitle(s.title) : [s.title, ''];
    const rough = s.route.map((q) => [q[0], q[1]] as Pt), rc = lengths(rough), rl = rc[rc.length - 1] || 1;
    let before = 0;
    const stops = (s.stops ?? []).map((q) => { before = along(rough, rc, [q.at[0], q.at[1]], before); return { name: q.name, f: before / rl, p: [0, 0] as Pt }; });
    const col = h('div', 'gct-col'), inner = h('div', 'gct-inner');
    col.style.width = `${L.col.w}px`; col.append(inner); this.el.append(col);
    this.meter = new Meter(m, this.g, WORDS[s.kind], 'wide');
    if (s.skippable) { const k = h('span', 'gct-skip', hint('Enter', 'Skip')); this.meter.aside(k); this.g.reveal(k, delay + 0.5, 0.4, 0.85); }
    this.column(col, inner, title, aside, stops, L, delay);
    if (L.tall) { L.map.y = 6 * u; L.map.h = Math.max(60, col.offsetTop - L.map.y - 5 * u); }

    this.view = frame(s.route, L.map, 1.6 * (u / 16));
    this.pts = simplify(s.route.map((p) => this.toScreen(p)), 36, 1.2);
    if (this.pts.length < 2) this.pts.push([this.pts[0][0] + 1, this.pts[0][1]]);
    this.cum = lengths(this.pts);
    const total = this.cum[this.cum.length - 1];
    const A = this.pts[0], B = this.pts[this.pts.length - 1];
    for (const q of stops) q.p = pointAt(this.pts, this.cum, q.f * total);

    for (const c of [this.base, this.over]) { c.width = Math.round(W * this.dpr); c.height = Math.round(H * this.dpr); }
    const taken: Rect[] = L.tall ? [] : [{ x: W * 0.97 - L.side - 24, y: L.side * 0.9 + H * 0.04 - 24, w: 48, h: 48 }];
    const x0 = L.tall ? W * 0.08 : L.col.x + L.col.w + u, y0 = H * 0.08;
    const safe: Rect = { x: x0, y: y0, w: W * 0.94 - x0, h: (L.tall ? col.offsetTop - u : H - L.foot - u) - y0 };
    taken.push({ x: A[0] - 14, y: A[1] - 14, w: 28, h: 28 }, { x: B[0] - 22, y: B[1] - 22, w: 44, h: 44 });

    const tags = h('div', 'gct-layer');
    this.el.prepend(tags);
    const tag = (p: Pt, cls: string, kicker: string, name: string, pad: number) => {
      if (!name) return;
      const e = h('div', `gct-tag ${cls}`, text('small', '', kicker), text('b', '', name));
      tags.append(e);
      const r = beside(p, e.offsetWidth + 1, e.offsetHeight, this.pts, taken, safe, pad * (u / 16));
      taken.push(r);
      at(e, [r.x, r.y]);
      this.g.rise(e, delay + 0.25, 0, 8);
    };
    tag(B, 'end', s.kind === 'wait' ? (s.place ? 'Down the line' : 'Your stop') : 'Destination', s.place || title, 30);
    tag(A, 'start', 'From', s.fromName ?? '', 22);
    this.paintOver(taken, L);

    const legs = h('div', 'gct-layer gct-legs');
    if (!m.calm) for (let i = 0; i < this.pts.length - 1; i++) {
      const [x, y] = this.pts[i], dx = this.pts[i + 1][0] - x, dy = this.pts[i + 1][1] - y, len = this.cum[i + 1] - this.cum[i];
      const bar = h('i'), leg = at(h('div', 'gct-leg', bar), [x, y]);
      leg.style.width = `${len.toFixed(1)}px`; leg.style.rotate = `${Math.atan2(dy, dx).toFixed(4)}rad`;
      legs.append(leg);
      this.legs.push({ el: bar, a: this.cum[i] / total, b: this.cum[i + 1] / total });
    }
    const dots = h('div', 'gct-layer');
    let last = A;
    for (const q of stops) {
      if (Math.hypot(q.p[0] - last[0], q.p[1] - last[1]) < 12 || q.f > 0.97) continue;
      last = q.p;
      const lit = h('i');
      dots.append(at(h('div', 'gct-dot', lit), q.p));
      this.marks.push({ el: lit, f: q.f });
    }
    const halo = h('i', 'gct-halo'), burst = h('i', 'gct-burst');
    if (!m.calm) this.g.loop(halo, [{ transform: 'scale(1)', opacity: 0.7 }, { transform: 'scale(2.6)', opacity: 0 }], 1.8, 0, 'ease-out');
    const goal = chip(s.icon && s.icon !== 'dot' ? s.icon : 'pin', this.tint);
    this.end = at(h('div', 'gct-end', halo, burst, goal), B);
    const start = at(h('div', 'gct-start'), A);
    const mv = MOVER[s.kind];
    this.mover = h('div', 'gct-mover', h('span', '', ...(mv ? [icon(mv)] : [])));
    if (m.calm) this.mover.hidden = true;

    const stage = h('div', 'gct-stage', this.base, h('div', 'gct-shade'), h('div', 'gct-glow'), this.over, legs, dots, start, this.end, tags, this.mover);
    stage.style.transformOrigin = `${B[0].toFixed(0)}px ${B[1].toFixed(0)}px`;
    (stage.children[2] as HTMLElement).style.background = `radial-gradient(${26 * u}px circle at ${B[0]}px ${B[1]}px, color-mix(in srgb, ${this.tint} 24%, transparent), transparent)`;
    if (!m.calm) {
      this.g.play(stage, [{ transform: 'scale(1.07)' }, { transform: 'scale(1)' }], 9, 0, 'cubic-bezier(0.15, 0.7, 0.3, 1)');
    }

    const foot = h('div', 'gct-foot', this.meter.el);
    this.el.append(h('div', 'gct-body', stage, h('div', 'gct-scrim'), col, foot));
    host.hidden = hidden;

    this.paint(m.stepped ? Infinity : 10);
    if (delay > 0) this.g.reveal(this.el, delay, 0.35);
    this.start(pace, 0);
  }

  private toScreen([x, z]: readonly number[]): Pt { return [x * this.view.k + this.view.ox, z * this.view.k + this.view.oy]; }

  paint(budget: number) {
    if (this.painted) return;
    const g = this.base.getContext('2d', { alpha: false });
    if (!g) { this.painted = true; return; }
    const { W, H, dpr } = this, k = this.view.k * dpr, cx = (W / 2 - this.view.ox) / this.view.k, cz = (H / 2 - this.view.oy) / this.view.k;
    g.setTransform(1, 0, 0, 1, (W * dpr) / 2, (H * dpr) / 2);
    this.painted = this.app.atlas.draw(g, cx, cz, (W * dpr) / 2, (H * dpr) / 2, k, budget === Infinity ? Infinity : budget / 1.25);
    g.setTransform(1, 0, 0, 1, 0, 0);
    surround(g, this.app.atlas.bounds, [this.view.ox * dpr, this.view.oy * dpr], k, W * dpr, H * dpr, MAP.void);
  }

  private paintOver(taken: Rect[], L: ReturnType<typeof layout>) {
    const g = this.over.getContext('2d');
    if (!g) return;
    const { k, ox, oy } = this.view, u = L.u / 16;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.lineJoin = g.lineCap = 'round';
    if (this.s.outline?.[0]?.length) {
      g.save();
      g.transform(k, 0, 0, k, ox, oy);
      const p = polyPath(this.s.outline);
      g.fillStyle = this.tint; g.globalAlpha = 0.16; g.fill(p);
      g.globalAlpha = 0.7; g.strokeStyle = this.tint; g.lineWidth = 1.6 / k; g.stroke(p);
      g.restore();
    }
    this.labels(g, taken, L);
    const line = () => { g.beginPath(); this.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); };
    line();
    g.strokeStyle = this.tint; g.globalAlpha = 0.16; g.lineWidth = 18 * u; g.stroke();
    g.globalAlpha = 1; g.strokeStyle = 'rgba(5, 8, 14, 0.92)'; g.lineWidth = 10 * u; g.stroke();
    if (this.m.calm) { g.strokeStyle = this.tint; g.lineWidth = 6 * u; g.stroke(); }
    else {
      g.strokeStyle = this.tint; g.globalAlpha = 0.38; g.lineWidth = 5 * u;
      if (this.s.direct) g.setLineDash([4 * u, 10 * u]);
      g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    }
    if (!L.tall) north(g, this.W - L.side - this.W * 0.03, L.side * 0.9 + this.H * 0.04, u * 1.1);
  }

  private labels(g: CanvasRenderingContext2D, taken: Rect[], L: ReturnType<typeof layout>) {
    const { W, H } = this, P = this.app.places, u = L.u / 16, k = this.view.k;
    const left = L.tall ? 10 : L.col.x + L.col.w, bottom = L.tall ? H * 0.5 : H - L.foot;
    const cum = this.cum, total = cum[cum.length - 1], keep: Rect[] = [];
    for (let i = 0; i <= 30; i++) { const [x, y] = pointAt(this.pts, cum, (total * i) / 30); keep.push({ x: x - 12, y: y - 12, w: 24, h: 24 }); }
    const room = (r: Rect) => r.x > left && r.y > 12 && r.x + r.w < W - 12 && r.y + r.h < bottom && !taken.some((t) => overlaps(t, r)) && !keep.some((t) => overlaps(t, r));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const put = (s: string, x: number, y: number, font: string, size: number, fill: string, spacing = '0px') => {
      g.font = font; g.letterSpacing = spacing;
      const w = g.measureText(s).width, r = { x: x - w / 2 - 10, y: y - size, w: w + 20, h: size * 2 };
      if (!room(r)) return false;
      taken.push(r);
      g.lineWidth = 3.5; g.strokeStyle = 'rgba(7, 11, 19, 0.8)'; g.strokeText(s, x, y);
      g.fillStyle = fill; g.fillText(s, x, y);
      g.letterSpacing = '0px';
      return true;
    };
    let n = 0;
    const own = [this.s.title, this.s.place, this.s.fromName].map((q) => (q ?? '').toLowerCase());
    if (k > 0.7) for (const a of [...P.streets].sort((p, q) => q.rank - p.rank)) {
      if (n > 4) break;
      if (a.rank < 3 || Math.abs(Math.sin(a.angle)) > 0.2) continue;
      const [x, y] = this.toScreen(a.at);
      if (x < left || x > W || y < 0 || y > H || a.run * k < 80 * u) continue;
      if (put(a.name, x, y, `600 ${12 * u}px ${FONT}`, 12 * u, 'rgba(190, 204, 226, 0.7)')) n++;
    }
    n = 0;
    for (const l of P.labels) {
      if (n > 5) break;
      const [x, y] = this.toScreen(l.at);
      if (x < left || x > W || y < 0 || y > H || (!l.region && l.weight < 8) || own.includes(l.name.toLowerCase())) continue;
      const ok = l.region ? put(l.name.toUpperCase(), x, y, `700 ${16 * u}px ${DISPLAY}`, 16 * u, 'rgba(205, 218, 238, 0.6)', `${4 * u}px`)
        : put(l.short || l.name, x, y, `600 ${13 * u}px ${FONT}`, 13 * u, 'rgba(214, 222, 236, 0.72)');
      if (ok) n++;
    }
  }

  private column(box: HTMLElement, col: HTMLElement, title: string, aside: string, stops: { name: string; f: number }[], L: ReturnType<typeof layout>, delay: number) {
    const s = this.s;
    const add = (e: HTMLElement) => { col.append(e); return e; };
    const kicker = s.kicker ?? KICKER[s.kind];
    add(h('div', 'gct-kicker', s.line ? badge(s.line.short, s.line.color, s.line.text) : h('i'), text('span', '', kicker)));
    const heading = add(text('div', 'gct-title', title));
    let size = title.length > 34 ? 3.4 : title.length > 18 ? 4.3 : L.tall ? 4 : 5.2;
    heading.style.fontSize = `${size}em`;
    while (size > 2.6 && heading.offsetHeight > size * L.u * 2.3) heading.style.fontSize = `${(size -= 0.4)}em`;
    const detail = [aside, s.detail].filter(Boolean).join(' · ');
    if (detail) add(text('div', 'gct-detail', detail));

    const facts: [string, string][] = [];
    if (s.kind === 'bus') facts.push([String(stops.length + 1), stops.length ? 'Stops' : 'Stop']);
    if (s.metres >= 20 && s.kind !== 'wait') facts.push([this.app.fmtDist(s.metres), 'Distance']);
    if (s.minutes) facts.push([`${Math.max(1, Math.round(s.minutes))} min`, s.kind === 'wait' ? 'Waited' : 'Ride']);
    if (s.arrives !== undefined && Number.isFinite(s.arrives) && facts.length < (L.tall ? 3 : 4)) facts.push([clock(s.arrives), s.still ? 'Local time' : s.kind === 'wait' || s.kind === 'recover' ? 'Time' : 'Arrival']);
    if (facts.length) add(h('div', 'gct-facts', ...facts.map(([v, l]) => h('div', '', text('b', '', v), text('span', '', l)))));

    if (!L.tall) {
      const room = box.clientHeight - col.offsetHeight - 1.9 * L.u, spare = Math.floor(room / (2.1 * L.u)) - 2;
      let list: HTMLElement | null = null;
      if (spare >= (stops.length ? 1 : 0)) {
        list = h('div', 'gct-stops');
        const row = (name: string, f: number, cls = '') => {
          const lit = h('i');
          list!.append(h('div', `gct-stop ${cls}`, h('span', 'gct-node', lit), text('span', 'gct-name', name)));
          this.marks.push({ el: lit, f });
        };
        row(splitTitle(s.fromName || (s.kind === 'wait' ? 'Bus on its way' : 'Here'))[0], -1, 'first');
        for (const i of pick(stops.length, Math.min(4, spare))) row(splitTitle(stops[i].name)[0], Math.max(0.001, stops[i].f));
        row(splitTitle(s.place || title)[0], 0.995, 'last');
        add(list);
      }
      if (s.note && (!stops.length || spare > stops.length + 5)) {
        const note = add(h('div', 'gct-note', text('div', 'gct-note-k', s.note.kicker), s.note.title ? text('div', 'gct-note-t', s.note.title) : null, text('p', '', s.note.text)));
        if (col.offsetHeight > box.clientHeight && list && !stops.length) list.remove();
        if (col.offsetHeight > box.clientHeight) { note.remove(); if (list) add(list); }
      }
    }
    [...col.children].forEach((e, i) => this.g.rise(e, delay + 0.06 + i * 0.05, -22, 0));
  }

  private start(pace: Pace, f0: number) {
    this.run.stop();
    this.run = this.m.group();
    this.pace = pace;
    const total = this.cum[this.cum.length - 1];
    for (const mk of this.marks) if (this.m.calm || mk.f <= f0) mk.el.style.opacity = '1';
    if (this.m.calm) return;

    const ts = new Set<number>([0, pace.length]);
    for (let i = 1; i < 48; i++) ts.add((Math.min(pace.length, 3) * i) / 48);
    for (let t = 3; t < pace.length; t += 1.5) ts.add(t);
    for (const c of this.cum) ts.add(pace.when(c / total));
    const frames: Keyframe[] = [...ts].filter((t) => t >= 0 && t <= pace.length).sort((a, b) => a - b).map((t) => {
      const [x, y] = pointAt(this.pts, this.cum, pace.at(t) * total);
      return { offset: t / pace.length, transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` };
    });
    this.run.play(this.mover, frames, pace.length);

    const end = pace.at(pace.length);
    for (const l of this.legs) {
      l.el.style.transform = 'scaleX(0)';
      if (l.b <= f0) { l.el.style.transform = 'scaleX(1)'; continue; }
      if (l.a >= end) continue;
      const a = Math.max(l.a, f0), b = Math.min(l.b, end), t0 = pace.when(a), t1 = Math.min(pace.length, pace.when(b));
      const k = (f: number) => `scaleX(${((f - l.a) / (l.b - l.a)).toFixed(3)})`;
      this.run.play(l.el, [{ transform: k(a) }, { transform: k(b) }], Math.max(0.01, t1 - t0), t0);
    }
    for (const mk of this.marks) if (mk.f > f0) this.run.reveal(mk.el, mk.f > end ? pace.length * 4 : pace.when(mk.f), 0.18);
  }

  get progress() { return this.m.calm ? 1 : this.pace.at(this.run.age); }

  arrive(sec: number) {
    if (this.arrived) return;
    this.arrived = true;
    const f0 = this.progress;
    if (!this.m.calm && f0 < 0.999) this.start(finish(f0, sec), f0); else sec = 0;
    this.meter.done(this.s.done || DONE[this.s.kind]);
    this.el.classList.add('arrived');
    if (!this.m.calm) {
      this.g.play(this.end.children[1], [{ transform: 'scale(0.8)', opacity: 0, offset: 0 }, { transform: 'scale(0.8)', opacity: 0, offset: sec / (sec + 0.7) }, { transform: 'scale(1)', opacity: 1, offset: (sec + 0.02) / (sec + 0.7) }, { transform: 'scale(3.4)', opacity: 0, offset: 1 }], sec + 0.7);
      this.g.play(this.mover, [{ opacity: 1 }, { opacity: 0 }], 0.15, Math.max(0, sec - 0.08));
    }
  }

  dispose() {
    this.run.stop(); this.g.stop();
    this.el.remove();
    this.base.width = this.base.height = this.over.width = this.over.height = 0;
  }
}
