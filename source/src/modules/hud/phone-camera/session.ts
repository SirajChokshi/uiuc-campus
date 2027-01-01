import type { Photo, Photos } from '../phone-os/api.ts';
import { Aim, ASPECTS, FEEL, FILL, FILTERS, kept, wrap, Zoom, type Feel, type Kept } from './model.ts';
import type { FrameCapture } from './capture.ts';
import { WHY } from './rig-gate.ts';
import type { PhoneRig } from './rig.ts';
import type { Capture, Facing, Rig, Shot } from './types.ts';

export type Lens = Rig & Partial<Pick<PhoneRig, 'ended' | 'onEnd' | 'zoomNow' | 'crop' | 'ready'>>;

export interface Memory { filter: number; zoom: number; at: number }

export interface Deps {
  rig: Rig;
  capture: Capture | FrameCapture;
  photos: Pick<Photos, 'add'> & { onFull?(f: () => void): () => void };
  around?(draw: () => void): void;
  deferred?: boolean;
  taken(p: Photo): void;
  sound(name: string): void;
  keep?(k: Kept): void;
  feel?(): Feel;
  still?: boolean;
  saved?: unknown;
  tags?: readonly string[];
  memory?: Memory;
}

export interface Screen {
  changed(): void;
  zoomed(): void;
  shutter(): void;
  saved(p: Photo, image: Blob): void;
  failed(why: string): void;
  flipped(): void;
  mask?(on: boolean): void;
  full?(): void;
}

export type End = { kind: 'blocked'; why: string } | { kind: 'lost' };

const PATIENCE = 25;
const BODY_WAIT = 2.5;
const TOLD = new Set<string>([WHY.fast, WHY.none]);

const guard = <T>(f: () => T, fallback: T): T => { try { return f(); } catch (e) { console.error('[phone] camera', e); return fallback; } };

export class Session {
  on = false;
  aspect = 0;
  filter = 0;
  grid = true;
  facing: Facing = 'rear';
  pose = 0;
  readonly zoom = new Zoom();
  readonly aim = new Aim();
  readonly keys = { x: 0, y: 0, zoom: 0 };
  private d: Deps;
  private view: Screen;
  private busy = 0;
  private shot = 0;
  private turn = 0;
  private inside = 0;
  private lensTurn = 0;
  private waiting = 0;
  private owed = false;

  constructor(d: Deps, view: Screen) {
    this.d = d; this.view = view;
    const k = kept(d.saved);
    this.aspect = Math.max(0, ASPECTS.findIndex((a) => a.id === k.aspect));
    this.grid = k.grid;
    if (d.memory) { this.filter = wrap(d.memory.filter, FILTERS.length); this.zoom.reset(d.memory.zoom); }
    this.facing = guard(() => d.rig.facing, 'rear') === 'front' ? 'front' : 'rear';
    this.pose = guard(() => d.rig.pose, 0) || 0;
  }
  get shown() { const z = guard(() => (this.d.rig as Lens).zoomNow, undefined); return typeof z === 'number' ? z : this.zoom.value; }

  get ratio() { return ASPECTS[this.aspect].ratio; }
  get look() { return FILTERS[this.filter]; }
  get selfie() { return this.facing === 'front'; }
  get poses(): readonly string[] { const p = guard(() => this.d.rig.poses, []); return Array.isArray(p) ? p : []; }
  get posing() { return this.selfie && this.poses.length > 0; }
  get center(): readonly [number, number] { return guard(() => this.d.rig.center, undefined) ?? [0.5, 0.5]; }
  get shooting() { return this.busy > 0; }
  get masked() { return this.waiting > 0; }
  private bodyReady() { return guard(() => (this.d.rig as Lens).ready, true) !== false; }
  private expect() {
    this.lensTurn++; this.owed = false;
    const was = this.waiting > 0;
    this.waiting = this.bodyReady() ? 0 : BODY_WAIT;
    if (was !== (this.waiting > 0)) this.view.mask?.(this.waiting > 0);
  }
  get driving() { return this.inside > 0; }

  private drive<T>(f: (r: Rig) => T, fallback: T): T {
    this.inside++;
    try { return f(this.d.rig); } catch (e) { console.error('[phone] camera', e); return fallback; } finally { this.inside--; }
  }

