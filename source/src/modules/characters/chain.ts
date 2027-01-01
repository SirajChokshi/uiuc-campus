import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { recovery, waitAfter } from '../../core/recovery.ts';
import type { Piece } from './authored.ts';
import { classify } from './classify.ts';
import type { Rig } from './rig.ts';
import { SURF, roleOf } from './roles.ts';
import { LIMITS, MIDDLE_MOST, SLACK, control, specOf } from './spec.ts';
import { FIBRES } from './spec-surface.ts';
import { triangles, type Attr } from './surface-read.ts';

export function spareLevel(e: AssetEntry, levels: number[], player: boolean): number | undefined {
  if (!specOf(e) || levels.length !== 3) return undefined;
  const [near, mid, far] = levels;
  const fits = (e.lods ?? []).filter((l) => {
    const t = l.triangles ?? 0;
    if (!l.path || !t || levels.includes(l.level)) return false;
    return player ? l.level > near && l.level < mid && t <= LIMITS.player.tiers[1].triangles * SLACK
      : l.level > mid && l.level < far && t <= LIMITS.pedestrian.tiers[2].triangles * SLACK && t <= MIDDLE_MOST;
  }).sort((a, b) => a.level - b.level);
  return fits[0]?.level;
}

const crowdLook = new WeakMap<THREE.BufferGeometry, Float32Array>();
export const lookOf = (g: THREE.BufferGeometry) => crowdLook.get(g) ?? null;

export function dropLook(pieces: readonly Piece[]) { for (const p of pieces) crowdLook.delete(p.geometry); }

export function noteLook(pieces: Piece[], sources: THREE.BufferGeometry[], rig: Rig, hints?: unknown) {
  pieces.forEach(({ geometry: g, material: m }, k) => {
    const src = sources[k]?.attributes._surf as Attr | undefined, given = src?.itemSize === 4 ? src : undefined, n = g.attributes.position.count;
    const hint = hints && typeof hints === 'object' && Object.hasOwn(hints, m.name) ? (hints as Record<string, unknown>)[m.name] : undefined;
    const { role, stated, kit } = roleOf(m, hint), S = new Float32Array(n * 4);
    const typed = !given && stated;
    const hair = role === 'cards' || role === 'fringe' || role === 'lashes' || (!!given && (m.alphaTest > 0 || m.transparent) && /hair|brow|lash|beard|strand/i.test(m.name));
    let mixed = false;
    if (given && !hair) for (let i = 0; i < n; i++) {
      S[i * 4] = Math.min(Math.round((given.getX(i) * 255) / 16), SURF.hair); S[i * 4 + 2] = given.getZ(i); S[i * 4 + 3] = given.getW(i);
      if (S[i * 4] > 0) mixed = true;
    }
    if (!hair && !mixed) {
      const was = given ? S.slice() : null;
      classify(g, triangles(g), m, rig, given ? (role === 'scan' ? 'scan' : 'mixed') : role === 'cornea' ? 'eye' : role, !given && stated, S, !given && kit);
      if (was) for (let i = 0; i < n; i++) { S[i * 4 + 2] = was[i * 4 + 2]; S[i * 4 + 3] = was[i * 4 + 3]; }
    }
    const x = m.userData, sheen = control(x, 'sheen'), scatter = Math.min(control(x, 'scatter'), 1);
    const phys = m as THREE.MeshPhysicalMaterial, gloss = phys.sheen > 0 && phys.sheenColor ? Math.max(phys.sheenColor.r, phys.sheenColor.g, phys.sheenColor.b) * phys.sheen : 0;
    for (let i = 0; i < n * 4; i += 4) {
      const kind = hair ? SURF.hair : S[i], f = FIBRES[kind] ?? 0, eye = kind === SURF.eye;
      S[i] = (kind === SURF.skin || eye ? scatter : 0);
      S[i + 1] = Math.min(1, (gloss > 0.01 && f > 0.01 ? Math.min(1.3, 0.5 + gloss) : mixed || typed || hair ? f : f * 0.7) * sheen);
      S[i + 2] = hair ? (given ? given.getZ(i / 4) : 0.8) : S[i + 2];
      S[i + 3] = eye ? 0.5 : hair ? 0.75 : kind === SURF.hair ? Math.max(S[i + 3], 0.68) : S[i + 3];
    }
    crowdLook.set(g, S);
  });
}

const BRIDGE = 22;
export function bridgeFor<P>(m: { spare?: number; lods: Map<number, P>; load(l: number): Promise<P | null> }, d: number, was: boolean): number | undefined {
  if (m.spare === undefined || d < BRIDGE * (was ? 0.9 : 1)) return undefined;
  if (m.lods.has(m.spare)) return m.spare;
  const a = asked.get(m);
  if (!a || recovery.now() >= a.at) {
    const now = { n: a?.n ?? 0, at: Infinity };
    asked.set(m, now);
    void m.load(m.spare).then((p) => { if (p) asked.delete(m); else now.at = recovery.now() + waitAfter(++now.n); });
  }
  return undefined;
}
const asked = new WeakMap<object, { n: number; at: number }>();
