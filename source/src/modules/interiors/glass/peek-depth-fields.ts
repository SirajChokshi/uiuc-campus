import type { PeekSite, PeekWindow } from './peek-api.ts';

export const PRESS_MOST = 2;

const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const pressed = (w: PeekWindow | undefined) => w?.press !== undefined;

export function depthFits(s: PeekSite) {
  const p: unknown = s?.pane;
  if (p !== undefined && !(Array.isArray(p) && p.length === 3 && p.every((v) => fin(v) && v >= 0 && v <= 1))) return false;
  return !Array.isArray(s?.windows) || s.windows.every((w) => !pressed(w) || (fin(w.press) && w.press >= 0 && w.press <= PRESS_MOST));
}
