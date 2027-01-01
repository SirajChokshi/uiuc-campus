import { isKit, kitLimit } from './kit/format.ts';

export const specOf = (e: { extra?: Record<string, unknown> } | undefined) => (Number(e?.extra?.character_spec) >= 1 ? 1 : 0);

export const JOINTS: Record<string, string | null> = (() => {
  const j: Record<string, string | null> = { root: null };
  const chain = (from: string, ...names: string[]) => { for (const n of names) { j[n] = from; from = n; } };
  chain('root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head');
  for (const s of ['l', 'r']) {
    chain('spine_03', `clavicle_${s}`, `upperarm_${s}`, `lowerarm_${s}`, `hand_${s}`);
    for (const f of ['thumb', 'index', 'middle', 'ring', 'pinky']) chain(`hand_${s}`, `${f}_01_${s}`, `${f}_02_${s}`, `${f}_03_${s}`);
    chain('pelvis', `thigh_${s}`, `calf_${s}`, `foot_${s}`, `ball_${s}`);
  }
  return j;
})();

export const CARD = { lash: 0, infer: 160, curl: 192, alongU: 224, strand: 255 } as const;

export const KINDS = ['cloth', 'denim', 'knit', 'leather', 'nylon', 'hard', 'poplin', 'skin', 'eye', 'hair'] as const;

export const SURFACES: readonly string[] = [...KINDS, 'cards', 'fringe', 'lashes', 'cornea', 'wet', 'shade', 'iris', 'mixed', 'scan'];

export const HAIR_NAME = /hair|brow|lash|beard|strand/i;

export const CONTROLS = { detail: [0, 2, 1], scatter: [0, 2, 1], sheen: [0, 2, 1], iris_ratio: [0.3, 0.6, 0.44] } as const;
export type Control = keyof typeof CONTROLS;
export function control(x: Record<string, unknown> | undefined, k: Control): number {
  const [lo, hi, d] = CONTROLS[k], v = x?.[k];
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
}
export const hasControl = (x: Record<string, unknown> | undefined) => x?.packed === 'orc';

export interface LevelLimit { name: string; triangles: number; draws: number;   texels: number; edge: number }
const L = (name: string, triangles: number, draws: number, texels: number, edge: number): LevelLimit => ({ name, triangles, draws, texels, edge });
const CROWD = L('crowd', 3000, 1, 0.4, 512);

export const LIMITS = {
  player: { mb: 18, hero: L('hero', 200000, 10, 24, 2048), heroHigh: L('hero', 200000, 10, 24, 2048), heroMB: 18,
    tiers: [L('near', 200000, 10, 24, 2048), L('bridge', 30000, 3, 3, 1024), L('middle', 15000, 3, 2, 1024), CROWD] },
  pedestrian: { mb: 3, hero: L('hero', 80000, 4, 8, 2048), heroHigh: L('hero', 50000, 4, 5, 2048), heroMB: 8,
    tiers: [L('near', 50000, 3, 5, 2048), L('middle', 12000, 2, 1.5, 1024), L('lower', 6000, 2, 0.5, 512), CROWD] },
};
export const SLACK = 1.05, MIDDLE_MOST = 15000;

export const classOf = (e: { extra?: Record<string, unknown>; subcategory?: string }) => ((e.extra?.role ?? e.subcategory) === 'player' ? 'player' : 'pedestrian');

type LodLike = { triangles?: number; texels?: number; texels_at?: Record<string, number> };
export function tierFor(e: Parameters<typeof classOf>[0], chain: LodLike[], i: number): LevelLimit {
  const k = classOf(e), t = LIMITS[k].tiers, last = chain.length - 1;
  if (isKit(e)) {
    const at = i === last && last > 0 ? 2 : Math.min(i, 1), base = t[at === 2 ? 3 : at], q = kitLimit(at);
    return L(base.name, q.triangles, q.draws, q.texels, base.edge);
  }
  if (i === last && last > 0) return t[3];
  if (i === 0) return t[0];
  if (k === 'player') return (chain[i].triangles ?? 0) > MIDDLE_MOST ? t[1] : t[2];
  return i === 1 ? t[1] : t[2];
}
export function earnedEdge(e: Parameters<typeof classOf>[0], chain: LodLike[], i: number): number {
  if (!specOf(e) || i < 0) return 0;
  const t = tierFor(e, chain, i), l = chain[i], held = l.texels_at?.[t.edge] ?? l.texels;
  return held && held <= t.texels * 1e6 * SLACK ? t.edge : 0;
}

export type ExtraKind = 'jaw' | 'eye' | 'lid' | 'brow' | 'mouth' | 'twist' | 'sway';
export interface ExtraJoint {
  kind: ExtraKind;
  parents: readonly string[];
  side: 'l' | 'r' | null;
  pair: string | null;
  chain?: string;
  link?: number;
}

export const EXTRA_JOINTS = (() => {
  const named: Record<string, ExtraJoint> = { jaw: { kind: 'jaw', parents: ['head'], side: null, pair: null } };
  const two = (base: string, kind: ExtraKind, parent: (s: string) => string) => {
    for (const s of ['l', 'r'] as const) named[`${base}_${s}`] = { kind, parents: [parent(s)], side: s, pair: `${base}_${s === 'l' ? 'r' : 'l'}` };
  };
  const face: [string, ExtraKind][] = [['eye', 'eye'], ['lid_upper', 'lid'], ['lid_lower', 'lid'], ['brow_inner', 'brow'], ['brow_outer', 'brow'], ['mouth_corner', 'mouth']];
  for (const [n, k] of face) two(n, k, () => 'head');
  two('lowerarm_twist', 'twist', (s) => `lowerarm_${s}`);
  return { named, sway: { pattern: /^sway_([a-z0-9]+)_0([1-3])$/, parents: Object.keys(JOINTS) as readonly string[], chains: 4, links: 3 } };
})();

export function extraJoint(name: string | undefined | null): ExtraJoint | null {
  if (typeof name !== 'string') return null;
  if (Object.hasOwn(EXTRA_JOINTS.named, name)) return EXTRA_JOINTS.named[name];
  const m = EXTRA_JOINTS.sway.pattern.exec(name);
  if (!m) return null;
  const link = Number(m[2]);
  return { kind: 'sway', parents: link === 1 ? EXTRA_JOINTS.sway.parents : [`sway_${m[1]}_0${link - 1}`], side: null, pair: null, chain: m[1], link };
}
