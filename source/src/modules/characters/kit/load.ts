import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { Backoff, STALLED, watchdog } from '../../../core/recovery.ts';
import type { Model, Piece } from '../authored.ts';
import { settleFace } from '../climb/shade/face-form.ts';
import { rebindAway } from '../hillclimb/fzdrive-rebind.ts';
import { loadedPeople } from '../hillclimb/mem-folk.ts';
import { offerOuter } from '../rendering/outer.ts';
import type { Rig } from '../rig.ts';
import { shadingOn } from '../shading.ts';
import { KitLevel } from './assemble.ts';
import { dressKit } from './dye-mask.ts';
import type { CrowdKit } from './format.ts';
import { hairOf } from './hair.ts';
import { familyOf } from './look.ts';
import { readMask } from './mask.ts';
import { mergeKit } from './merge.ts';

interface Bound { pieces: Piece[]; scale: number; top: number }
export interface KitLoading {
  assets: Assets; e: AssetEntry; m: Model; kit: CrowdKit; rig: Rig; spec: boolean;
  booting: () => boolean;
  bind: (g: GLTF, dress: boolean, look?: 'body' | 'crowd') => Bound | null;
  scale: (top: number, scale: number) => number;
}

export function kitLoader({ assets, e, m, kit, rig, spec, booting, bind, scale }: KitLoading): { load: Model['load']; missed: Backoff } {
  const pending = new Map<number, Promise<Piece[] | null>>(), missed = new Backoff(), lods = m.lods, maskless = new Map<string, number>();
  const load = (level: number): Promise<Piece[] | null> => {
    const have = pending.get(level), key = `${level}`;
    if (have) return have.then((q) => { if (q) lods.set(level, q); return q; });
    if (missed.resting(key)) return Promise.resolve(null);
    const lost = () => { pending.delete(level); missed.fail(key); return null; };
    const boot = booting(), stop = new AbortController(), calm = boot ? undefined : watchdog(STALLED * 2000 * 2 ** Math.min(missed.count(key), 3), () => stop.abort());
    const p: Promise<Piece[] | null> = assets.gltf(e.id, level, boot ? undefined : stop.signal).finally(() => calm?.()).then(async (g) => {
      if (!g) return lost();
      try {
        const dress = shadingOn() && level !== m.far, look = spec && shadingOn() ? (level === m.far ? 'crowd' : 'body') : undefined;
        const src = mergeKit(g, kit, level).gltf;
        const r = await rebindAway(() => bind(src, dress, look), rig, dress && !look);
        if (!r) return null;
        const pieces = await offerOuter(r.pieces, src.scene, rig, e.extra);
        if (!pieces) return null;
        if (spec) await settleFace(pieces.map((q) => q.geometry));
        const L = new KitLevel(kit, level, pieces);
        if (level !== m.spare) m.scale = scale(L.top(), r.scale);
        const file = e.lods?.find((q) => q.level === level)?.maps?.tint_mask ?? (level === m.levels[0] ? e.maps?.tint_mask : undefined);
        const tex = file && (await assets.texture(file));
        if (tex) { const mask = tex.clone(); mask.flipY = false; mask.colorSpace = THREE.NoColorSpace; mask.needsUpdate = true; L.mask = mask; }
        L.hair = hairOf(src.scene, L); if (file) L.texels = await readMask(assets, file, L.mask);
        const tries = maskless.get(key) ?? 0;
        if (file && !tex && !L.texels && typeof createImageBitmap !== 'undefined' && tries < (boot ? 1 : 2)) { maskless.set(key, tries + 1); return lost(); }
        dressKit(familyOf(kit), L, level === m.far, level === m.levels[0]);
        if (level !== m.far) { L.texels = null; L.hair = []; }
        lods.set(level, L.base.pieces); loadedPeople(g.scene, L.all); missed.ok(key);
        return L.base.pieces;
      } catch (err) { console.warn(`characters: cannot use ${e.id}`, err); return null; }
    }).catch((err) => { console.warn(`characters: cannot load ${e.id}`, err); return lost(); });
    pending.set(level, p);
    return p;
  };
  return { load, missed };
}
