import { PAD } from '../../../core/keys/scheme.ts';
import { h, padCap, text } from '../dom.ts';
import type { Callout, Spot } from './model.ts';

const NS = 'http://www.w3.org/2000/svg';
const W = 440, H = 290;

type Pt = [number, number];
type Lead = [Spot | Spot[], Pt, ...Pt[]];

const LEFT: Lead[] = [
  [PAD.LT, [106, 16]],
  [PAD.LB, [80, 62]],
  ['LS', [97, 106]],
  [PAD.L3, [108, 121]],
  [[PAD.Up, PAD.Left, PAD.Right, PAD.Down], [139, 172]],
];
const RIGHT: Lead[] = [
  [PAD.RT, [334, 16]],
  [PAD.RB, [360, 62]],
  [PAD.Y, [333, 84]],
  [PAD.X, [300, 105], [312, 99], [334, 99]],
  [PAD.B, [361, 114]],
  [PAD.A, [333, 144]],
  ['RS', [294, 170]],
  [PAD.R3, [281, 185], [298, 204]],
];
const TOP: Lead[] = [[PAD.View, [190, 103]], [PAD.Menu, [250, 103]]];

const FACE: [number, number, number, string, string][] = [[PAD.Y, 322, 85, 'Y', '#e8b323'], [PAD.X, 293, 114, 'X', '#4a8ff0'], [PAD.B, 351, 114, 'B', '#ec5a52'], [PAD.A, 322, 143, 'A', '#52bd58']];

const BODY = 'M220 64c-30 0-58-9-90-8-32 1-54 12-66 42-15 38-34 104-36 138-2 30 14 46 34 45 21-1 32-22 50-46 12-16 24-23 46-23h124c22 0 34 7 46 23 18 24 29 45 50 46 20 1 36-15 34-45-2-34-21-100-36-138-12-30-34-41-66-42-32-1-60 8-90 8z';
const mirror = `transform="translate(${W} 0) scale(-1 1)"`;
const part = (at: Spot, inner: string) => `<g class="ks-part" data-at="${at}">${inner}</g>`;
const both = (l: Spot, r: Spot, inner: string) => part(l, inner) + part(r, `<g ${mirror}>${inner}</g>`);

function drawing() {
  const arm = (b: number, rot: number) => part(b, `<path class="ks-key" transform="rotate(${rot} 166 170)" d="M158.5 162.5V146a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3v16.5L166 170z"/>`);
  const stick = (s: Spot, b: number, x: number, y: number) => `<circle class="ks-well" cx="${x}" cy="${y}" r="30"/>`
    + part(s, `<circle class="ks-key" cx="${x}" cy="${y}" r="22"/>`) + part(b, `<circle class="ks-key ks-nub" cx="${x}" cy="${y}" r="13"/>`);
  return `<svg class="ks-pad-art" viewBox="0 0 ${W} ${H}" aria-hidden="true">
<defs><linearGradient id="ks-shell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c3954"/><stop offset="1" stop-color="#141c2c"/></linearGradient></defs>
${both(PAD.LT, PAD.RT, '<path class="ks-key" d="M100 44l5-28c2-9 9-13 19-13h10c9 0 15 5 16 14l4 27z"/>')}
${both(PAD.LB, PAD.RB, '<path class="ks-key" d="M68 80c3-24 26-38 60-40l32-1c6 0 9 4 9 10v16z"/>')}
<path class="ks-shell" d="${BODY}"/>
<path class="ks-seam" d="M84 160c-12 34-24 66-28 92M356 160c12 34 24 66 28 92"/>
<circle class="ks-logo" cx="220" cy="90" r="10"/>
${part(PAD.View, '<circle class="ks-key" cx="190" cy="112" r="9"/><path class="ks-glyph" d="M186 113v-5h6M189 111h5v5h-5z"/>')}
${part(PAD.Menu, '<circle class="ks-key" cx="250" cy="112" r="9"/><path class="ks-glyph" d="M246 109h8M246 112h8M246 115h8"/>')}
${stick('LS', PAD.L3, 118, 112)}${stick('RS', PAD.R3, 272, 174)}
<circle class="ks-well" cx="166" cy="170" r="31"/>
${arm(PAD.Up, 0)}${arm(PAD.Right, 90)}${arm(PAD.Down, 180)}${arm(PAD.Left, 270)}
${FACE.map(([b, x, y, t, c]) => part(b, `<circle class="ks-key ks-face" style="--f:${c}" cx="${x}" cy="${y}" r="11"/><text x="${x}" y="${y + 4.5}" style="--f:${c}">${t}</text>`)).join('')}
</svg>`;
}

