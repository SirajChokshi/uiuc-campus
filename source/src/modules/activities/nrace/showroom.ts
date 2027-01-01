import type { XZ } from '../../../core/data.ts';
import { GROUP, groups, type V3 } from '../../../core/physics.ts';
import type { MenuItem } from '../../hud/api.ts';
import type { CameraPose } from '../../player/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { dist } from '../graph.ts';
import type { PackHost } from '../packs.ts';
import type { Model, Owned } from '../packs/garage/ledger.ts';
import type { Lot } from '../packs/garage/lots.ts';
import { around, where, type Spot } from '../packs/garage/parking.ts';
import { stockOf } from '../packs/garage/stock.ts';
import { Style } from '../packs/garage/style.ts';

export interface Look { model?: Model; paint?: string; glow?: string; smoke?: string }
export type Row = MenuItem & { look?: Look; swatch?: string };

export const showing = (it: MenuItem, look: Look, swatch?: string): Row => ({ ...it, look, swatch });

const money = (n: number) => `$${n.toLocaleString('en-US')}`;
const FOV = 42, MASK = groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle);
const SETTLE = 0.12;

export function bestView(room: (turn: number) => number, want: number) {
  let best = 0.7, top = -Infinity;
  for (const turn of [0.7, -0.7, 1.1, -1.1, 0.4, -0.4, 2.3, -2.3, 1.57, -1.57, 2.8, -2.8]) {
    const r = Math.min(want, room(turn)), score = r - Math.abs(Math.abs(turn) - 0.7) * 0.6;
    if (score > top) { top = score; best = turn; }
    if (r >= want) break;
  }
  return best;
}

export function frame(pose: CameraPose, c: V3, yaw: number, turn: number, far: number, lift: number, aside: number, aspect: number, fov = FOV) {
  const a = yaw + turn, dx = -Math.sin(a), dz = -Math.cos(a);
  pose.from.x = c.x + dx * far; pose.from.y = c.y + lift; pose.from.z = c.z + dz * far;
  const k = aside * far * Math.tan((fov * Math.PI) / 360) * aspect;
  pose.at.x = c.x + dz * k; pose.at.y = c.y - 0.25; pose.at.z = c.z - dx * k;
  pose.fov = fov;
  return pose;
}

export function fit(length: number, far: number, aside: number, aspect: number) {
  const half = (length * 0.66 + 0.8) / (far * aspect * Math.max(0.5, 1 - aside));
  return Math.min(75, Math.max(FOV, (Math.atan(half) * 360) / Math.PI));
}

const lengthOf = (v: Vehicle) => Math.max(4.4, Math.min(7, v.size.z || 4.6));

interface Own { car: Owned; v: Vehicle }

export class Showroom {
  private h: PackHost;
  private own: () => Own | null;
  private dress: (trial?: { glow?: string; smoke?: string }) => void;
  private lot?: Lot;
  private rows: Row[] = [];
  private base?: Look;
  private el?: Element;
  private cells: Element[] = [];
  private at = -2;
  private want?: Look;
  private held = 0;
  private demo?: { v: Vehicle; model: Model; paint: string; style?: Style };
  private spot?: Spot | null;
  private tried?: { v: Vehicle; paint: string; was: string; style: string };
  private view?: { c: V3; yaw: number; turn: number; far: number; swing: number; low: boolean; t: number; fov: number };
  private pose: CameraPose = { from: { x: 0, y: 0, z: 0 }, at: { x: 0, y: 0, z: 0 } };
  private aside = 0;
  private lamp?: () => void;
  private cover?: HTMLElement;

  constructor(h: PackHost, own: () => Own | null, dress: (trial?: { glow?: string; smoke?: string }) => void) { this.h = h; this.own = own; this.dress = dress; }

  get open() { return !!this.lot; }
  get car(): Vehicle | undefined { return this.demo?.v ?? this.tried?.v; }