  blocked(): string { return String(guard(() => this.d.rig.blocked(), WHY.none) || ''); }

  start(facing: Facing = this.facing): string {
    if (this.on) return '';
    const why = this.blocked();
    if (why) return why;
    this.facing = facing;
    this.zoom.reset(this.zoom.target);
    this.sent = this.zoom.target;
    this.release();
    this.aim.selfie = this.selfie;
    if (this.poses.length) this.pose = wrap(this.pose, this.poses.length);
    this.drive((r) => { r.facing = facing; r.zoom = this.zoom.target; r.pose = this.pose; (r as Lens).crop?.(this.ratio, FILL); }, undefined);
    this.on = true; this.turn++;
    if (!this.drive((r) => { r.start(); return !!r.active; }, false)) { this.stop(); return this.blocked() || WHY.none; }
    if (!this.on) return '';
    this.drive((r) => r.frame(0), undefined);
    if (!this.on) return this.blocked() || WHY.none;
    this.expect();
    return '';
  }

  stop() {
    if (!this.on) return;
    this.on = false; this.turn++; this.lensTurn++;
    this.busy = 0; this.owed = false;
    if (this.waiting > 0) { this.waiting = 0; this.view.mask?.(false); }
    this.release();
    if (this.d.memory) { this.d.memory.filter = this.filter; this.d.memory.zoom = this.zoom.target; }
    this.drive((r) => r.stop(), undefined);
  }

  release() { this.keys.x = this.keys.y = this.keys.zoom = 0; this.aim.reset(); }

  frame(dt: number, sx = 0, sy = 0, trigger = 0): End | null {
    if (!this.on) return null;
    if (!guard(() => this.d.rig.active, false)) return this.end();
    if (this.busy > 0) this.busy = Math.max(0, this.busy - dt);
    const a = this.aim.step(dt, this.keys.x, this.keys.y, sx, sy, this.d.feel?.() ?? FEEL);
    if (a.yaw || a.pitch) this.drive((r) => r.aim(a.yaw, a.pitch), undefined);
    const eased = typeof guard(() => (this.d.rig as Lens).zoomNow, undefined) === 'number', was = this.zoom.value;
    if (eased) {
      this.zoom.step(dt, this.keys.zoom || trigger, true, !this.keys.zoom);
      if (this.zoom.target !== this.sent) this.send();
      this.zoom.value = this.shown;
      if (this.zoom.value !== was) this.view.zoomed();
    } else if (this.zoom.step(dt, this.keys.zoom || trigger, this.d.still, !this.keys.zoom)) {
      this.drive((r) => { r.zoom = this.zoom.value; }, undefined);
      this.view.zoomed();
    }
    if (!this.drive((r) => { r.frame(dt); return true; }, false)) { this.stop(); return { kind: 'lost' }; }
    if (this.on && !guard(() => this.d.rig.active, false)) return this.end();
    if (this.on && this.waiting > 0) {
      this.waiting = this.bodyReady() ? 0 : Math.max(0, this.waiting - dt);
      if (!this.waiting) {
        this.view.mask?.(false);
        if (this.owed) { this.owed = false; void this.shoot(); }
      }
    }
    return null;
  }

  end(): End {
    const why = guard(() => (this.d.rig as Lens).ended, '') || '';
    this.stop();
    return TOLD.has(why) ? { kind: 'blocked', why } : { kind: 'lost' };
  }

  private sent = 1;
  private send() { this.sent = this.zoom.target; this.drive((r) => { r.zoom = this.sent; }, undefined); }

  drag(dx: number, dy: number) {
    if (!this.on || (!dx && !dy)) return;
    const a = this.aim.drag(dx, dy, this.d.feel?.() ?? FEEL);
    this.drive((r) => r.aim(a.yaw, a.pitch), undefined);
  }

