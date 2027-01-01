import type { Ctx } from '../../../core/types.ts';
import type { Kit, LiveActivity, Notice, PhoneApp, PhonePrefs, PhoneService } from './api.ts';

export interface Posted extends Notice { id: string; at: number; hour: number }

export interface OS {
  ctx: Ctx;
  phone: PhoneService;
  ui: Kit;
  apps: Map<string, PhoneApp>;
  shown(): PhoneApp[];
  notices: Posted[];
  lives: Map<string, LiveActivity>;
  version: number;
  bump(): void;
  calm(): boolean;
  openNotice(n: Posted): void;
  still: boolean;
  persist: boolean;
}

export const safe = <T>(f: () => T, fallback: T): T => { try { return f(); } catch (e) { console.error('[phone]', e); return fallback; } };

export const DEFAULT_PREFS: PhonePrefs = { appearance: 'auto', wallpaper: 'campus', quiet: false, sounds: true };

export function arrange(apps: Iterable<PhoneApp>) {
  const list = [...apps].filter((a) => !a.available || safe(() => a.available!(), false)).sort((a, b) => (a.order ?? 50) - (b.order ?? 50) || a.name.localeCompare(b.name));
  const dock = list.filter((a) => a.dock).slice(0, 4);
  return { dock, grid: list.filter((a) => !dock.includes(a)) };
}

export const badgeOf = (a: PhoneApp) => (a.badge ? Math.max(0, Math.floor(safe(() => a.badge!(), 0) || 0)) : 0);

export function lookAt(pref: PhonePrefs['appearance'], hour: number, night?: number): 'light' | 'dark' {
  if (pref !== 'auto') return pref;
  return (night !== undefined ? night > 0.5 : hour < 6.5 || hour >= 19) ? 'dark' : 'light';
}

export function banners(n: Notice, s: { quiet: boolean; idle: boolean; open: boolean }) {
  if (n.level === 'passive') return false;
  if (n.level === 'urgent') return true;
  if (s.quiet) return false;
  return s.open || s.idle;
}

export const viewing: { thread: string | null } = { thread: null };
