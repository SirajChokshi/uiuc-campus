import { fightsAllowed, noOffer } from '../peaceful-fight/block.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../police/api.ts';
import { cap, device, h, reachable, say } from '../../hud/dom.ts';
import { grabEcho, watchGrab } from '../entry-after/grab.ts';
import { hintFor } from '../entry-after/hints.ts';
import { cueLayer, type Box, type CueLayer } from './layer.ts';

export interface Notice {
  title: string;
  hint?: string;
  key?: 'jump' | 'sprint' | 'attack' | 'interact';
  tone?: 'danger' | 'chance' | 'plain';
  seconds?: number;
  fill?: () => number;
  while?: () => boolean;
  id?: string;
  steps?: () => readonly [number, number];
}

const MOST = 2;
const rank = (n: Notice) => (n.while && n.seconds === undefined ? 2 : 0) + (n.tone && n.tone !== 'plain' ? 1 : 0);

export interface Up { n: Notice; id: string; age: number; life: number; view: Drawn | null }
export interface Drawn { size(): [number, number]; move(x: number, y: number, alpha: number): void; set(fill: number, steps?: readonly [number, number]): void; drop(): void }

export class Board {
  up: Up[] = [];
  private L: CueLayer;
  private make: (n: Notice) => Drawn;
  private box: Box = { x: 0, y: 0, w: 0, h: 0 };
  eyes: () => boolean = () => false;
  constructor(L: CueLayer, make: (n: Notice) => Drawn) { this.L = L; this.make = make; }

  add(n: Notice) {
    const id = n.id ?? n.title, u: Up = { n, id, age: 0, life: n.seconds ?? (n.while ? Infinity : 2.5), view: null };
    const i = this.up.findIndex((o) => o.id === id);
    if (i >= 0) { this.up[i].view?.drop(); this.up[i] = u; }
    else {
      this.up.push(u);
      if (this.up.length > MOST) {
        let worst = 0;
        for (let k = 1; k < this.up.length; k++) { const a = this.up[k], b = this.up[worst]; if (rank(a.n) < rank(b.n) || (rank(a.n) === rank(b.n) && a.age > b.age)) worst = k; }
        this.take(this.up[worst]);
      }
    }
    return () => this.take(u);
  }

  private take(u: Up) {
    const i = this.up.indexOf(u);
    if (i < 0) return;
    this.up.splice(i, 1); u.view?.drop(); u.view = null;
  }

  clear() { for (const u of this.up) u.view?.drop(); this.up.length = 0; }

  frame(dt: number) {
    if (!this.up.length) return;
    for (let i = this.up.length - 1; i >= 0; i--) {
      const u = this.up[i];
      u.age += dt;
      if (u.age >= u.life || (u.n.while && !u.n.while())) this.take(u);
    }
    if (!this.up.length) return;
    const L = this.L, b = this.box;
    L.refresh(dt);
    let y = L.h * (this.eyes() ? 0.8 : 0.82);
    for (let i = this.up.length - 1; i >= 0; i--) {
      const u = this.up[i], v = (u.view ??= this.make(u.n));
      v.set(u.n.fill ? Math.min(1, Math.max(0, u.n.fill() || 0)) : -1, u.n.steps?.());
      const [w, ht] = v.size();
      b.x = (L.w - w) / 2; b.y = Math.max(0, y - ht); b.w = w; b.h = ht;
      const at = L.place(`notice:${u.id}`, b);
      L.claim(at);
      v.move(Math.round(at.x), Math.round(at.y), Math.min(1, 0.4 + u.age / 0.2, (u.life - u.age) / 0.25));
      y = at.y - L.em * 0.6;
    }
  }
}

const CSS = `
.fr-notice{--c:#e8edf5;position:absolute;left:0;top:0;box-sizing:border-box;min-width:14em;max-width:min(30em,80vw);padding:.3em 1.2em .45em;border-top:.2em solid var(--c);border-radius:.25em;background:rgba(9,12,19,.86);box-shadow:0 2px 10px rgba(0,0,0,.45);color:#fff;text-align:center;font-family:var(--sans,system-ui,sans-serif);pointer-events:none;will-change:transform}
.fr-notice.danger{--c:#ff5a66;background:rgba(58,8,16,.9)}
.fr-notice.chance{--c:#5fe0a0;background:rgba(6,44,30,.9)}
.fr-notice>b{display:block;font:italic 800 1.5em/1.05 var(--display,"Arial Narrow",system-ui,sans-serif);letter-spacing:.03em;text-transform:uppercase;color:var(--c)}
.fr-notice.danger>b{color:#fff}
.fr-notice>div{display:flex;align-items:center;justify-content:center;gap:.5em;margin-top:.2em;font-size:1.05em;font-weight:700;line-height:1.2}
.fr-notice>div:empty{display:none}
.fr-notice kbd{display:inline-grid;place-items:center;min-width:1.7em;height:1.7em;padding:0 .4em;box-sizing:border-box;border-radius:.25em;background:#f4f6f9;color:#11151c;font:700 .9em/1 var(--sans,system-ui,sans-serif);flex:none}
.fr-notice>p{display:flex;justify-content:center;gap:.35em;margin:.4em 0 0}
.fr-notice>p i{width:.9em;height:.9em;border-radius:50%;box-shadow:inset 0 0 0 .15em var(--c)}
.fr-notice>p i.on{background:var(--c)}
.fr-notice>u{display:block;position:relative;height:.3em;margin-top:.35em;background:rgba(255,255,255,.2)}
.fr-notice>u i{position:absolute;inset:0;background:var(--c);transform-origin:0 50%}
.gc-open .fr-notice,.gc-arriving .fr-notice{visibility:hidden}
`;
let styled = false;

