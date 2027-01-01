import type { Grower } from '../realism/planting-grow.ts';

type V = [number, number, number];
export type VineModel = 'leaf_curtain' | 'leaf_curtain_pied' | 'leaf_spill_pied' | 'leaf_mound' | 'leaf_mound_pied' | 'leaf_spike';
const CURTAIN: V = [1.1, 1.2, 0.2], SPILL: V = [1.1, 0.45, 0.2], MOUND: V = [0.7, 0.6, 0.7];
export const VINE_MODELS: Record<VineModel, { size: V; lum: number; casts: boolean }> = {
  leaf_curtain: { size: CURTAIN, lum: 0.085, casts: false },
  leaf_curtain_pied: { size: CURTAIN, lum: 0.12, casts: false },
  leaf_spill_pied: { size: SPILL, lum: 0.12, casts: false },
  leaf_mound: { size: MOUND, lum: 0.085, casts: true },
  leaf_mound_pied: { size: MOUND, lum: 0.12, casts: true },
  leaf_spike: { size: MOUND, lum: 0.12, casts: true },
};

export interface Vines { drop?: number; pied?: boolean; bare?: boolean }
type Hung = { model: string; vines?: Vines; spill?: Vines };
const LONG = 0.7;

export const spillModel = (v: Vines): VineModel | undefined => ((v.drop ?? 0) > LONG ? (v.pied ? 'leaf_curtain_pied' : 'leaf_curtain') : v.pied ? 'leaf_spill_pied' : undefined);
export function potModels(v: Vines | undefined): { body?: VineModel; fall?: VineModel; spike?: VineModel } {
  if (!v) return {};
  return { body: v.pied ? 'leaf_mound_pied' : 'leaf_mound', ...(v.drop && { fall: v.pied ? 'leaf_curtain_pied' : 'leaf_curtain' }), ...(!v.bare && { spike: 'leaf_spike' }) };
}
export function vineModels(p: Hung): VineModel[] {
  const { body, fall, spike } = p.model === 'pot' ? potModels(p.vines) : {};
  return [p.spill && spillModel(p.spill), body, fall, spike].filter((m): m is VineModel => !!m);
}
export const isPied = (m: string) => m.endsWith('_pied');

const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const by = <T>(l: number, ...v: T[]) => v[Math.min(l, v.length - 1)];
const TAU = Math.PI * 2;

