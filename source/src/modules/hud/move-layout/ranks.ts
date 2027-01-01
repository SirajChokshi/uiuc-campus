import type { Rule } from './solve.ts';

export type Rank = Rule;
const stay = (rank: number): Rank => ({ rank, fixed: true });

const TABLE: [string, Rank][] = [
  ['.gc-chase, .gc-stars', stay(100)],
  ['.fr-card', stay(96)],
  ['.gc-obj', stay(94)],
  ['.gc-bl > *', stay(92)],
  ['.gc-speedo', stay(90)],
  ['.gc-clockrow, .gc-money, .gc-delta', stay(88)],
  ['.gc-bc', { rank: 86, reach: 0.12, axis: 'y' }],
  ['.td-dock', { rank: 84, reach: 0.1, axis: 'y' }],
  ['.gc-pursuit-call', { rank: 82, reach: 0.12, axis: 'y', shrink: [0.5, 0] }],
  ['.td-call', { rank: 80, reach: 0.12, axis: 'y' }],
  ['[data-encounter], .pt-top, .ex-compass, .skate-now, .sv, .tr-ride > .tr-card:first-child', { rank: 72, reach: 0.14, axis: 'y', shrink: [0.5, 0] }],
  ['.pt-meter', { rank: 72, reach: 0.12, shrink: [0.5, 0.5] }],
  ['.quadlife-ui > :nth-child(2)', { rank: 76, reach: 0.14, axis: 'y', shrink: [0.5, 0] }],
  ['.quadlife-ui > :first-child > :has(> canvas)', stay(74)],
  ['.quadlife-ui > :first-child > *', { rank: 70, reach: 0.12, axis: 'y', shrink: [0.5, 0] }],
  ['.gm-live, .gcr-panel, .jobs-panel, .skate-challenge, .rt, .gm.ex', stay(70)],
  ['.rt-side, .ex-sheet, [data-veo], [data-garage], [data-skate=score]', { rank: 68, reach: 0.1, axis: 'y', shrink: [1, 1] }],
  ['.pt-hint', { rank: 66, reach: 0.14, axis: 'y' }],
  ['.gc-banner', { rank: 64, reach: 0.15, axis: 'y', shrink: [0.5, 0.5] }],
  ['.gcr-split', { rank: 33, reach: 0.14, axis: 'y', drop: true }],
  ['.gm-pop, .gcr-call, .rt-call, .pt-call, .skate-call, .quadlife-ui > :nth-child(3)', { rank: 60, reach: 0.2, axis: 'y', shrink: [0.5, 0.5] }],
  ['.gm, .gcr-results', { rank: 56, reach: 0.12, axis: 'y', shrink: [0, 0] }],
  ['.tr-wait', { rank: 56, reach: 0.14, axis: 'y', shrink: [0.5, 0] }],
  ['.gc-play-toasts, .gc-update', { rank: 54, reach: 0.16, axis: 'y', shrink: [1, 0] }],
  ['.gc-find', { rank: 50, reach: 0.1, axis: 'y', shrink: [1, 1] }],
  ['.tr-sight', { rank: 48, reach: 0.22, axis: 'y', drop: true }],
  ['.gct-meter', { rank: 46, reach: 0.16, axis: 'y', drop: true }],
  ['.gc-effects, .tr-hints, .quadlife-ui > :nth-child(4)', { rank: 42, reach: 0.14, axis: 'y', drop: true }],
  ['.gc-radio, .gcs-radio', { rank: 35, reach: 0.14, axis: 'y', shrink: [0.5, 0], drop: true }],
  ['.gc-hints, .gc-lessons, [data-skate=keys], .leave-hint', { rank: 30, reach: 0.1, axis: 'y', drop: true }],
];
export const other: Rank = { rank: 40, reach: 0.14, axis: 'y' };
export const CALLOUT: Rank = { rank: 60, reach: 0.2, axis: 'y', shrink: [0.5, 0.5] };
export const GAUGE: Rank = { rank: 68, reach: 0.12, shrink: [0.5, 0.5] };
export const COUNTDOWN: Rank = stay(66);

export const CUES = '.fr-host, .fr-layer';
export const SKIP = `${CUES}, .fr, [data-melee], .gc-wpin, .gc-bark, .gc-tocar, .gc-pursuer, .gc-hurt, .gc-fade, .gc-screens, .gc-menu-toasts, .gc-fixture, .td-edge, .td-ghost, .tr-cap, .pt-arrow, .pt-edge, .gcr-tag, [data-blackout], .gct, style, script, link, template`;
export const STACKS = '.gc-tl, .gc-tr, .gc-bl, .gc-br, .gc-pursuit, .tr-ride';

export const FADE: Record<string, number> = { 'gc-sub': 0.6 };
export const SOFT = '.gc-radio, .gc-pursuit-call, .td-call, .gc-pursuit > .gc-chase';

const known = new WeakMap<Element, { cls: string; r: Rank | null }>();
export function rankOf(e: Element): Rank | null {
  const cls = e.getAttribute('class') ?? '', k = known.get(e);
  if (k && k.cls === cls) return k.r;
  let r: Rank | null = null;
  for (const [sel, v] of TABLE) if (e.matches(sel)) { r = v; break; }
  known.set(e, { cls, r });
  return r;
}
