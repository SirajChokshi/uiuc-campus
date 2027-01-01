import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Clip } from '../anims.ts';
import { Humanoid, retargetClip } from '../retarget.ts';
import type { Rig } from '../rig.ts';
import { AGILE_MOVES, type AgileMove } from './api.ts';

type Meta = Readonly<Record<string, unknown>>;
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
const metaOf = (e: AssetEntry) => { const c = e.extra?.clips; return (c && typeof c === 'object' && !Array.isArray(c) ? c : {}) as Record<string, Meta | undefined>; };
const LOOPS = new Set<string>(['slide_loop', 'fall_long']);
const BORROWED: Record<string, AgileMove> = { react_get_up: 'rise_back', react_get_up_fwd: 'rise_front' };

export interface AgileClip {
  clip: Clip;
  recorded: boolean;
  impact?: number; takeoff?: number; land?: number;
  speedIn?: number; speedOut?: number;
  meta?: Meta;
}

export class AgileClips {
  static now = new AgileClips();
  private all = new Map<AgileMove, AgileClip>();
  version = 0;
  get(m: AgileMove) { return this.all.get(m); }
  set(m: AgileMove, c: AgileClip) {
    if (this.all.get(m)?.recorded && !c.recorded) return;
    this.all.set(m, c); this.version++;
  }
}

export async function loadAgile(assets: Pick<Assets, 'find' | 'gltf'>, rig: Rig, into: AgileClips) {
  const names: [string, AgileMove][] = [...AGILE_MOVES.map((n): [string, AgileMove] => [n, n]), ...Object.entries(BORROWED)];
  const all = assets.find('animations');
  for (const own of [true, false]) for (const e of all.filter((f) => names.some(([n, to]) => (n === to) === own && metaOf(f)[n])).sort((a, b) => +/agility/.test(b.id) - +/agility/.test(a.id)).slice(0, 3)) {
    const meta = metaOf(e), want = names.filter(([n, to]) => (n === to) === own && meta[n] && !into.get(to)?.recorded);
    if (!want.length) continue;
    const g = await assets.gltf(e.id), h = g && Humanoid.read(clone(g.scene));
    if (!g || !h) continue;
    const k = h.ratio(rig), speed = (x: unknown) => { const v = num(x); return v === undefined ? undefined : v * k; };
    for (const [from, n] of want) {
      const a = g.animations.find((c) => c.name === from), m = meta[from]!;
      if (!a) continue;
      await new Promise((go) => setTimeout(go, 0));
      try {
        const clip = retargetClip(h, a, n, { loop: m.loop === true || (m.loop === undefined && LOOPS.has(n)) }, undefined, rig);
        if (clip) into.set(n, { clip, recorded: true, impact: num(m.impact_s), takeoff: num(m.takeoff_s), land: num(m.land_s), speedIn: speed(m.speed_in), speedOut: speed(m.speed_out), meta: m });
      } catch (err) { console.warn(`characters: cannot read ${n}`, err); }
    }
  }
}