function strand(g: Grower, l: number, o: V, c: number, s: number, len: number, pied: boolean) {
  const face: V = [c, 0.5, s];
  if (!pied) {
    const n = Math.max(1, Math.ceil(len / by(l, 0.45, 0.7, 1.3))), seg = len / n;
    for (let i = 0; i < n; i++) {
      const at: V = [o[0] + c * 0.1 + g.u(-0.03, 0.03), o[1] - i * seg * 0.95, o[2] + s * 0.1];
      g.card(l === 0 && g.r() < 0.4 ? 'ivy_b' : 'trail', i ? at : o, [c * (i ? 0.04 : 0.3), -1, s * (i ? 0.04 : 0.3)], seg * 1.2, face, { segs: by(l, i ? 2 : 3, 1), bend: i ? 0 : by(l, 0.4, 0), own: 0.4, dark: 0.85, gain: g.vary(0.15, 0.1) }, by(l, 1, 1.2, 1.5));
    }
    return;
  }
  const size = by(l, 0.22, 0.3, 0.42), n = Math.max(1, Math.round(len / (size * 0.7)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, off = 0.1 + g.u(0, 0.05), w = g.u(-0.06, 0.06);
    g.patch('pied_ivy', [o[0] + c * off - s * w, o[1] - t * len, o[2] + s * off + c * w], [-s * g.u(-0.5, 0.5), -1, c * g.u(-0.5, 0.5)], size * (1.15 - 0.5 * t), norm([c + g.u(-0.4, 0.4), 0.5, s + g.u(-0.4, 0.4)]), { own: 0.35, gain: g.u(0.8, 1.1) });
  }
}

function curtain(g: Grower, l: number, H: number, pied: boolean) {
  g.sway = 0.012; g.gloss = 0.35;
  g.out = (p) => norm([p[0] * 0.2, 0.55, 1]);
  g.open = (p) => Math.max(0.6, Math.min(1, 1 + p[1] * 0.4));
  const leaf = pied ? 'pied_ivy' : 'ivy_a', n = by(l, 16, 9, 5), ph = g.u(0, 6);
  for (let i = 0; i < n; i++) {
    const x = ((i + g.u(0.2, 0.8)) / n - 0.5) * 1.15, swell = 0.8 + 0.2 * Math.sin(x * 5 + ph), a = g.u(-0.3, 0.3);
    strand(g, l, [x, 0.08, -0.04], Math.sin(a), Math.cos(a), H * swell * g.u(0.65, 1.15), pied);
  }
  const m = by(l, 10, 5, 3);
  for (let i = 0; i < m; i++) {
    const x = ((i + 0.5) / m - 0.5) * 1.1 + g.u(-0.05, 0.05), lip = i % 2 === 0;
    g.patch(leaf, [x, lip ? 0.07 : -H * g.u(0.15, 0.35), lip ? 0 : 0.05], lip ? [g.u(-0.6, 0.6), -0.3, 1] : [g.u(-0.5, 0.5), -1, 0], by(l, 0.28, 0.38, 0.5), lip ? norm([0, 1, 0.6]) : norm([0, 0.4, 1]), { own: 0.4, gain: lip ? 1 : 0.8 });
  }
}

const around = (g: Grower) => {
  g.sway = 0.015; g.gloss = 0.3;
  g.out = (p) => norm([p[0], 0.3 + Math.max(0, p[1]) * 0.5, p[2]]);
  g.open = (p) => Math.max(0.6, Math.min(1, 0.85 + p[1] * 0.5));
};

function mound(g: Grower, l: number, pied: boolean) {
  around(g);
  const R = 0.35, n = by(l, 16, 10, 6);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.u(-0.2, 0.2), c = Math.cos(a), s = Math.sin(a);
    strand(g, l, [c * R * 0.85, 0.1, s * R * 0.85], c, s, g.u(0.25, 0.4), pied);
  }
  const m = by(l, 26, 12, 6);
  for (let i = 0; i < m; i++) {
    const f = Math.sqrt((i + 0.5) / m), a = i * 2.4, c = Math.cos(a), s = Math.sin(a), y = 0.08 + 0.22 * (1 - f * f);
    g.patch(pied ? 'pied_ivy' : 'ivy_a', [c * R * f, y, s * R * f], [c, -0.3, s], by(l, 0.3, 0.4, 0.55), norm([c * f, 1, s * f]), { own: 0.4, gain: g.u(0.85, 1.1) });
  }
}

export const VINE_GEN: Record<VineModel, (g: Grower, l: number) => void> = {
  leaf_curtain: (g, l) => curtain(g, l, 1.2, false),
  leaf_curtain_pied: (g, l) => curtain(g, l, 1.2, true),
  leaf_spill_pied: (g, l) => curtain(g, l, 0.45, true),
  leaf_mound: (g, l) => mound(g, l, false),
  leaf_mound_pied: (g, l) => mound(g, l, true),
  leaf_spike(g, l) {
    around(g);
    for (let i = 0; i < by(l, 9, 5, 3); i++) {
      const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), lean = g.u(0.15, 0.5);
      g.card('grass_a', [c * 0.05, 0, s * 0.05], [c * lean, 1, s * lean], g.u(0.5, 0.68), i % 2 ? [c, 0.2, s] : [-s, 0.2, c], { segs: by(l, 3, 2, 1), bend: i % 2 ? 0.25 : 0, own: 0.2, dark: 0.6, sway: 0.03 }, by(l, 1.1, 1.4, 1.8));
    }
  },
};
