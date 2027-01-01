import { fill, now } from '../../../core/keys/prompt.ts';
import type { Context } from '../../../core/keys/scheme.ts';
import type { Page } from '../../../core/keys/wheel.ts';
import { color, h, kbd, padCap, say, set, show, text } from '../dom.ts';
import { middleOf, turn, wrap } from './aim.ts';
import { flipName, hints, shortcut } from './commands.ts';
import { glyph } from './icons.ts';
import type { Model, Sheet } from './model.ts';
import { dressRing } from '../peaceful-wheel/look.ts';

const NS = 'http://www.w3.org/2000/svg';
const TAU = Math.PI * 2;
const HALF = 300, OUT = 262, IN = 142, HUB = 128, GAP = 2.5, LIFT = 8;
const OPEN_FOR = 0.16, CLOSE_FOR = 0.12, FLIP_FOR = 0.18, SHAKE_FOR = 0.3;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: Element[]) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  e.append(...kids);
  return e;
}
const f1 = (v: number) => v.toFixed(1);
const pt = (r: number, a: number) => `${f1(Math.sin(a) * r)} ${f1(-Math.cos(a) * r)}`;

function arc(r: number, a0: number, a1: number) {
  if (a1 - a0 >= TAU - 1e-3) return `M${pt(r, 0)}A${r} ${r} 0 1 1 ${pt(r, Math.PI)}A${r} ${r} 0 1 1 ${pt(r, 0)}`;
  return `M${pt(r, a0)}A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(r, a1)}`;
}

function wedge(r0: number, r1: number, a0: number, a1: number, gap = GAP) {
  if (a1 - a0 >= TAU - 1e-3) return `${arc(r1, 0, TAU)}ZM${pt(r0, 0)}A${r0} ${r0} 0 1 0 ${pt(r0, Math.PI)}A${r0} ${r0} 0 1 0 ${pt(r0, 0)}Z`;
  const o = gap / r1, i = gap / r0, big = a1 - a0 - 2 * o > Math.PI ? 1 : 0;
  return `M${pt(r1, a0 + o)}A${r1} ${r1} 0 ${big} 1 ${pt(r1, a1 - o)}L${pt(r0, a1 - i)}A${r0} ${r0} 0 ${big} 0 ${pt(r0, a0 + i)}Z`;
}

const TITLES: Record<Context, string> = { foot: 'Actions', fight: 'Actions', skate: 'Skateboard', drive: 'Vehicle', ride: 'Passenger', game: 'Activity' };
const pageName = (p: Page, c: Context) => (p === 'radio' ? 'Radio' : p === 'pack' ? 'Backpack' : c === 'drive' ? 'Vehicle' : 'Actions');
const pageIcon = (p: Page, c: Context) => (p === 'radio' ? 'radio' : p === 'pack' ? 'pack' : c === 'drive' ? 'car' : c === 'skate' ? 'skate' : c === 'ride' ? 'bus' : 'compass');
const sheetName = (s: Sheet, c: Context) => `${pageName(s.page, c)}${s.parts > 1 ? ` ${s.part + 1}` : ''}`;

const words = (t: string | undefined) => (!t ? '' : say(fill(t)));

function icon(name: string, size: number, x = 0, y = 0) {
  const g = svg('g', { transform: `translate(${f1(x - size / 2)} ${f1(y - size / 2)}) scale(${(size / 24).toFixed(3)})`, class: 'gcw-glyph' }, svg('path', { d: glyph(name) }));
  return g;
}
const htmlIcon = (name: string) => svg('svg', { viewBox: '0 0 24 24', class: 'gc-icon', 'aria-hidden': 'true' }, svg('path', { d: glyph(name) }));

interface Cell { g: SVGGElement; body: SVGGElement; mid: number; lift: number; sig: string }

const ease = (t: number) => 1 - (1 - t) ** 3;
const approach = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-rate * dt));

export class View {
  readonly el = h('div', 'gcw');
  private veil = h('div', 'gcw-veil');
  private stage = h('div', 'gcw-stage');
  private ring = svg('g');
  private defs = svg('defs');
  private needle = svg('g', { class: 'gcw-needle' });
  private needleArc = svg('path');
  private tabs = h('div', 'gcw-tabs');
  private foot = h('div', 'gcw-foot');
  private eyebrow = h('div', 'gcw-eyebrow');
  private title = h('div', 'gcw-title');
  private detail = h('div', 'gcw-detail');
  private extra = h('div', 'gcw-extra');
  private hub = h('div', 'gcw-hub', this.eyebrow, this.title, this.detail, this.extra);
  private cells: Cell[] = [];
  private shape = '';
  private tabSig = '';
  private hubSig = '';
  private footSig = '';
  private shown = 0;
  private flipped = 1;
  private shake = 0;
  private facing = 0;
  private glow = 0;
  private lit = -1;