function drawn(root: HTMLElement, n: Notice): Drawn {
  if (!styled) { styled = true; const s = document.createElement('style'); s.textContent = CSS; document.head.append(s); }
  const row = h('div'), bar = h('i'), e = h('div', `fr-notice ${n.tone ?? 'plain'}`, h('b', '', n.title), row);
  e.setAttribute('role', 'status');
  const pips = n.steps ? h('p') : null;
  if (pips) e.append(pips);
  if (n.fill) e.append(h('u', '', bar));
  root.append(e);
  let dev = '', size: [number, number] = [0, 0], x = NaN, y = NaN, a = -1, f = -1, made = -1;
  return {
    size() {
      const d = `${device.pad}${device.layout}`;
      if (d !== dev || !size[0]) {
        dev = d; row.replaceChildren();
        if (n.key && reachable(n.key)) row.append(cap(n.key));
        if (n.hint) row.append(h('span', '', say(n.hint)));
        size = [e.offsetWidth, e.offsetHeight];
      }
      return size;
    },
    move(nx, ny, alpha) {
      if (nx !== x || ny !== y) { x = nx; y = ny; e.style.transform = `translate(${x}px,${y}px)`; }
      const k = Math.round(Math.max(0, alpha) * 20) / 20;
      if (k !== a) { a = k; e.style.opacity = String(k); }
    },
    set(fill, steps) {
      if (fill >= 0) { const k = Math.round(fill * 100) / 100; if (k !== f) { f = k; bar.style.transform = `scaleX(${k})`; } }
      if (pips && steps) {
        if (pips.childElementCount !== steps[1]) { pips.replaceChildren(...Array.from({ length: steps[1] }, () => h('i'))); made = -1; dev = ''; }
        if (steps[0] !== made) { made = steps[0]; for (let i = 0; i < steps[1]; i++) pips.children[i].classList.toggle('on', i < made); }
      }
    },
    drop() { e.remove(); },
  };
}

const boards = new WeakMap<object, Board>();

export function fightNotice(ctx: Ctx, n: Notice): () => void { if (!fightsAllowed()) return noOffer();
  const B = boards.get(ctx);
  if (B) return B.add(n);
  ctx.services.hud?.toast(n.hint ? `${n.title} ${n.hint}` : n.title, n.seconds ?? 2.5);
  return () => {};
}

interface Watched { draw?(dt: number): void; readonly hostile?: readonly { readonly body?: { officer?: boolean } }[]; readonly target?: unknown; teach?: (label?: string, always?: boolean) => void; taught?: number; usedDodge?: boolean }

export function install(ctx: Ctx, B: Board, melee: Watched) {
  boards.set(ctx, B);
  const clear = () => B.clear();
  ctx.events.on('player:died', clear);
  ctx.events.on('player:teleport', clear);
  ctx.events.on('police:busted', clear);
  if (typeof melee.teach === 'function' && !Object.hasOwn(melee, 'teach')) {
    melee.teach = (label = 'Dodge (hold to block)', always = false) => {
      if (!always) melee.taught = (melee.taught ?? 0) + 1;
      B.add({ id: 'teach', title: label, key: 'jump', tone: always ? 'danger' : 'plain', seconds: always ? 3 : 7, while: () => !!melee.target && (always || !melee.usedDodge) });
    };
  }
  const grab = watchGrab(ctx, melee, (n) => B.add(n));
  let tapped: object | undefined;
  const tap = () => {
    const hud = ctx.services.hud;
    if (!hud || hud === tapped || typeof hud.toast !== 'function') return;
    tapped = hud;
    const toast = hud.toast.bind(hud);
    hud.toast = (t, s) => {
      if (typeof t === 'string') {
        if (grabEcho(t)) return;
        const n = hintFor(t, s);
        if (n) { B.add(n); return; }
      }
      toast(t, s);
    };
  };
  tap();
  const draw = melee.draw?.bind(melee);
  if (draw) melee.draw = (dt: number) => {
    tap();
    if (grab) grab();
    if (B.up.length && dt > 0) B.frame(dt);
    draw(dt);
  };
}

export function watchNotices(ctx: Ctx, melee: object) {
  if (typeof document === 'undefined' || !ctx.ui?.append || !ctx.events?.on || boards.has(ctx)) return;
  const L = cueLayer(ctx);
  if (!L) return;
  const B = new Board(L, (n) => drawn(L.root, n));
  B.eyes = () => !!ctx.services.player?.firstPerson;
  install(ctx, B, melee as Watched);
}
