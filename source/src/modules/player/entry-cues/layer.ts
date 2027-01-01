import type { Ctx } from '../../../core/types.ts';
import { Scanner } from './scan.ts';
import { EVERY, SOON, Steer } from './steer.ts';

export interface Box { x: number; y: number; w: number; h: number }

export interface CueLayer {
  readonly root: HTMLElement;
  readonly w: number; readonly h: number; readonly em: number;
  refresh(dt: number): void;
  place(key: string, b: Box): Box;
  claim(b: Box): void;
}

const ABOVE = 15;
const SHARED = ['gc-still', 'gc-using-pad', 'gc-open', 'gc-arriving'];

class Layer implements CueLayer {
  readonly root = document.createElement('div');
  w = 0; h = 0; em = 14;
  private steer = new Steer();
  private ui: HTMLElement; private ctx: Ctx;
  private host: HTMLElement;
  private hud: HTMLElement | null = null; private gc: HTMLElement | null = null; private fade: HTMLElement | null = null;
  private watch: MutationObserver | null = null;
  private scanner: Scanner | null = null;
  private wait = 0; private stamp = -1; private last = -1e9;
  private on = true;
  private changes: MutationObserver | null = null; private since = 0; private again = false;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.ui = ctx.ui;
    this.host = document.createElement('div');
    this.host.className = 'gc fr-host';
    this.host.style.cssText = `z-index:${ABOVE};pointer-events:none`;
    this.root.className = 'fr-layer';
    this.root.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;font-size:var(--hud-size,14px)';
    this.host.append(this.root);
    this.ui.append(this.host);
  }

  private find() {
    const hud = this.ui.querySelector<HTMLElement>('.gc-hud');
    if (hud === this.hud) return;
    this.watch?.disconnect();
    this.hud = hud; this.gc = hud?.parentElement ?? null;
    this.fade = this.gc?.querySelector<HTMLElement>(':scope > .gc-fade') ?? null;
    if (!hud || !this.gc) return;
    if (typeof MutationObserver !== 'undefined') {
      this.watch = new MutationObserver(() => this.follow());
      this.watch.observe(hud, { attributes: true, attributeFilter: ['hidden', 'style'] });
      this.watch.observe(this.gc, { attributes: true, attributeFilter: ['class', 'style', 'hidden'] });
      if (this.fade) this.watch.observe(this.fade, { attributes: true, attributeFilter: ['hidden', 'style'] });
    }
    this.follow();
  }

  private follow() {
    const hud = this.hud!, gc = this.gc!, f = this.fade, H = this.host;
    this.on = !hud.hidden && !gc.hidden && hud.style.display !== 'none' && hud.style.visibility !== 'hidden';
    H.style.display = this.on ? '' : 'none';
    const dark = f && !f.hidden ? +f.style.opacity || 0 : 0;
    H.style.opacity = dark > 0 ? (1 - dark).toFixed(3) : '';
    for (const c of SHARED) H.classList.toggle(c, gc.classList.contains(c));
    const k = gc.style.getPropertyValue('--scale');
    if (k !== H.style.getPropertyValue('--scale')) { H.style.setProperty('--scale', k || '1'); this.wait = 0; }
  }

  refresh(dt: number) {
    const now = this.ctx.time ?? performance.now() / 1000;
    if (now === this.stamp && this.w) return;
    this.stamp = now;
    if (now - this.last > 1) this.wait = 0;
    this.last = now;
    this.steer.frame(dt);
    this.since += dt;
    if ((this.wait -= dt) > 0 && this.w) return;
    this.wait = this.again ? EVERY * 0.6 : EVERY; this.again = false; this.since = 0;
    this.find(); this.listen();
    if (!this.host.isConnected) this.ui.append(this.host);
    if (!this.on) return;
    this.w = this.steer.w = this.root.clientWidth; this.h = this.steer.h = this.root.clientHeight;
    this.em = this.steer.em = parseFloat(getComputedStyle(this.root).fontSize) || 14;
    if (this.w) this.steer.covered = (this.scanner ??= new Scanner()).scan(this.ui, this.host, this.w, this.h);
  }
  private listen() {
    if (this.changes || typeof MutationObserver === 'undefined') return;
    this.changes = new MutationObserver((list) => {
      if ((this.ctx.time ?? 0) - this.last > 1) { this.changes?.disconnect(); this.changes = null; return; }
      for (const m of list) {
        if (this.host.contains(m.target)) continue;
        this.wait = Math.min(this.wait, Math.max(0, SOON - this.since)); this.again = true;
        return;
      }
    });
    this.changes.observe(this.ui, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
  }
  place(key: string, b: Box) { return this.steer.place(key, b); }
  claim(b: Box) { this.steer.claim(b); }
}

const layers = new WeakMap<object, Layer>();

export function cueLayer(ctx: Ctx): CueLayer | null {
  const ui = ctx.ui;
  if (typeof document === 'undefined' || !ui?.append || !ui.querySelector) return null;
  let L = layers.get(ctx);
  if (!L) layers.set(ctx, (L = new Layer(ctx)));
  return L;
}
