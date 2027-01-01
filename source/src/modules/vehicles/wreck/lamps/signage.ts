import { BufferAttribute, BufferGeometry, Mesh, type Material, type MeshBasicMaterial, type Object3D } from 'three';

export interface Panel { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; face: number; idx: number[]; geo?: BufferGeometry }

const known = new WeakMap<BufferGeometry, Panel[]>();

export function panelsOf(geo: BufferGeometry): Panel[] {
  let list = known.get(geo);
  if (list) return list;
  known.set(geo, (list = []));
  const P = geo.attributes.position, I = geo.index?.array;
  if (!P || !I) return list;
  for (let i = 0; i + 2 < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2];
    const ax = P.getX(a), ay = P.getY(a), az = P.getZ(a), bx = P.getX(b), by = P.getY(b), bz = P.getZ(b), cx = P.getX(c), cy = P.getY(c), cz = P.getZ(c);
    const x0 = Math.min(ax, bx, cx), x1 = Math.max(ax, bx, cx), y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy), z0 = Math.min(az, bz, cz), z1 = Math.max(az, bz, cz);
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const face = Math.abs(nx) > Math.abs(nz) ? 2 : az < 0 ? 0 : 1, d = 0.15;
    let g = list.find((g) => g.face === face && x0 < g.x1 + d && x1 > g.x0 - d && y0 < g.y1 + d && y1 > g.y0 - d && z0 < g.z1 + d && z1 > g.z0 - d);
    if (!g) list.push((g = { x0, x1, y0, y1, z0, z1, face, idx: [] }));
    g.x0 = Math.min(g.x0, x0); g.x1 = Math.max(g.x1, x1); g.y0 = Math.min(g.y0, y0); g.y1 = Math.max(g.y1, y1); g.z0 = Math.min(g.z0, z0); g.z1 = Math.max(g.z1, z1);
    g.idx.push(a, b, c);
  }
  return list;
}

function part(geo: BufferGeometry, idx: number[]) {
  const g = new BufferGeometry();
  for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  g.boundingSphere = geo.boundingSphere;
  return g;
}

const rests = new WeakMap<BufferGeometry, Map<number, BufferGeometry>>();
function restOf(geo: BufferGeometry, panels: Panel[], out: number) {
  let by = rests.get(geo);
  if (!by) rests.set(geo, (by = new Map()));
  let g = by.get(out);
  if (!g) by.set(out, (g = part(geo, panels.flatMap((q, i) => (out & (1 << i) ? [] : q.idx)))));
  return g;
}

const DARK = 0.004;

export class Signage {
  readonly geo: BufferGeometry;
  readonly panels: Panel[];
  private mesh: Mesh | null = null;
  private whole: Material | null = null;
  private rest: BufferGeometry | null = null;
  private own: (Mesh<BufferGeometry, MeshBasicMaterial> | null)[];

  constructor(geo: BufferGeometry) { this.geo = geo; this.panels = panelsOf(geo); this.own = this.panels.map(() => null); }

  show(mesh: Object3D | null | undefined, hurt: Float32Array, light: Float32Array, from: number) {
    if (mesh !== this.mesh) { this.clear(); this.mesh = (mesh as Mesh) ?? null; }
    const m = this.mesh;
    if (!m) return;
    let fresh = false;
    for (let i = 0; i < this.own.length; i++) if (!this.own[i] && hurt[i] >= from) fresh = true;
    if (fresh) {
      if (m.geometry !== (this.rest ?? this.geo)) return;
      this.whole ??= m.material as Material;
      let out = 0;
      for (let i = 0; i < this.own.length; i++) {
        const g = this.panels[i];
        if (!this.own[i] && hurt[i] >= from) {
          const c = (this.own[i] = new Mesh((g.geo ??= part(this.geo, g.idx)), (this.whole as MeshBasicMaterial).clone()));
          c.name = 'destination_sign_hurt'; c.renderOrder = m.renderOrder;
          m.add(c);
        }
        if (this.own[i]) out |= 1 << i;
      }
      m.geometry = this.rest = restOf(this.geo, this.panels, out);
    }
    const src = this.whole as MeshBasicMaterial | null;
    if (!src) return;
    for (let i = 0; i < this.own.length; i++) {
      const c = this.own[i];
      if (!c) continue;
      if (c.material.map !== src.map) { c.material.map = src.map; c.material.needsUpdate = true; }
      c.material.color.copy(src.color).multiplyScalar(DARK + (1 - DARK) * light[i]);
    }
  }

  clear() {
    const m = this.mesh;
    if (m && this.rest && m.geometry === this.rest) m.geometry = this.geo;
    for (let i = 0; i < this.own.length; i++) {
      const c = this.own[i];
      if (!c) continue;
      c.removeFromParent(); c.material.dispose(); this.own[i] = null;
    }
    this.mesh = null; this.whole = null; this.rest = null;
  }
}
