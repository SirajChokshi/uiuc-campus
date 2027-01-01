
import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Estate } from '../../estate.ts';
import type { Frame2 } from '../../fit.ts';
import type { P3 } from '../../meta.ts';
import { watchTV } from './chores.ts';

export interface StageUnit { estate?: Estate; group: THREE.Group; f: Frame2; y: number; lampsOn: boolean; off: (() => void)[] }
export interface StageSpot { act: string; at: V3; target: P3; yaw?: number; room?: string }
export interface Host { ctx: Ctx; ready: boolean; busy: boolean; dead: boolean; unit: StageUnit | null; wait(sec: number): Promise<void> }

export interface Part {
  lead: number;
  view?: { from: V3; at: V3 } | null;
  acts?: boolean;
  start?(): void;
  tick?(dt: number, t: number, dark: boolean): boolean;
  pose?(t: number): void;
  covered?(): void;
  end?(): void;
}

interface Offer { unit: StageUnit; make: () => Part | null }
interface Live { unit: StageUnit; part: Part; t: number; dark: boolean }
interface Stage { offers: Offer[]; live: Live[]; shot: boolean; bare: boolean; hid: THREE.Object3D | null; hooked: WeakSet<StageUnit> }

const HOLD = 0.6;
const stages = new WeakMap<Host, Stage>();
const stageOf = (h: Host) => { let s = stages.get(h); if (!s) stages.set(h, (s = { offers: [], live: [], shot: false, bare: false, hid: null, hooked: new WeakSet() })); return s; };
const safe = <T>(f: () => T, fallback: T): T => { try { return f(); } catch (e) { console.error('[homes]', e); return fallback; } };

export function offerPart(h: Host, unit: StageUnit, make: () => Part | null) {
  if (!unit.estate || h.busy) return;
  const s = stageOf(h);
  s.offers.push({ unit, make });
  if (!s.hooked.has(unit)) {
    s.hooked.add(unit);
    unit.off.push(() => { for (const l of [...s.live]) if (l.unit === unit) finish(h, s, l); });
  }
}

function cover(h: Host, s: Stage, l: Live) {
  if (l.dark) return;
  l.dark = true;
  if (s.hid) { s.hid.visible = true; s.hid = null; }
  s.bare = false;
  if (s.shot) { s.shot = false; h.ctx.services.player.cameraShot?.(null, { blend: 0 }); }
  safe(() => l.part.covered?.(), undefined);
}
function finish(h: Host, s: Stage, l: Live) {
  if (!s.live.includes(l)) return;
  cover(h, s, l); s.live = s.live.filter((q) => q !== l); safe(() => l.part.end?.(), undefined);
}

export function lead(h: Host, kind: string | undefined, hold: number): Promise<number> | null {
  const s = stages.get(h);
  if (!s?.offers.length) return null;
  const offers = s.offers; s.offers = [];
  if (kind !== 'rest' || !h.ready || h.dead) return null;
  let wait = 0;
  const pl = h.ctx.services.player;
  for (const l of [...s.live]) finish(h, s, l);
  for (const o of offers) {
    if (o.unit !== h.unit) continue;
    const part = safe(o.make, null);
    if (!part) continue;
    const l: Live = { unit: o.unit, part, t: 0, dark: false };
    s.live.push(l);
    wait = Math.max(wait, part.lead);
    if (part.view && !s.shot && pl.cameraShot && !pl.cameraShotActive) { pl.cameraShot(part.view, { blend: 0, seconds: 6 }); s.shot = true; }
  }
  s.bare = s.shot && !s.live.some((l) => l.part.acts);
  for (const l of s.live) safe(() => l.part.start?.(), undefined);
  if (!wait) return null;
  return (async () => {
    const until = h.ctx.time + wait;
    while (h.ctx.time < until - 1e-6 && !h.dead && !h.ctx.services.player.dead) await h.wait(Math.min(0.1, until - h.ctx.time));
    return Math.min(hold, HOLD);
  })();
}

export function stepStage(h: Host, dt: number) {
  safe(() => watchTV(h), undefined);
  const s = stages.get(h);
  if (!s?.live.length) return;
  const pl = h.ctx.services.player;
  for (const l of [...s.live]) {
    if (l.unit !== h.unit) { finish(h, s, l); continue; }
    l.t += dt;
    if (pl.mode !== 'locked' || pl.dead || h.dead || !h.busy) cover(h, s, l);
    if (!safe(() => l.part.tick?.(dt, l.t, l.dark) ?? !l.dark, false)) finish(h, s, l);
  }
}

export function poseStage(h: Host) {
  const s = stages.get(h);
  if (!s?.live.length) return;
  const pl = h.ctx.services.player;
  if (pl.mode !== 'locked' || pl.dead) return;
  const o = pl.character?.object;
  if (s.bare && s.shot && o?.visible) { o.visible = false; s.hid = o; }
  for (const l of s.live) if (!l.dark && l.unit === h.unit) safe(() => l.part.pose?.(l.t), undefined);
}
