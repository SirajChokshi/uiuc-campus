import type { Act, Context } from './scheme.ts';
import { peaceful } from '../peaceful.ts';
import { peacefulSlices, type Marks } from '../../modules/hud/peaceful-wheel/filter.ts';

export interface Slice {
  id: string;
  label: string;
  detail?: string;
  icon: string;
  color?: string;
  off?: string;
  on?: boolean;
  act?: Act;
  run?: () => void;
  order?: number;
  short?: string;
  badge?: string;
  confirm?: string;
  rough?: Marks['rough'];
  theft?: Marks['theft'];
  play?: Marks['play'];
  activity?: Marks['activity'];
}

export type Page = 'actions' | 'radio' | 'pack';
export type Source = (c: Context, page: Page) => Slice[];

const sources = new Set<Source>();

export function addSlices(s: Source) { sources.add(s); return () => { sources.delete(s); }; }

export function slicesFor(c: Context, page: Page): Slice[] {
  const out: Slice[] = [];
  for (const s of sources) try { out.push(...s(c, page)); } catch (e) { console.warn('[controls] wheel', e); }
  if (peaceful()) return peacefulSlices(out, c, page);
  const last = new Map<string, Slice>();
  for (const s of out) if (s) last.set(s.id, s);
  return [...last.values()].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
}
