




export const PARTS = ['walls', 'skip', 'cull', 'tris'] as const;
export type Part = (typeof PARTS)[number];
const USUAL: Record<Part, boolean> = { walls: true, skip: true, cull: false, tris: false };

export const inmask = {
  on: { ...USUAL },
  usual: { ...USUAL },
  stats: { frames: 0, skipped: 0, looks: 0, tris: 0, gatherMs: 0, kTris: 0, kCut: 0, kDropped: 0 },
};

export function configure(spec: string | null) {
  const list = (spec ?? '').split(',').map((p) => p.trim()).filter(Boolean), none = list.includes('off') || list.includes('0');
  for (const p of PARTS) inmask.on[p] = !none && !list.includes(`-${p}`) && (USUAL[p] || list.includes(`+${p}`) || list.includes(p) || list.includes('all'));
}

export const crossing = () => !!(globalThis as { __door?: { view?: unknown } }).__door?.view;

(globalThis as { __inmask?: typeof inmask }).__inmask = inmask;