  menu(lot: Lot, title: string, rows: Row[], base?: Look) {
    if (this.lot !== lot) this.close(0);
    this.lot = lot; this.rows = rows; this.base = base; this.at = -2;
    this.h.eco.menu(title, rows);
    const doc = typeof document === 'undefined' ? undefined : document;
    const all = doc?.querySelectorAll('.gc-menu');
    this.el = all?.[all.length - 1];
    this.cells = this.el ? [...this.el.querySelectorAll('.gc-row')] : [];
    if (this.cells.length !== rows.length) this.cells = [];
    rows.forEach((r, i) => { if (r.swatch && this.cells[i]) this.cells[i].prepend(chip(r.swatch)); });
    const box = this.el?.getBoundingClientRect(), w = doc?.documentElement.clientWidth ?? 0;
    this.aside = box && w && box.left > w * 0.4 ? (1 - box.left / w) * 0.85 : 0;
    this.follow();
    this.apply(true);
  }

  ask(lot: Lot, it: Row, what: string, cost: number, back: () => void, verb = 'Buy'): Row {
    if (it.disabled || cost <= 0) return it;
    const left = Math.floor(this.h.ctx.state.money - cost);
    return { ...it, run: () => this.menu(lot, what, [
      { label: `${verb} for ${money(cost)}`, detail: `${money(Math.max(0, left))} left afterwards`, swatch: it.swatch, run: () => { this.close(0.5); it.run(); } },
      { label: 'Back', detail: 'Keep looking', run: back },
    ], it.look) };
  }

  update(dt: number) {
    if (!this.lot) return;
    if (!this.el?.isConnected || this.h.active || this.h.ctx.services.player.dead) { this.close(0.5); return; }
    this.follow();
    this.held += dt;
    this.apply(false);
    const { ctx } = this.h;
    this.demo?.style?.update(dt, ctx.time, ctx.services.env?.night ?? 0);
    const q = this.view, v = this.car;
    if (q && v) { q.t += dt; q.fov += (fit(lengthOf(v), q.far, this.aside, ctx.camera.aspect || 1.6) - q.fov) * Math.min(1, dt * 4); }
  }

  private follow() {
    const i = this.cells.findIndex((c) => c.classList.contains('sel'));
    if (i === this.at) return;
    this.at = i; this.held = 0;
    const look = this.rows[i]?.look;
    this.want = look ?? this.base ?? (this.demo ? this.want : undefined);
  }

  private apply(now: boolean) {
    const w = this.want;
    if (!w) return;
    if (w.model) this.roll(w.model, w.paint ?? w.model.paint, now);
    else this.tryOn(w);
  }

  private roll(m: Model, paint: string, now: boolean) {
    this.undo();
    const d = this.demo;
    if (d?.model === m) { if (d.paint !== paint) { d.v.repaint?.(paint); d.paint = paint; } return; }
    if (d && !now && this.held < SETTLE) return;
    const vs = this.h.ctx.services.vehicles, lot = this.lot!;
    if (this.spot === undefined) { const s = around(this.h, lot.at, lot.yaw); this.spot = s && dist(s.at, lot.at) < 45 ? s : null; }
    if (!this.spot) return;
    this.drop();
    let v: Vehicle | undefined;
    try { v = vs.spawn(m.kind, this.spot.at[0], this.spot.at[1], this.spot.yaw, { owner: 'garage', driver: 'none', color: paint, modelId: stockOf(vs, m)?.id, kinematic: true, enterable: false }); } catch (e) { console.warn('[garage] preview', e); }
    if (!v) { this.spot = null; return; }
    this.demo = { v, model: m, paint, style: m.glow ? new Style(v, m.glow, undefined) : undefined };
    this.aim(v, false);
  }

  private tryOn(w: Look) {
    this.drop();
    const o = this.own();
    if (!o) return;
    const was = (o.v.object.userData.paint as string | undefined) ?? o.car.paint;
    const t = (this.tried ??= { v: o.v, paint: was, was, style: `${o.car.glow ?? ''}|` });
    const paint = w.paint ?? t.was;
    if (paint !== t.paint) { t.v.repaint?.(paint); t.paint = paint; }
    const glow = w.glow === undefined ? o.car.glow : w.glow || undefined, smoke = w.smoke || undefined, key = `${glow ?? ''}|${smoke ?? ''}`;
    if (key !== t.style) { t.style = key; this.dress({ glow, smoke }); }
    this.aim(o.v, w.glow !== undefined || w.smoke !== undefined);
  }

  private undo() {
    const t = this.tried;
    if (!t) return;
    this.tried = undefined;
    const o = this.own();
    if (o?.v !== t.v) return;
    if (t.paint !== t.was) t.v.repaint?.(t.was);
    if (t.style !== `${o.car.glow ?? ''}|`) this.dress();
  }