  constructor(root: HTMLElement) {
    const back = svg('radialGradient', { id: 'gcw-hubfill', cx: 0, cy: 0, r: HUB, gradientUnits: 'userSpaceOnUse' },
      svg('stop', { offset: '0', 'stop-color': '#16203a' }), svg('stop', { offset: '1', 'stop-color': '#0a0f1b' }));
    const face = svg('radialGradient', { id: 'gcw-face', cx: 0, cy: 0, r: OUT, gradientUnits: 'userSpaceOnUse' },
      svg('stop', { offset: (IN / OUT).toFixed(3), 'stop-color': '#0b111e', 'stop-opacity': 0.9 }), svg('stop', { offset: '1', 'stop-color': '#18223a', 'stop-opacity': 0.86 }));
    this.needle.append(this.needleArc);
    const art = svg('svg', { viewBox: `${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}`, class: 'gcw-art', 'aria-hidden': 'true' },
      svg('defs', {}, back, face), this.defs,
      svg('circle', { r: OUT + 16, class: 'gcw-halo' }),
      this.ring,
      svg('circle', { r: HUB, class: 'gcw-disc' }),
      this.needle);
    this.stage.append(this.tabs, h('div', 'gcw-dial', art, this.hub), this.foot);
    this.el.append(this.veil, this.stage);
    this.el.setAttribute('role', 'menu');
    this.el.setAttribute('aria-label', 'Action wheel');
    this.hub.setAttribute('aria-live', 'polite');
    this.el.hidden = true;
    root.append(this.el);
  }

  get busy() { return !this.el.hidden; }

  opened() {
    this.el.hidden = false;
    this.el.classList.remove('gcw-leaving');
    this.shape = this.tabSig = this.hubSig = this.footSig = '';
    this.flipped = 1; this.shake = 0; this.glow = 0; this.lit = -1;
    this.paint();
  }
  closed(now = false) {
    this.el.classList.add('gcw-leaving');
    if (now) { this.shown = 0; this.el.hidden = true; }
  }
  turned() { this.flipped = 0; this.glow = 0; this.lit = -1; }
  refused() { this.shake = SHAKE_FOR; }