export function glyph(name: string): HTMLElement {
  const d = /^D-pad (.)$/.exec(name)?.[1];
  if (!d) return padCap(name);
  const e = h('kbd', 'gc-pad ks-dpad');
  e.dataset.b = name;
  e.setAttribute('aria-label', name);
  const on = { '↑': 0, '→': 1, '↓': 2, '←': 3 }[d] ?? 0;
  e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/><path class="on" transform="rotate(${on * 90} 12 12)" d="M8 0.5h8V10l-4 3-4-3z"/></svg>`;
  return e;
}

type Side = 'left' | 'right' | 'top';
interface Wire { line: SVGPathElement; dot: SVGCircleElement; path: Pt[]; side: Side; from: HTMLElement }
interface Placed { shared: boolean; el: HTMLElement; wire: Wire; art: Element | null }

export class Diagram {
  readonly el = h('div', 'ks-diagram');
  private art = h('div', 'ks-art');
  private lines = document.createElementNS(NS, 'svg');
  private placed: Placed[] = [];
  private wires: Wire[] = [];
  private watch: ResizeObserver | null = null;
  index = -1;

  constructor(callouts: readonly Callout[], pick: (i: number) => void) {
    this.art.innerHTML = drawing();
    this.lines.setAttribute('class', 'ks-lines');
    const known = new Set([...LEFT, ...RIGHT, ...TOP].flatMap(([s]) => s));
    const extra = callouts.filter((c) => !known.has(c.at)).map((c): Lead => [c.at, [220, 90]]);
    const fill = (side: Side, leads: Lead[]) => {
      const col = h('div', `ks-side ks-${side}`);
      col.setAttribute('role', 'list');
      for (const [spots, ...path] of leads) {
        const mine = [spots].flat().map((s) => callouts.find((x) => x.at === s)).filter((c): c is Callout => !!c);
        if (!mine.length) continue;
        const line = document.createElementNS(NS, 'path'), dot = document.createElementNS(NS, 'circle');
        dot.setAttribute('r', '2.6');
        const shared = mine.every((c) => c.shared);
        if (shared) { line.classList.add('shared'); dot.classList.add('shared'); }
        this.lines.append(line, dot);
        const group = Array.isArray(spots) ? h('div', 'ks-cluster') : null;
        if (group) col.append(group);
        const wire: Wire = { line, dot, path, side, from: group ?? col };
        this.wires.push(wire);
        for (const c of mine) {
          const i = this.placed.length;
          const el = h('div', `ks-call${c.shared ? ' shared' : ''}`, glyph(c.name), h('span', 'ks-call-text', text('span', 'ks-label', c.label), c.detail ? text('span', 'ks-detail', c.detail) : null));
          el.dataset.at = String(c.at);
          el.setAttribute('role', 'listitem');
          el.addEventListener('pointermove', (e) => { if (this.index !== i && (e.movementX || e.movementY)) pick(i); });
          const art = this.art.querySelector(`[data-at="${c.at}"]`);
          art?.classList.add('used');
          if (!group) wire.from = el;
          (group ?? col).append(el);
          this.placed.push({ shared: c.shared, el, wire, art });
        }
      }
      return col;
    };
    const left = fill('left', LEFT), top = fill('top', TOP), right = fill('right', [...RIGHT, ...extra]);
    this.el.append(left, h('div', 'ks-mid', top, this.art), right, this.lines);
    if (typeof ResizeObserver === 'function') { this.watch = new ResizeObserver(() => (this.el.isConnected ? this.draw() : this.dispose())); this.watch.observe(this.el); }
  }

  get first() { return Math.max(0, this.placed.findIndex((p) => !p.shared)); }

  dispose() { this.watch?.disconnect(); }

  select(i: number) {
    const mark = (on: boolean) => {
      const p = this.placed[this.index];
      if (!p) return;
      const { line, dot } = p.wire;
      for (const e of [p.el, line, dot, p.art]) e?.classList.toggle('sel', on);
      if (on) this.lines.append(line, dot);
    };
    mark(false);
    this.index = i;
    mark(true);
  }

  step(d: number) { const n = this.placed.length; return n ? (this.index < 0 ? this.first : (this.index + d + n) % n) : -1; }

  draw() {
    const box = this.el.getBoundingClientRect(), svg = this.art.firstElementChild;
    if (!box.width || !svg || !this.el.offsetWidth) return;
    const k = box.width / this.el.offsetWidth, a = svg.getBoundingClientRect();
    const s = Math.min(a.width / W, a.height / H) / k;
    const ox = (a.left - box.left) / k + (a.width / k - W * s) / 2, oy = (a.top - box.top) / k + (a.height / k - H * s) / 2;
    this.lines.setAttribute('viewBox', `0 0 ${this.el.offsetWidth} ${this.el.offsetHeight}`);
    for (const p of this.wires) {
      const r = p.from.getBoundingClientRect(), L = (r.left - box.left) / k, T = (r.top - box.top) / k, w = r.width / k, ht = r.height / k;
      const pts = p.path.map(([x, y]): Pt => [ox + x * s, oy + y * s]);
      const [x1, y1] = pts[pts.length - 1];
      let lead: Pt[];
      if (p.side === 'top') {
        const x0 = Math.min(Math.max(x1, L + 12), L + w - 12), y0 = T + ht, mid = y0 + Math.max(6, (oy - y0) * 0.5);
        lead = [[x0, y0], [x0, mid], [x1, mid + Math.min(Math.abs(x1 - x0), 14)]];
      } else {
        const dir = p.side === 'left' ? 1 : -1, x0 = dir > 0 ? L + w : L, y0 = T + ht / 2;
        const gap = Math.max(0, (x1 - x0) * dir), slope = Math.min(Math.abs(y1 - y0), gap * 0.5);
        const edge = dir > 0 ? ox + 20 * s : ox + (W - 20) * s;
        const knee = Math.max(10, Math.min(gap - slope, (edge - x0) * dir - slope));
        lead = [[x0, y0], [x0 + dir * knee, y0], [x0 + dir * (knee + slope), y1]];
      }
      p.line.setAttribute('d', [...lead, ...pts.reverse()].map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(''));
      p.dot.setAttribute('cx', pts[pts.length - 1][0].toFixed(1)); p.dot.setAttribute('cy', pts[pts.length - 1][1].toFixed(1));
    }
  }
}
