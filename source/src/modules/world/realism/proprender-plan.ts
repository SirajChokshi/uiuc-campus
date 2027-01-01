import type { AssetEntry } from '../../../core/assets.ts';
import { fileOf, isHifi } from '../../../core/stream.ts';
import type { Quality } from '../../../core/types.ts';
import { levelsOf } from '../models.ts';
import { clamp } from '../util.ts';

const MB = 1024 * 1024;

export interface Budget {
  tex: number[];
  siteTex: number;
  perLevel: number;
  tris: number;
  draws: number;
  maxTris: number;
  siteTris: number;
  density: number;
  anisotropy: number;
  shadow: number;
  shadowTris: number;
}

export const BUDGETS: Record<Quality, Budget> = {
  low: { tex: [256, 256, 128], siteTex: 512, perLevel: 3 * MB, tris: 300_000, draws: 120, maxTris: 3000, siteTris: 15_000, density: 2, anisotropy: 2, shadow: 0, shadowTris: 0 },
  medium: { tex: [512, 512, 256], siteTex: 1024, perLevel: 6 * MB, tris: 700_000, draws: 180, maxTris: 12_000, siteTris: 80_000, density: 1.4, anisotropy: 4, shadow: 14, shadowTris: 30_000 },
  high: { tex: [1024, 512, 256], siteTex: 2048, perLevel: 20 * MB, tris: 1_300_000, draws: 240, maxTris: 30_000, siteTris: 200_000, density: 1, anisotropy: 8, shadow: 22, shadowTris: 60_000 },
  ultra: { tex: [2048, 1024, 512], siteTex: 4096, perLevel: 48 * MB, tris: 2_400_000, draws: 320, maxTris: 60_000, siteTris: 400_000, density: 0.7, anisotropy: 16, shadow: 30, shadowTris: 100_000 },
};

export const MERGE_TRIS = 4000;

export interface Level {   level: number; path: string; tris: number; until: number; cap: number;   bytes: number }

const PX = 935;

export function reachOf(r: number, tris: number, density: number) {
  const area = (r * r * 1.5) / Math.max(1, tris * 0.5);
  return clamp((PX * Math.sqrt(area / 0.5)) / density, 8, 400);
}

export const texelsFor = (size: number, d: number) => 2 ** Math.ceil(Math.log2(Math.max(64, (PX * size * 1.5) / Math.max(d, 0.5))));

export function planLevels(e: AssetEntry, scale: number, B: Budget): Level[] {
  const src: NonNullable<AssetEntry['lods']> = (e.lods?.length ? [...e.lods] : [{ level: 0 }]).sort((a, b) => a.level - b.level);
  const size = e.scale?.size_m ?? [1, 1, 1], big = Math.max(...size), r = Math.hypot(...size) / 2;
  const site = Array.isArray(e.extra?.placements);
  const k = Math.max(scale, 0.7), list: Level[] = [];
  for (const { level, until } of levelsOf({ ...e, lods: src }, k)) {
    const path = fileOf(e, level), l = src.find((q) => q.level === level) as { triangles?: number; bytes?: number } | undefined, tris = l?.triangles ?? 0, far = (until / k) * scale;
    const prev = list.at(-1);
    if (prev?.path === path) prev.until = far; else list.push({ level, path, tris, until: far, cap: 0, bytes: l?.bytes || tris * 40 + (isHifi(e) && level === 0 ? 1e6 : 2e5) });
  }
  const end = list.at(-1)!.until, most = site ? B.siteTris : B.maxTris;
  while (list.length > 1 && list[0].tris > most) list.shift();
  let from = 0;
  list.forEach((l, i) => {
    if (i < list.length - 1 && l.tris > 3000) l.until = Math.min(l.until, Math.max(reachOf(r, l.tris, B.density) * (site ? 2 : 1), r * 3));
    if (i < list.length - 1) l.until = Math.min(Math.max(from + 1, l.until), Math.max(from + 1, end - (list.length - 1 - i)));
    const top = site ? Math.max(Math.min(B.siteTex, 256), B.siteTex >> Math.min(i, 2)) : B.tex[Math.min(i, B.tex.length - 1)];
    l.cap = Math.min(top, Math.max(128, texelsFor(big, i ? (from + r * 0.5) * 0.8 : 1)));
    from = l.until;
  });
  return list;
}

export function startupOf(list: readonly Pick<Level, 'level' | 'tris' | 'bytes'>[], site: boolean, hifi = false) {
  let i = list.length - 1;
  const crude = site ? 1500 : 300, most = site ? 700_000 : 300_000;
  if (i > 0 && list[i].tris < crude) {
    const l = list[i - 1];
    if (l.bytes <= most && l.tris <= (site ? 8000 : 2500) && !(hifi && l.level === 0)) i--;
  }
  return i;
}

export function soonOf([w, h, d]: readonly number[], scale: number) {
  const across = Math.max(Math.min(w, d, h) * 2, Math.max(w, h, d) * 0.6);
  return clamp(across * 30, 60, 200) * scale;
}

export function shareTexels(images: readonly { w: number; h: number; minor: boolean; cap?: number }[], cap: number, limit: number): number[] {
  const fit = (m: { w: number; h: number }, c: number) => Math.min(c, Math.sqrt(m.w * m.h));
  const caps = images.map((m) => fit(m, m.minor && cap > 512 ? Math.min(cap / 2, m.cap ?? cap) : Math.min(cap, m.cap ?? cap)));
  const bytes = () => caps.reduce((s, c) => s + texBytes(c, c), 0);
  for (let guard = 0; bytes() > limit && guard < 64; guard++) {
    let k = 0;
    caps.forEach((c, i) => { if (c * (images[i].minor ? 1.5 : 1) > caps[k] * (images[k].minor ? 1.5 : 1)) k = i; });
    if (caps[k] <= 128) break;
    caps[k] /= 2;
  }
  return caps;
}

export const texBytes = (w: number, h: number) => (w * h * 16) / 3;

export interface Rung { until: number; tris: number;   draws: number; used?: number }
export interface Choice { d: number; rungs: readonly Rung[]; at: number; was: number }

export function levelAt(rungs: readonly { until: number }[], d: number, was = -1) {
  let i = 0;
  while (i < rungs.length - 1 && d > rungs[i].until) i++;
  if (was >= 0 && i !== was) {
    if (was === i - 1 && d <= rungs[was].until * 1.08) return was;
    if (was === i + 1 && d >= rungs[i].until * 0.95) return was;
  }
  return i;
}

const pushed = (d: number, f: number) => (f === 1 ? d : d + Math.max(0, d - 3) * (f - 1));

export function fitView(picks: Choice[], tris: number, draws: number, held = 1) {
  const fits = (f: number) => {
    let t = 0, n = 0;
    const lit: Rung[] = [];
    for (const p of picks) {
      const r = p.rungs[levelAt(p.rungs, pushed(p.d, f), p.was)];
      t += r.tris;
      if (!r.used) { r.used = 1; lit.push(r); n += r.draws; }
    }
    for (const r of lit) r.used = 0;
    return t <= tris && n <= draws;
  };
  let f = 1;
  if (picks.length && !fits(1)) {
    let lo = 1, hi = 1.25;
    while (hi < 12 && !fits(hi)) { lo = hi; hi *= 1.4; }
    for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (fits(m)) hi = m; else lo = m; }
    f = hi;
  }
  if (held > f && held < f * 1.15) f = held;
  for (const p of picks) p.at = levelAt(p.rungs, pushed(p.d, f), p.was);
  return f;
}
