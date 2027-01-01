
import type * as THREE from 'three/webgpu';
import type { Gate } from '../../render/hillclimb/walkin-portal-view.ts';
import { merged } from '../glass/peek-mask.ts';
import type { Opening } from '../glass/peek-opening.ts';
import { standsApart } from './walkin-dh-deps-peek.ts';

interface Seen { s: { interior: string; level: number; look?: { day?: number; night?: number }; large?: unknown }; O: Opening[]; open: boolean; k: number; group: THREE.Group; shell: { object: THREE.Object3D } | null; cut: { panes: THREE.Mesh; level: THREE.Object3D } | null }

const SLACK = 0.15, BEHIND = 0.05;

export class Handover {
  private q: Seen;
  private of: Opening[] | null = null;
  private list: Gate[] = [];
  constructor(q: Seen) { this.q = q; }

  static find(peek: object | null | undefined, id: string, level: number): Handover | null {
    const sites = (peek as { sites?: Seen[] } | null | undefined)?.sites;
    const q = Array.isArray(sites) ? sites.find((x) => x?.s?.interior === id && x.s.level === level && Array.isArray(x.O)) : undefined;
    return q ? new Handover(q) : null;
  }

  get takes() { return !this.q.s.large && !standsApart(this.q.s) && !this.q.O.some((o) => o.lean); }
  get open() { return !!this.q.open && !!this.q.group?.parent; }
  dim(night: number) { const l = this.q.s.look, k = (l?.day ?? 1) * (1 - night) + (l?.night ?? 1) * night; return Math.max(0, Math.min(0.7, 1 - k)); }
  get copy() { return this.q.shell?.object ?? null; }
  get windows(): readonly Opening[] { return this.q.O; }

  gates(at: { x: number; z: number }): Gate[] {
    if (this.of !== this.q.O) {
      this.of = this.q.O;
      this.list = merged(this.q.O.filter((o) => !o.lean)).map((o) => ({ x: o.c[0], y: o.c[1], z: o.c[2], nx: o.n[0], nz: o.n[1], hw: o.hw + SLACK, hh: o.hh + SLACK, deep: 0, cut: -BEHIND, show: 1, glass: 0 }));
      this.list.sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z));
    }
    return this.list;
  }
}
