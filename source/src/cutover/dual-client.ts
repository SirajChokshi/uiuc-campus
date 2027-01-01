import { awakeTimeout } from '../core/awake.ts';
import { engineLower } from './dual-learn.ts';
import { rememberLower } from '../core/quality.ts';
import type { Quality } from '../core/types.ts';
import type { Dual } from './dual-entry.ts';

type Any = any;

const START_MS = 30000;
const WEBGL = 'commons-campus.webgl';

export const dual: Dual | null = typeof window !== 'undefined' && (window as Any).__dual?.client === 'new' ? (window as Any).__dual : null;

interface Guard {
  leaving: boolean;
  readonly watching: boolean;
  fallback(reason: string, force?: boolean): boolean;
  create(canvas: HTMLCanvasElement, antialias: boolean): Promise<unknown>;
  lost?(message: string, why?: string): void;
  next?(): URL;
  leave?(reason: string): void;
}

let guard: Guard | null = null;
const hang = () => new Promise<never>(() => {});

export function gpuFailed(why: string) {
  if (!dual || !guard || guard.leaving) return;
  guard.fallback(why, true);
}

export function failed(why: string) {
  if (!dual) return;
  const g = guard;
  if (g?.leaving) return;
  let url = new URL(location.href);
  if (g?.next && g.leave) {
    try { g.leave(why); url = g.next(); } catch {   }
  }
  dual.leave(why, url);
}

export function attachDual(of: Pick<Guard, 'leaving' | 'watching' | 'fallback'>) {
  if (!dual) return;
  const g = of as unknown as Guard;
  guard = g;
  dual.fail = failed;
  if (dual.webgl) return;
  const give = g.fallback.bind(g);
  g.fallback = (reason, force) => {
    const was = g.leaving, went = give(reason, force);
    if (went && !was) {
      let noted = false;
      try { noted = !!sessionStorage.getItem(WEBGL); } catch {   }
      if (!noted) dual.mark(reason);
    }
    return went;
  };
  if (g.lost) g.lost = (message) => { g.fallback(`device lost: ${message}`, true); };
  const create = g.create.bind(g);
  g.create = async (canvas, antialias) => {
    const stop = awakeTimeout(() => gpuFailed('init timed out'), START_MS);
    try {
      const r = await create(canvas, antialias);
      if (!g.watching) { gpuFailed('no adapter'); return hang(); }
      return r;
    } finally { stop(); }
  };
}

export const dualTier = (): Quality | undefined => (dual?.auto ? dual.tier : undefined);

export const dualLower = (q: Quality) => (dual ? engineLower(q) : rememberLower(q));

export function dualFailed(e: unknown, gpu: boolean): boolean {
  if (!dual || !guard) return false;
  if (guard.leaving) return true;
  const why = `startup failed: ${(e as Error)?.message ?? e}`;
  if (gpu && !dual.webgl) gpuFailed(why); else failed(why);
  return true;
}
