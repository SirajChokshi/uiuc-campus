

export const PARTS = ['walls', 'lamps', 'handoff', 'gloss'] as const;
export type Part = (typeof PARTS)[number];

export const inroom = {
  on: Object.fromEntries(PARTS.map((p) => [p, true])) as Record<Part, boolean>,
  stats: { frames: 0, culled: 0, copies: 0, walls: 0, cullMs: 0, lamps: 0, folded: 0 },
};

export const crossing = () => !!(globalThis as { __door?: { view?: unknown } }).__door?.view;

export function configure(spec: string | null) {
  const list = (spec ?? '').split(',').filter(Boolean);
  for (const p of PARTS) inroom.on[p] = !(list.includes('off') || list.includes('0') || list.includes(`-${p}`));
}
(globalThis as { __inroom?: typeof inroom }).__inroom = inroom;
