import type { XZ } from '../../../core/data.ts';
import type { Maneuver } from '../nsave/turns.ts';
import { lessonIn } from './lessons.ts';
import { inUnits } from './units.ts';

interface Clock { readonly time: number }

export interface Cue {
  cue: Maneuver | 'ahead';
  dist: number;
  text?: string;
  onto?: XZ;
  dir?: XZ;
  color?: string;
  bearing?: number;
}

const HOLD = 0.8;

interface Board { cue: Cue | null; until: number }
const boards = new WeakMap<object, Board>();

export function takeCues(ctx: object) { if (!boards.has(ctx)) boards.set(ctx, { cue: null, until: -1 }); }

export function offerCue(ctx: Clock, cue: Cue | null): boolean {
  const b = boards.get(ctx);
  if (!b) return false;
  b.cue = cue; b.until = ctx.time + HOLD;
  return true;
}

export function offeredCue(ctx: Clock): Cue | null | undefined {
  const b = boards.get(ctx);
  return b && ctx.time <= b.until ? b.cue : undefined;
}

interface Way { sample(s: number): { at: XZ; dx: number; dz: number } }

export function offerTurn(ctx: Clock, turns: readonly { s: number; angle: number }[], way: Way, s: number, near = false, reach = 130) {
  const t = near ? undefined : turns.find((q) => q.s > s - 6);
  if (!t || t.s - s > reach) return offerCue(ctx, null);
  const q = way.sample(t.s + 18);
  return offerCue(ctx, { cue: t.angle > 0 ? 'left' : 'right', dist: Math.max(0, t.s - s), onto: q.at, dir: [q.dx, q.dz] });
}

export function dockTurns(card: HTMLElement): boolean {
  const corner = card.closest('.gc-hud')?.querySelector('.gc-bl');
  if (!corner) return false;
  card.classList.add('gc-turn-dock');
  corner.prepend(card);
  return true;
}

const COUNT = /(\d+)\s*(?:\/|\bof\b)\s*(\d+)/;
const POINTS = /^(\d+)\s*(?:pts?|points?)$/i;

export function repeated(progress: string, panel: string): boolean {
  if (!progress || !panel) return false;
  const p = progress.trim(), q = panel.trim();
  if (p === q) return /\d/.test(p);
  const pts = POINTS.exec(p), b = COUNT.exec(q);
  if (pts) return (b?.[1] ?? POINTS.exec(q)?.[1]) === pts[1];
  const a = /^(?:[A-Za-z]+ )?(\d+)\s*(?:\/|of)\s*(\d+)(?: [A-Za-z]+)?$/.exec(p);
  return !!a && !!b && a[1] === b[1] && a[2] === b[2];
}

const meters = new WeakMap<HTMLElement, Element>();

export function once(hud: HTMLElement, progress: string | undefined): string {
  if (lessonIn(progress)) return '';
  if (!progress || !/\d/.test(progress)) return progress ?? '';
  let m = meters.get(hud);
  if (!m?.isConnected) {
    m = hud.querySelector('.gc-tl .gm-live .gm-stars') ?? undefined;
    if (!m) return progress;
    meters.set(hud, m);
  }
  const c = m.closest('.gm')!.classList;
  return !c.contains('off') && !c.contains('aside') && repeated(progress, m.textContent ?? '') ? '' : progress;
}

const lines = new WeakMap<HTMLElement, Element>();
export function showOnce(hud: HTMLElement, progress: string | undefined) {
  let m = lines.get(hud);
  if (!m?.isConnected) {
    m = hud.querySelector('.gc-obj-meta') ?? undefined;
    if (!m) return;
    lines.set(hud, m);
  }
  const hide = !!progress && !once(hud, progress);
  if (m.classList.contains('gc-once') !== hide) m.classList.toggle('gc-once', hide);
  const line = progress?.includes('mph') ? m.children[1] : undefined;
  if (line) { const was = line.textContent ?? '', now = inUnits(was); if (now !== was) line.textContent = now; }
}
