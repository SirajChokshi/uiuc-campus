import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Lively } from '../../interiors/hero-crowd.ts';
import type { HeroSpec } from '../../interiors/hero-spec.ts';
import { probe, surfaces, type Cluster } from '../people-penter/probe.ts';

interface Sitter { at: XZ; y: number; yaw: number; level: number; anim: string }

const SEAT = 0.46;
const LOW = 0.6, HIGH = 0.86, CEIL = 0.95;
const FROM = 0.3, TO = HIGH + 0.5;
const PROBES: [number, number][] = [[0, 0], [0.1, 0], [-0.1, 0], [0, 0.1], [0, -0.1], [0.35, 0], [0.5, 0], [0.7, 0]];

export function stoolLift(hits: number[][]): number {
  const tops = hits.slice(0, 5).map((l) => Math.max(-1, ...l.filter((y) => y < CEIL))).sort((a, b) => a - b);
  const i = tops[3] - tops[0] <= 0.06 ? 0 : tops[4] - tops[1] <= 0.06 ? 1 : -1;
  if (i < 0) return 0;
  const h = tops[i + 2];
  if (h < LOW || h > HIGH) return 0;
  if ([0, 1, 3, 4].some((k) => hits[k].some((y) => y > 0.36 && y < Math.min(0.56, h - 0.12)))) return 0;
  const ahead = hits.slice(5);
  const counter = ahead.some((l) => l.some((y) => y > h + 0.18 && y < h + 0.5));
  const room = ahead.slice(0, 2).some((l) => !l.some((y) => y > FROM && y < h + 0.12));
  return counter || room ? h - SEAT : 0;
}

function cluster(p: Sitter): Cluster {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), at = new Float64Array(PROBES.length * 2);
  PROBES.forEach(([f, r], k) => { at[k * 2] = p.at[0] + fx * f - fz * r; at[k * 2 + 1] = p.at[1] + fz * f + fx * r; });
  return { at, y: p.y, hits: PROBES.map(() => []) };
}

export function measure(root: THREE.Object3D, sitters: Sitter[]): number[] {
  const out = sitters.map(() => 0);
  if (!sitters.length) return out;
  const all = sitters.map((p) => cluster(p)), drawn = surfaces(root, all, FROM, TO);
  const seats = all.map((c): Cluster => ({ at: c.at.subarray(0, 10), y: c.y, hits: c.hits.slice(0, 5).map(() => []) }));
  probe(drawn, seats, LOW - 0.07, HIGH + 0.07);
  const maybe: number[] = [];
  seats.forEach((c, k) => { let n = 0; for (const l of c.hits) if (l.length) n++; if (n >= 4) maybe.push(k); });
  probe(drawn, maybe.map((k) => all[k]), FROM, TO);
  for (const k of maybe) out[k] = stoolLift(all[k].hits);
  return out;
}

export class Stools {
  private people: Sitter[];
  private model: () => THREE.Object3D | null | undefined;
  private lifts = new Map<Sitter, number>();
  private done = new Set<number>();
  constructor(people: Sitter[], model: () => THREE.Object3D | null | undefined) { this.people = people; this.model = model; }

  lift(p: Sitter): number {
    if (!this.done.has(p.level)) {
      this.done.add(p.level);
      try {
        const root = this.model();
        if (root) {
          const here = this.people.filter((q) => q.level === p.level && q.anim === 'sit');
          measure(root, here).forEach((l, k) => { if (l) this.lifts.set(here[k], l); });
        }
      } catch (e) { console.warn('[indoorlife]', e); }
    }
    return this.lifts.get(p) ?? 0;
  }
}

export function seated<L extends Lively>(ctx: Ctx, spec: HeroSpec, lively: L): L {
  const stools = new Stools(spec.people, () => ctx.services.interiors?.heroInteriors?.find((h) => h.id === spec.id)?.object);
  lively.lift = (f) => (f.p.anim === 'sit' ? stools.lift(f.p) : 0);
  return lively;
}
