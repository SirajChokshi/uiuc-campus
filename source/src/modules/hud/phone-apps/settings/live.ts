import type { Glyph, LiveActivity } from '../../phone-os/api.ts';
import { companyOf } from '../../casey-objective/words.ts';

export interface Shown { key: string; a: LiveActivity }

export const OBJECTIVE = 'settings.objective';

export function inIsland(lives: ReadonlyMap<string, LiveActivity>, current: string | null, locked = false): Shown[] {
  if (locked) return [];
  const out: Shown[] = [];
  let last: Shown | undefined;
  for (const [key, a] of lives) {
    if (!a || a.app === current) continue;
    if (key === OBJECTIVE) last = { key, a }; else out.push({ key, a });
  }
  if (last) out.push(last);
  return out;
}

export const fraction = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : undefined);

export function compactText(a: LiveActivity): string {
  const s = String(a.short ?? '').trim();
  if (s) return s.length > 9 ? `${s.slice(0, 8).trimEnd()}…` : s;
  return '';
}

export const IDLE_WIDTH = 108;

export function compactWidth(text: number, screen = 338): number {
  const side = Math.max(36, Math.min(58, Math.ceil(text) + 18));
  return Math.min(screen - 164, 64 + side * 2);
}

export function textWidth(s: string): number {
  let w = 0;
  for (const ch of s) w += /[il.,:'|!]/.test(ch) ? 3.6 : ch === ' ' ? 3.6 : /[mwMW%]/.test(ch) ? 11 : /[A-Z]/.test(ch) ? 9 : /[0-9]/.test(ch) ? 8.2 : 7.4;
  return w;
}

export const glyphKey = (g: Glyph | undefined) => (g === undefined ? '' : typeof g === 'string' ? g : `${g.fill ? 'f' : 's'}${g.path}`);

export const shapeOf = (s: Shown | undefined) => (s ? `${s.key}|${s.a.app}|${glyphKey(s.a.glyph)}|${s.a.color ?? ''}` : '');


export interface Goal { company?: string; title?: string; text?: string; timeLeft?: number; progress?: string; target?: readonly [number, number] }
export interface Run { id: string; kind: string; name: string; color?: string }

export function counted(s: string | undefined): { text: string; v: number } | null {
  const m = /(\d+)\s*(?:\/|of)\s*(\d+)/.exec(s ?? '');
  if (!m) return null;
  const n = Number(m[1]), of = Number(m[2]);
  return of > 0 && n <= of ? { text: `${n}/${of}`, v: n / of } : null;
}

const clockText = (sec: number) => { const s = Math.max(0, Math.ceil(sec)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function objectiveLive(o: {
  goal: Goal | null | undefined; run: Run | null | undefined; others: number; owned: boolean; hasApp: boolean;
  away?: number; dist(m: number): string; glyph?: Glyph; words?(t: string): string;
}): LiveActivity | null {
  const { goal, run } = o;
  if (!goal || o.others > 0 || o.owned || !o.hasApp || run?.kind === 'intro') return null;
  const words = o.words ?? ((t: string) => t);
  const title = words(String(goal.title || run?.name || '').trim()), text = words(String(goal.text ?? '').trim());
  if (!title && !text) return null;
  const count = counted(goal.progress), timed = typeof goal.timeLeft === 'number' && Number.isFinite(goal.timeLeft) && goal.timeLeft > 0;
  const far = o.away !== undefined && Number.isFinite(o.away) && o.away >= 15 ? o.dist(o.away) : '';
  const short = timed ? clockText(goal.timeLeft!) : count?.text ?? far;
  const extra = String(goal.progress ?? '').trim();
  const tail = [extra && extra !== short ? extra : '', far && far !== short ? `${far} away` : ''].filter(Boolean).join(' · ');
  const detail = [title && text !== title ? text : '', tail].filter(Boolean).join(text && !/[.!?]$/.test(text) ? ' · ' : ' ');
  const all = [detail, ...companyOf(goal, run)].filter(Boolean).join('\n');
  return {
    app: 'activities', title: title || text, detail: all || undefined, short: short || undefined,
    glyph: o.glyph ?? 'flag', color: timed && goal.timeLeft! <= 10 ? 'red' : run?.color || 'orange',
    progress: count?.v,
  };
}

export const sameLive = (a: LiveActivity | null | undefined, b: LiveActivity | null | undefined) =>
  a === b || (!!a && !!b && a.title === b.title && a.detail === b.detail && a.short === b.short && a.color === b.color && a.progress === b.progress && glyphKey(a.glyph) === glyphKey(b.glyph));

export const beforeIsland = new Set<() => void>();
