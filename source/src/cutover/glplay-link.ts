
import { showArriving, showLeaving } from '../core/hillclimb/gpuloss/glrecover-notice.ts';
import { keep, session, type Store } from '../core/hillclimb/gpuloss/glrecover-policy.ts';
import { chosenQuality } from '../core/quality.ts';
import { bootArt, bootRetry, bootScreen } from '../modules/hud/look/boot.ts';
import { capAfter, capOf, capped, forgive, guards, judgeGlLoss, lowerCap, spendGl, type Dual } from './glplay-policy.ts';

type Any = any;

interface Guard {
  leaving: boolean;
  reason: string;
  readonly watching: boolean;
  fallback(reason: string, force?: boolean): boolean;
  create(canvas: HTMLCanvasElement, antialias: boolean): Promise<Any>;
  leave(reason: string): void;
  next(): URL;
  giveUp(reason: string, why?: string): void;
  recover?(why: string, reason: string, e: unknown): void;
}

const ARRIVING = 'commons-campus.gl-arriving';
const START_MS = 25000;

interface Page { __m?: unknown; __dual?: Dual; game?: { ready?: boolean } }

export class Link {
  readonly on: boolean;
  readonly store: Store | null;
  readonly own: boolean;
  tier: string | undefined;
  private g: Guard;
  private liveAt: number | null = null;
  private why = '';

  constructor(g: Guard, params: URLSearchParams) {
    this.g = g;
    this.on = guards(params, !!(globalThis as Page).__m, (globalThis as Page).__dual);
    this.own = typeof g.recover === 'function';
    this.store = this.on ? session() : null;
    if (!this.on) return;
    let a: string | null = null;
    try { a = this.store?.getItem(ARRIVING) ?? null; this.store?.removeItem(ARRIVING); } catch {   }
    if (a) showArriving();
    const give = g.giveUp.bind(g), create = g.create.bind(g);
    g.giveUp = (reason, why = '') => {
      why ||= this.why;
      if (!this.own) lowerCap(this.store, capAfter(this.tier, reason, why), chosenQuality());
      give(reason, why);
    };
    g.create = async (canvas, antialias) => {
      const bound = !this.own && !params.has('webgl') && !!(navigator as Any).gpu;
      const t = bound ? setTimeout(() => g.fallback('init failed: Error: init timed out', true), START_MS) : undefined;
      let r: Any;
      try { r = await create(canvas, antialias); } finally { clearTimeout(t); }
      if (!g.watching && !this.own) this.watchGl(r);
      return r;
    };
  }

  get leaving() { return this.g.leaving; }

  fit<T extends string>(q: T, webgpu: boolean): T {
    const t = this.on && !this.own && !webgpu ? capped(q, capOf(this.store, chosenQuality())) : q;
    if (t !== q) console.info(`[gpu] ${t} quality on WebGL2 after an earlier failure`);
    this.tier = t;
    return t;
  }

  giveUp(reason: string, why: string) {
    if (this.leaving) return;
    this.why = why;
    this.g.fallback(reason, true);
  }

  again(reason: string) {
    if (this.leaving) return;
    keep(this.store, ARRIVING, reason.slice(0, 200));
    this.g.leave(reason);
    showLeaving();
    const url = this.g.next();
    try { history.replaceState(history.state, '', url.href); } catch {   }
    location.reload();
  }

  ask(reason: string, title: string, body: string) {
    if (this.leaving) return;
    console.warn(`[gpu] ${reason}`);
    this.g.leave(reason);
    const url = this.g.next();
    let root = document.getElementById('boot');
    if (!root) {
      root = document.body.appendChild(document.createElement('div'));
      root.id = 'boot';
      bootScreen(root, document.createElement('div'), document.createElement('div'));
    } else bootArt(root, true);
    root.style.opacity = '1'; root.style.pointerEvents = '';
    root.classList.add('gcl-failed');
    void bootRetry(root, title, body, 'Try again').then(() => {
      forgive(this.store);
      keep(this.store, ARRIVING, reason.slice(0, 200));
      try { history.replaceState(history.state, '', url.href); } catch {   }
      location.reload();
    });
  }

  live() { if (this.liveAt === null && (globalThis as Page).game?.ready) this.liveAt = performance.now(); }

  broke(reason: string, e: unknown) {
    if (!this.on || this.leaving) return;
    if (this.own) { this.g.recover!('draw-failed', reason, e); return; }
    const v = judgeGlLoss({ message: reason, live: null, tier: this.tier, now: Date.now() }, this.store);
    if (v.reload && v.history.length === 1 && spendGl(this.store, v.history)) {
      lowerCap(this.store, v.cap, chosenQuality());
      console.warn(`[gpu] recovering on WebGL2: ${reason}`);
      this.again(reason);
    } else this.ask(reason, 'Graphics stopped', 'Campus could not be drawn. Try again, or choose a lower graphics quality.');
  }

  unstarted(reason: string, network: boolean) {
    if (!this.on || this.leaving) return;
    const v = judgeGlLoss({ message: reason, live: null, tier: this.tier, now: Date.now() }, this.store);
    if (!network && !this.own && v.reload && v.history.length === 1 && v.cap && v.cap !== this.tier && spendGl(this.store, v.history)) {
      lowerCap(this.store, v.cap, chosenQuality());
      console.warn(`[gpu] retrying on WebGL2: ${reason}`);
      this.again(reason);
    } else this.ask(reason, "Couldn't load campus", 'The streets and buildings of campus did not load. Check your connection and try again.');
  }

  private watchGl(r: Any) {
    const lost = r.onDeviceLost.bind(r);
    r.onDeviceLost = (info: { message: string }) => { lost(info); this.glLost(info.message); };
  }

  private glLost(message: string) {
    if (this.leaving) return;
    const reason = `WebGL2 context lost: ${message}`;
    const v = judgeGlLoss({ message, live: this.liveAt === null ? null : performance.now() - this.liveAt, tier: this.tier, now: Date.now() }, this.store);
    if (v.reload && spendGl(this.store, v.history)) {
      lowerCap(this.store, v.cap, chosenQuality());
      console.warn(`[gpu] recovering on WebGL2: ${reason}`);
      this.again(reason);
      return;
    }
    this.ask(`${reason} (${v.reload ? 'no storage' : v.why})`, 'Graphics stopped', 'The browser lost its graphics several times. Close other tabs that use graphics, then try again.');
  }
}

export const link: { now: Link | null } = { now: null };

export function attachGlplay(guard: object, params: URLSearchParams) { link.now = new Link(guard as Guard, params); }
export const fitTier = <T extends string>(q: T, webgpu: boolean): T => (link.now ? link.now.fit(q, webgpu) : q);