  zoomTo(z: number) { this.zoom.to(z); this.d.sound('toggle'); this.settle(); }
  zoomTap(dir: number) { this.zoom.tap(dir); this.settle(); }
  wheel(dy: number, pinch = false) { this.zoom.wheel(dy, pinch); this.settle(); }
  private settle() {
    if (typeof guard(() => (this.d.rig as Lens).zoomNow, undefined) === 'number') { this.send(); return; }
    if (!this.d.still || this.zoom.value === this.zoom.target) return;
    this.zoom.value = this.zoom.target;
    this.drive((r) => { r.zoom = this.zoom.value; }, undefined);
    this.view.zoomed();
  }

  flip() {
    if (!this.on) return;
    const to: Facing = this.selfie ? 'rear' : 'front';
    this.facing = to;
    this.zoom.reset(1); this.sent = 1;
    this.aim.reset(); this.aim.selfie = this.selfie;
    this.drive((r) => {
      r.zoom = 1;
      if (to === 'front' && this.poses.length) r.pose = this.pose = wrap(this.pose, this.poses.length);
      r.facing = to;
    }, undefined);
    this.d.sound('toggle');
    this.expect();
    this.view.flipped();
    this.view.changed();
    this.view.zoomed();
  }

  setAspect(i: number) {
    const n = wrap(i, ASPECTS.length);
    if (n === this.aspect) return;
    this.aspect = n; this.save(); this.drive((r) => (r as Lens).crop?.(this.ratio, FILL), undefined); this.d.sound('toggle'); this.view.changed();
  }
  setFilter(i: number) {
    const n = wrap(i, FILTERS.length);
    if (n === this.filter) return;
    this.filter = n; this.d.sound('toggle'); this.view.changed();
  }
  setPose(i: number) {
    const count = this.poses.length;
    if (!count) return;
    this.pose = wrap(i, count);
    this.drive((r) => { r.pose = this.pose; }, undefined);
    this.d.sound('toggle'); this.view.changed();
  }
  toggleGrid() { this.grid = !this.grid; this.save(); this.d.sound('toggle'); this.view.changed(); }
  alt() { if (this.posing) this.setPose(this.pose + 1); else this.setAspect(this.aspect + 1); }
  private save() { this.d.keep?.({ aspect: ASPECTS[this.aspect].id, grid: this.grid }); }

  async shoot(): Promise<Photo | null> {
    if (!this.on || this.busy > 0) return null;
    if (this.waiting > 0) { this.owed = true; return null; }
    const id = ++this.shot, turn = this.turn, lens = this.lensTurn, selfie = this.selfie, c = this.center;
    const s: Shot = { aspect: this.ratio, center: [c[0], c[1]], fill: FILL };
    if (this.look.css) s.filter = this.look.css;
    this.busy = PATIENCE;
    this.d.sound('shutter');
    this.view.shutter();
    let image: Blob | null = null, photo: Photo | null = null, stray = false, drew = false, full = false;
    const around = (draw: () => void) => {
      if (lens !== this.lensTurn || !guard(() => this.d.rig.active, false)) { if (!(drew && this.d.deferred)) stray = true; draw(); return; }
      drew = true;
      if (this.d.around) this.d.around(draw); else draw();
    };
    try {
      image = await (this.d.capture as FrameCapture).take(s, { around });
      if (stray) image = null;
      if (image) {
        const off = this.d.photos.onFull?.(() => { full = true; });
        try { photo = await this.d.photos.add(image, this.d.tags?.length ? { selfie, tags: [...this.d.tags] } : { selfie }); } finally { off?.(); }
      }
    } catch (e) { console.warn('[phone] camera shot failed', e); }
    if (id === this.shot) this.busy = 0;
    if (photo) guard(() => this.d.taken(photo!), undefined);
    if (this.on && turn === this.turn && !stray) {
      if (photo && image) this.view.saved(photo, image);
      else {
        this.d.sound('error');
        if (full && this.view.full) this.view.full();
        else this.view.failed(image ? 'Couldn’t save the photo' : 'Couldn’t take the photo');
      }
    }
    return photo;
  }
}

export class Held {
  private m = new Map<string, string>();
  press(code: string, c: string) { this.m.set(code, c); }
  lift(code: string) { this.m.delete(code); }
  clear() { this.m.clear(); }
  has(c: string) { for (const v of this.m.values()) if (v === c) return 1; return 0; }
  axis(neg: string, pos: string) { return this.has(pos) - this.has(neg); }
}