  locate(x: number, y: number): [number, number] {
    const r = this.stage.children[1].getBoundingClientRect(), k = (r.width / 2) * ((IN + OUT) / 2 / HALF) || 1;
    return [(x - r.left - r.width / 2) / k, (y - r.top - r.height / 2) / k];
  }
  tabAt(x: number, y: number) {
    const t = [...this.tabs.querySelectorAll<HTMLElement>('.gcw-tab')];
    return t.findIndex((e) => { const r = e.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
  }

  private build(m: Model) {
    const list = m.slices, n = list.length, w = TAU / n, radio = m.sheet.page === 'radio';
    this.ring.replaceChildren(); this.defs.replaceChildren();
    this.el.dataset.page = m.sheet.page;
    const most = n > 8 ? 11 : 13;
    this.cells = list.map((s, i) => {
      const mid = middleOf(i, n), a0 = mid - w / 2, a1 = mid + w / 2, c = color(s.color, '#ff6a1f');
      const id = `gcw-lit${i}`;
      this.defs.append(svg('radialGradient', { id, cx: 0, cy: 0, r: OUT, gradientUnits: 'userSpaceOnUse' },
        svg('stop', { offset: (IN / OUT).toFixed(3), 'stop-color': c, 'stop-opacity': 0.62 }), svg('stop', { offset: '1', 'stop-color': c, 'stop-opacity': 0.26 })));
      const d = wedge(IN, OUT, a0, a1), r = (IN + OUT) / 2 + 2;
      const lines = wrap(words(s.short || s.label), most);
      const size = n > 8 ? 40 : 44, top = lines.length > 1 ? -20 : -14;
      const label = svg('text', { class: 'gcw-label', y: top + size / 2 + 24, 'text-anchor': 'middle' });
      lines.forEach((l, k) => { const t = svg('tspan', { x: 0, dy: k ? 19 : 0 }); t.textContent = l; label.append(t); });
      const face = svg('g', { transform: `translate(${f1(Math.sin(mid) * r)} ${f1(-Math.cos(mid) * r)})` }, icon(s.icon, size, 0, top), label);
      if (s.badge) {
        if (radio) { const t = svg('text', { class: 'gcw-freq', y: top + size / 2 + 24 + 19 * lines.length + 1, 'text-anchor': 'middle' }); t.textContent = s.badge; face.append(t); face.setAttribute('transform', `translate(${f1(Math.sin(mid) * r)} ${f1(-Math.cos(mid) * r - 8)})`); }
        else {
          const bw = 14 + s.badge.length * 9, bx = size / 2 + 8, by = top - size / 2 + 1;
          const t = svg('text', { x: bx, y: by + 5.5, 'text-anchor': 'middle' }); t.textContent = s.badge;
          face.append(svg('g', { class: 'gcw-badge' }, svg('rect', { x: bx - bw / 2, y: by - 11, width: bw, height: 22, rx: 11 }), t));
        }
      }
      if (s.on && radio && s.id !== 'station:off') {
        const bars = svg('g', { class: 'gcw-eq', transform: `translate(${size / 2 + 4} ${top - size / 2 + 12})` });
        for (let k = 0; k < 3; k++) bars.append(svg('rect', { x: k * 6, y: -14, width: 4, height: 14, rx: 1 }));
        face.append(bars);
      }
      const edge = n > 1 ? (GAP + 6) / (OUT - 4) : 0;
      const body = svg('g', {},
        svg('path', { d, class: 'gcw-face', 'fill-rule': 'evenodd' }),
        svg('path', { d, class: 'gcw-fill', fill: `url(#${id})`, 'fill-rule': 'evenodd' }),
        svg('path', { d: arc(OUT - 3, a0 + edge, a1 - edge), class: 'gcw-edge' }),
        svg('path', { d: arc(IN + 3, a0 + edge * 1.8, a1 - edge * 1.8), class: 'gcw-mark' }),
        face);
      const g = svg('g', { class: 'gcw-cell', 'data-id': s.id }, body);
      g.style.setProperty('--c', c);
      this.ring.append(g);
      return { g, body, mid, lift: 0, sig: '' };
    });
    dressRing(this.el, this.ring, n);
    const span = Math.min(w * 0.3, 0.36);
    this.needleArc.setAttribute('d', arc(HUB - 7, -span, span));
  }

  draw(m: Model, dt: number, pad: boolean) {
    const to = m.open ? 1 : 0;
    if (this.shown !== to) {
      this.shown = m.open ? Math.min(1, this.shown + dt / OPEN_FOR) : Math.max(0, this.shown - dt / CLOSE_FOR);
      this.paint();
      if (!this.shown && !m.open) { this.el.hidden = true; return; }
    }
    if (!m.open || !m.sheet) return;

    const shape = `${m.index}|${m.sheet.page}|${m.slices.map((s) => `${s.id}/${s.short ?? s.label}/${s.icon}/${s.color}/${s.badge}/${s.on ? 1 : 0}`).join('|')}`;
    if (shape !== this.shape) {
      const keep = this.cells.map((c) => c.lift);
      this.shape = shape; this.build(m);
      if (keep.length === this.cells.length && this.flipped > 0) this.cells.forEach((c, i) => { c.lift = keep[i]; this.place(c); });
    }
    m.slices.forEach((s, i) => {
      const c = this.cells[i], sel = i === m.aim.at, sure = sel && m.sure === s.id;
      const sig = `${sel}${!!s.off}${!!s.on}${sure}`;
      if (sig !== c.sig) {
        c.sig = sig;
        c.g.setAttribute('class', `gcw-cell${sel ? ' sel' : ''}${s.off ? ' off' : ''}${s.on ? ' on' : ''}${sure ? ' sure' : ''}`);
      }
      const want = sel ? 1 : 0;
      if (c.lift !== want) { c.lift = approach(c.lift, want, 28, dt); if (Math.abs(c.lift - want) < 0.01) c.lift = want; this.place(c); }
    });

    if (this.flipped < 1) {
      this.flipped = Math.min(1, this.flipped + dt / FLIP_FOR);
      const e = ease(this.flipped);
      this.ring.setAttribute('transform', this.flipped < 1 ? `rotate(${f1((1 - e) * -14)}) scale(${(0.94 + 0.06 * e).toFixed(3)})` : '');
      this.ring.style.opacity = this.flipped < 1 ? e.toFixed(2) : '';
    } else if (this.ring.style.opacity) { this.ring.removeAttribute('transform'); this.ring.style.opacity = ''; }

    const s = m.lit;
    if (s) {
      const mid = middleOf(m.aim.at, m.slices.length), aim = mid + turn(mid, m.aim.angle) * 0.5;
      this.facing = this.glow < 0.05 ? aim : this.facing + turn(this.facing, aim) * (1 - Math.exp(-30 * dt));
      if (this.lit !== m.aim.at) this.needle.style.color = s.off ? '#8b95a5' : color(s.color, '#ff6a1f');
    }
    this.lit = m.aim.at;
    this.glow = approach(this.glow, s ? 1 : 0, 24, dt);
    this.needle.setAttribute('transform', `rotate(${f1((this.facing * 180) / Math.PI)})`);
    this.needle.style.opacity = this.glow.toFixed(2);

    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      this.hub.style.translate = this.shake ? `${f1(Math.sin(this.shake * 70) * 7 * (this.shake / SHAKE_FOR))}px 0` : '';
    }

    this.drawTabs(m, pad);
    this.drawHub(m, pad);
    this.drawFoot(m, pad);
  }

  private place(c: Cell) {
    const k = c.lift * LIFT;
    c.body.setAttribute('transform', k ? `translate(${f1(Math.sin(c.mid) * k)} ${f1(-Math.cos(c.mid) * k)})` : '');
  }

  private paint() {
    const e = ease(this.shown);
    this.veil.style.opacity = e.toFixed(3);
    this.stage.style.opacity = e.toFixed(3);
    this.stage.style.scale = (0.9 + 0.1 * e).toFixed(4);
  }

  private drawTabs(m: Model, pad: boolean) {
    const many = m.sheets.length > 1, key = many ? flipName(m.inside, pad) : '';
    const sig = `${m.context}|${m.index}|${pad}|${key}|${m.sheets.map((s) => sheetName(s, m.context)).join()}`;
    if (sig === this.tabSig) return;
    this.tabSig = sig;
    show(this.tabs, many);
    if (!many) { this.tabs.replaceChildren(); return; }
    this.tabs.replaceChildren(...m.sheets.map((s, i) => h('span', `gcw-tab${i === m.index ? ' on' : ''}`, htmlIcon(pageIcon(s.page, m.context)), sheetName(s, m.context))), ...(key ? [pad ? padCap(key) : kbd(key)] : []));
  }

  private drawHub(m: Model, pad: boolean) {
    const s = m.lit, page = m.sheet.page, sure = !!s && m.sure === s.id;
    let eyebrow: string, title: string, detail: string, key = '';
    if (s) {
      eyebrow = sure ? 'Are you sure?' : s.off ? 'Unavailable' : s.on && page === 'radio' ? (s.id === 'station:off' ? 'Radio' : 'Now playing') : pageName(page, m.context);
      title = words(s.label);
      detail = words(sure ? s.confirm : s.off || s.detail);
      if (!sure && !s.off && s.act) key = shortcut(s.act, m.context, pad, now.offered);
    } else if (page === 'radio') {
      const now = m.slices.find((q) => q.on && q.id !== 'station:off');
      eyebrow = now ? 'Now playing' : 'Radio';
      title = now ? words(now.label) : 'Radio off';
      detail = now ? words(now.detail) : 'Choose a station';
    } else {
      eyebrow = page === 'actions' ? '' : TITLES[m.context];
      title = page === 'actions' ? TITLES[m.context] : pageName(page, m.context);
      detail = page === 'pack' ? 'Choose something to use' : 'Point to choose';
    }
    const tint = s ? (s.off ? '#8b95a5' : color(s.color, '#ff6a1f')) : '';
    const sig = [eyebrow, title, detail, key, tint, sure, pad].join('|');
    if (sig === this.hubSig) return;
    this.hubSig = sig;
    set(this.eyebrow, eyebrow); show(this.eyebrow, !!eyebrow);
    set(this.title, title);
    this.title.classList.toggle('long', title.length > 14);
    set(this.detail, detail); show(this.detail, !!detail);
    this.hub.classList.toggle('off', !!s?.off);
    this.hub.classList.toggle('sure', sure);
    this.hub.style.setProperty('--c', tint || 'var(--accent-2)');
    const cap = (k: string) => (pad ? padCap(k) : kbd(k));
    if (sure) this.extra.replaceChildren(cap(hints(m.inside, pad, true, true)[1]?.caps[0] ?? ''), 'Confirm');
    else this.extra.replaceChildren(...(key ? [cap(key)] : []));
    show(this.extra, sure || !!key);
  }

  private drawFoot(m: Model, pad: boolean) {
    const list = hints(m.inside, pad, m.aim.at >= 0, !!m.sure), sig = `${pad}${JSON.stringify(list)}`;
    if (sig === this.footSig) return;
    this.footSig = sig;
    this.foot.replaceChildren(...list.map((q) => h('span', 'gcw-hint', q.before ? text('span', '', q.before) : null, ...q.caps.map((k) => (pad ? padCap(k) : kbd(k))), text('span', '', q.label))));
  }
}