  private drop() {
    const d = this.demo;
    if (!d) return;
    this.demo = undefined;
    d.style?.remove();
    this.h.ctx.services.vehicles.remove(d.v);
  }

  private room(v: Vehicle, c: V3, turn: number, far: number) {
    const a = v.yaw + turn, dx = -Math.sin(a), dz = -Math.cos(a), P = this.h.ctx.physics;
    const end: XZ = [c.x + dx * far, c.z + dz * far], mid = where(v);
    const crowd = [this.lot!.desk, ...(this.h.car ? [] : [this.h.here])];
    let r = far;
    for (const q of crowd) { const f = (q[0] - c.x) * dx + (q[1] - c.z) * dz, s = Math.abs((q[0] - c.x) * dz - (q[1] - c.z) * dx); if (f > 0 && f < far + 0.5 && s < 1.3) r = Math.min(r, f - 0.8); }
    if (!this.h.sites.clearLine(mid, end)) r = Math.min(r, far * 0.5);
    if (P?.world && P.R) {
      const ray = new P.R.Ray({ x: c.x, y: c.y + 0.3, z: c.z }, { x: dx, y: 0.12, z: dz });
      const hit = P.world.castRay(ray, far + 0.5, true, P.R.QueryFilterFlags.EXCLUDE_SENSORS, MASK, undefined, v.body ?? undefined);
      if (hit) r = Math.min(r, hit.timeOfImpact - 0.6);
    }
    return Math.max(0, r);
  }

  private aim(v: Vehicle, low: boolean) {
    const P = this.h.ctx.services.player;
    if (!P.cameraShot) return;
    const c = { x: v.position.x, y: v.position.y + 0.7, z: v.position.z };
    const aspect = this.h.ctx.camera.aspect || 1.6, len = lengthOf(v);
    if (this.view && Math.hypot(this.view.c.x - c.x, this.view.c.z - c.z) < 1) { this.view.low = low; this.view.fov = fit(len, this.view.far, this.aside, aspect); return; }
        const want = 8.6, turn = bestView((t) => this.room(v, c, t, want), want);
    const far = Math.max(4.5, Math.min(want, this.room(v, c, turn, want)));
    const swing = Math.min(this.room(v, c, turn - 0.3, want), this.room(v, c, turn + 0.3, want)) >= far - 0.2 ? 0.3 : 0;
    this.view = { c, yaw: v.yaw, turn, far, swing, low, t: 0, fov: fit(len, far, this.aside, aspect) };
    this.cover ??= hideCorners();
    P.cameraShot(() => {
      const q = this.view;
      if (!q) return null;
      return frame(this.pose, q.c, q.yaw, q.turn + Math.sin(q.t * 0.35) * q.swing, q.far, q.low ? 0.35 : 1.0, this.aside, aspect, q.fov);
    }, { blend: 0.6 });
    this.lamp?.();
    const night = this.h.ctx.services.env?.night ?? 0;
    this.lamp = night > 0.3 ? this.h.ctx.services.env?.addLamp({ x: c.x, y: c.y + 4, z: c.z }, '#fff1dc', 3, 14) : undefined;
  }

  close(blend = 0.5) {
    if (!this.lot) return;
    this.drop(); this.undo();
    if (this.view) this.h.ctx.services.player.cameraShot?.(null, { blend });
    this.lamp?.(); this.cover?.remove(); this.cover = undefined;
    this.lamp = this.view = this.lot = this.el = this.want = this.base = this.spot = undefined;
    this.rows = []; this.cells = [];
  }
}

function chip(color: string) {
  const e = document.createElement('span');
  e.dataset.swatch = color;
  e.style.cssText = `flex:none;width:18px;height:18px;border-radius:50%;box-shadow:inset 0 0 0 1px rgba(255,255,255,.45),0 1px 3px rgba(0,0,0,.5);background:${color === 'cycle' ? 'conic-gradient(#f44,#fd3,#4e6,#3cf,#a5f,#f44)' : `radial-gradient(circle at 35% 30%,rgba(255,255,255,.45),transparent 55%),${color}`}`;
  return e;
}

function hideCorners() {
  const e = document.createElement('style');
  e.textContent = '.gc-hud :is(.gc-bl, .gc-speedo, .gc-prompts, .gc-hints) { visibility: hidden; }';
  document.head.append(e);
  return e;
}
