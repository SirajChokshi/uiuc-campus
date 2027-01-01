

export const PARTS = ['door', 'sky'] as const;
export type Part = (typeof PARTS)[number];

export const doorexpo = {
  on: { door: true, sky: true } as Record<Part, boolean>,
  tune: {
    fade: 0.35, back: 0.7,
    from: 0.6,
    arrived: 10,
    lift: 0.7, low: 0.1, high: 0.6,
    open: 1.5,
  },
  stats: { entered: 0, left: 0, mixed: 0, share: 0, phase: 'idle' as string, lift: 0, sky: 0, lent: 0, matched: 0 },
  found: null as null | (() => Promise<number[]>),
};

export function configure(spec: string | null) {
  const list = (spec ?? '').split(',').filter(Boolean);
  for (const p of PARTS) doorexpo.on[p] = !(list.includes('off') || list.includes('0') || list.includes(`-${p}`));
}
(globalThis as { __doorexpo?: typeof doorexpo }).__doorexpo = doorexpo;

const G = globalThis as { __door?: { view?: { live?: boolean; spec?: Record<string, unknown> } | null }; __doorlight?: { usable?: boolean; occupied?: boolean } };
export const doorView = () => { const v = G.__door?.view; return v?.live ? v : null; };
export const occupied = () => !!(G.__doorlight?.usable && G.__doorlight.occupied);
