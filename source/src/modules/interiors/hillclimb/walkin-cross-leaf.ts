import * as THREE from 'three/webgpu';
import type { Load } from '../hero.ts';
import { along, aside, type Doorway } from './walkin-api.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const isPt = (v: unknown) => Array.isArray(v) && (v.length === 2 || v.length === 3) && v.every((n) => Number.isFinite(n));

const SLACK = 0.1, DEEP = 1.5;

export function portalOf(d: Pick<Doorway, 'hero' | 'spec' | 'exit'>): Obj {
  const raw = obj(d.hero.e?.extra?.interior).exits;
  const given = (Array.isArray(raw) ? raw.map(obj) : []).filter((x) => isPt(x.at));
  const order = [...given.filter((x) => x.main === true), ...given.filter((x) => x.main !== true)];
  return obj(order[d.spec.exits.indexOf(d.exit)]?.portal);
}

export interface Drawn { a0: number; a1: number; s0: number; s1: number; y0: number; y1: number }

export function drawnLeaf(d: Doorway, load: Pick<Load, 'group'>): Drawn | null {
  const p = portalOf(d), name = typeof p.node === 'string' ? p.node : '';
  if (!name || !load.group || (Array.isArray(p.offsets) && p.offsets.length > 1)) return null;
  const o = load.group.getObjectByName(name) ?? load.group.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
  if (!o) return null;
  load.group.updateMatrixWorld(true);
  const e: Drawn = { a0: Infinity, a1: -Infinity, s0: Infinity, s1: -Infinity, y0: Infinity, y1: -Infinity }, v = new THREE.Vector3();
  o.traverse((n) => {
    const m = n as THREE.Mesh, pos = m.isMesh ? m.geometry?.attributes.position : undefined;
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 4000));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const a = along(d, v.x, v.z), s = aside(d, v.x, v.z);
      if (a < e.a0) e.a0 = a; if (a > e.a1) e.a1 = a;
      if (s < e.s0) e.s0 = s; if (s > e.s1) e.s1 = s;
      if (v.y < e.y0) e.y0 = v.y; if (v.y > e.y1) e.y1 = v.y;
    }
  });
  return e.y1 - e.y0 > 1.5 && e.s1 - e.s0 > 0.4 ? e : null;
}

export function misses(e: Drawn | null): boolean {
  if (!e) return false;
  const mid = (e.a0 + e.a1) / 2;
  if (e.a1 - e.a0 > 0.6 && e.a1 - e.a0 > (e.s1 - e.s0) * 0.6) return Math.abs(mid) > DEEP + 0.5 || (e.s0 * e.s1 > 0 && Math.min(Math.abs(e.s0), Math.abs(e.s1)) > 1.2);
  return e.s0 > -SLACK || e.s1 < SLACK || Math.abs(mid) > DEEP;
}
