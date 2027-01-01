import { BufferAttribute, Vector3, type Material, type SkinnedMesh } from 'three/webgpu';
import type { Chain, Part } from '../../../detail/bind.ts';
import { SWAY } from '../../../detail/joints.ts';
import { CHEST, HEAD, JAW, NECK, clav, upper, type Rig } from '../../../rig.ts';
import { FIRST } from '../slots.ts';

export const MOVE = 'aHairMove';
export const KEEP = 'aHairKeep';
export const AROUND = 6, CROWN = 6, REGIONS = 7;

export interface Region {
  at: Vector3;
  away: Vector3;
  reach: number;
  rate: number;
}
export interface Layout { regions: Region[]; centre: Vector3; moved: number; marked: boolean }

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const CELL = 0.02;
const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

class Body {
  pts: number[] = [];
  nrm: number[] = [];
  scalp: number[] = [];
  cells = new Map<number, number[]>();
  add(x: number, y: number, z: number, nx: number, ny: number, nz: number, scalp: boolean) {
    const i = this.pts.length / 3;
    this.pts.push(x, y, z); this.nrm.push(nx, ny, nz); this.scalp.push(scalp ? 1 : 0);
    const k = key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));
    const c = this.cells.get(k);
    if (c) c.push(i); else this.cells.set(k, [i]);
  }
  near(x: number, y: number, z: number, scalp = false) {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), cz = Math.floor(z / CELL), P = this.pts;
    let best = -1, bd = Infinity;
    for (let r = 0; r <= 3; r++) {
      for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
        if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) !== r) continue;
        const c = this.cells.get(key(cx + i, cy + j, cz + k));
        if (!c) continue;
        for (const v of c) {
          if (scalp && !this.scalp[v]) continue;
          const dx = P[v * 3] - x, dy = P[v * 3 + 1] - y, dz = P[v * 3 + 2] - z, d = dx * dx + dy * dy + dz * dz;
          if (d < bd) { bd = d; best = v; }
        }
      }
      if (best >= 0 && bd < (r * CELL) ** 2) break;
    }
    return best;
  }
}

const BODY = new Set([CHEST, NECK, HEAD, JAW, clav(0), clav(1), upper(0), upper(1)]);
const weightOn = (p: Part, i: number, b: number) => { let w = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (p.B[c] === b) w += p.W[c]; return w; };
const swayOn = (p: Part, i: number) => { let w = 0; for (let c = i * 4; c < i * 4 + 4; c++) { const j = p.d.j[c]; if (j >= SWAY && j < FIRST) w += p.d.w[c]; } return clamp(w, 0, 1); };

function authored(skin: SkinnedMesh | undefined, n: number) {
  const m = skin?.material as Material | undefined, A = skin?.geometry.attributes._surf;
  if (m?.userData?.hair_move !== 1 || !A || A.itemSize !== 4 || A.count !== n) return null;
  return Float32Array.from({ length: n }, (_, i) => clamp(A.getW(i) || 0, 0, 1));
}

interface Hair { p: Part; S: Uint8Array; free: Float32Array | null; gap: Float32Array; off: Float32Array; dir: Float32Array }

export function layHair(parts: Part[], skins: SkinnedMesh[], rig: Rig, chains: Chain[] = []): Layout | null {
  const H = rig.rest[HEAD];
  const hair: Hair[] = [];
  let count = 0;
  parts.forEach((p, i) => {
    const x = (skins[i]?.material as Material | undefined)?.userData;
    if (x?.hero_eyes) return;
    let S = p.S;
    if (p.kind !== 'hair') {
      const A = p.g.attributes.aSurf;
      if (p.kind !== 'body' || x?.hair_move !== 1 || !A || A.count !== p.n) return;
      S = Uint8Array.from({ length: p.n }, (_, v) => (Math.round(A.getX(v)) === 9 ? 1 : 0));
    }
    let n = 0;
    for (let v = 0; v < p.n; v++) if (S[v]) n++;
    if (!n) return;
    count += n;
    hair.push({ p, S, free: S === p.S ? authored(skins[i], p.n) : null, gap: new Float32Array(p.n), off: new Float32Array(p.n), dir: new Float32Array(p.n * 3) });
  });
  if (count < 30) return null;

  const body = new Body(), solid = new Map(hair.map((h) => [h.p, h.S]));
  let top = -Infinity, n = 0, zlo = Infinity, zhi = -Infinity;
  for (const p of parts) {
    if (p.kind !== 'body') continue;
    const N = p.g.attributes.normal;
    for (let i = 0; i < p.n; i++) {
      const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
      if (y < H.y - 0.45 || Math.abs(x - H.x) > 0.35) continue;
      let b = p.B[i * 4], w = p.W[i * 4];
      for (let c = 1; c < 4; c++) if (p.W[i * 4 + c] > w) { w = p.W[i * 4 + c]; b = p.B[i * 4 + c]; }
      if (!BODY.has(b) || solid.get(p)?.[i]) continue;
      body.add(x, y, z, N ? N.getX(i) : 0, N ? N.getY(i) : 0, N ? N.getZ(i) : 0, b === HEAD || b === NECK || b === JAW);
      if (b === HEAD && y > H.y + 0.06) { n++; top = Math.max(top, y); zlo = Math.min(zlo, z); zhi = Math.max(zhi, z); }
    }
  }
  const centre = n > 50 ? new Vector3(H.x, clamp(top - 0.09, H.y, H.y + 0.08), clamp((zlo + zhi) / 2, H.z - 0.06, H.z + 0.04)) : new Vector3(H.x, H.y + 0.04, H.z - 0.02);

  const angleOf = (x: number, z: number) => (((Math.atan2(x - centre.x, -(z - centre.z)) / (2 * Math.PI)) + 1) % 1) * AROUND;
  const crownOf = (x: number, y: number, z: number) => {
    const dx = x - centre.x, dy = y - centre.y, dz = z - centre.z;
    return sm(0.55, 0.9, dy / (Math.hypot(dx, dy, dz) || 1));
  };

  const v = new Vector3(), o = new Vector3(), d = new Vector3(), nn = new Vector3();
  const EDGE = 24, edge = new Float32Array(EDGE).fill(Infinity);
  const edgeOf = (x: number, z: number) => Math.floor((angleOf(x, z) / AROUND) * EDGE) % EDGE;
  for (const h of hair) {
    const p = h.p;
    for (let i = 0; i < p.n; i++) {
      if (!h.S[i]) continue;
      v.fromArray(p.P, i * 3);
      o.subVectors(v, centre);
      if (v.y < centre.y) o.y *= 0.3;
      o.normalize();
      const k = body.near(v.x, v.y, v.z);
      let gap = 0.08, off = 0.08;
      if (k >= 0) {
        d.set(v.x - body.pts[k * 3], v.y - body.pts[k * 3 + 1], v.z - body.pts[k * 3 + 2]);
        const len = d.length();
        nn.set(body.nrm[k * 3], body.nrm[k * 3 + 1], body.nrm[k * 3 + 2]);
        if (nn.lengthSq() < 0.5 || nn.dot(o) < -0.2) nn.copy(o);
        nn.normalize();
        gap = d.dot(nn);
        if (len > 0.01 && gap > 0) nn.lerp(d.divideScalar(len), sm(0.01, 0.04, len)).normalize();
        o.copy(nn);
        const s = body.scalp[k] ? k : body.near(v.x, v.y, v.z, true);
        if (s >= 0) off = Math.hypot(v.x - body.pts[s * 3], v.y - body.pts[s * 3 + 1], v.z - body.pts[s * 3 + 2]);
      }
      h.gap[i] = gap; h.off[i] = off;
      o.toArray(h.dir, i * 3);
      const e = edgeOf(v.x, v.z);
      if (v.y < edge[e]) edge[e] = v.y;
    }
  }
  const line = Float32Array.from(edge, (e, i) => {
    const a = edge[(i + EDGE - 1) % EDGE], b = edge[(i + 1) % EDGE];
    return Math.min(e, Math.max(a, b));
  });

  const offs: number[] = [];
  for (const h of hair) for (let i = 0; i < h.p.n; i++) if (h.S[i]) offs.push(h.off[i]);
  offs.sort((a, b) => a - b);
  const far = clamp(offs[Math.floor(offs.length * 0.9)], 0.014, 0.03), near = Math.min(0.004, far * 0.2);

  let marked = false;
  for (const h of hair) {
    const p = h.p;
    if (h.free) { marked = true; continue; }
    const free = (h.free = new Float32Array(p.n));
    for (let i = 0; i < p.n; i++) {
      if (!h.S[i]) continue;
      const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2], off = h.off[i];
      const hang = sm(0.0, 0.12, centre.y - y) * sm(near, near * 3, off);
      let f = Math.max(sm(near, far, off), hang);
      const above = y - line[edgeOf(x, z)];
      f *= Math.max(sm(0.0, 0.02, above), sm(0.02, 0.04, off));
      f *= 1 - sm(-0.03, -0.07, z - H.z) * sm(0.03, -0.01, y - H.y) * (1 - sm(0.03, 0.06, off));
      free[i] = f;
    }
    smooth(p, h.S, free);
  }

  const sum = Array.from({ length: REGIONS }, () => ({ at: new Vector3(), w: 0, low: Infinity, off: 0 }));
  for (const h of hair) {
    const p = h.p;
    for (let i = 0; i < p.n; i++) {
      if (!h.S[i]) continue;
      const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
      const sw = swayOn(p, i);
      if (sw > 0.5) continue;
      const S = sum[crownOf(x, y, z) > 0.5 ? CROWN : Math.round(angleOf(x, z)) % AROUND], w = 0.1 + h.free![i];
      S.at.x += x * w; S.at.y += y * w; S.at.z += z * w; S.w += w;
      S.low = Math.min(S.low, y); S.off += Math.min(h.off[i], 0.08) * w;
    }
  }
  const regions: Region[] = sum.map((S, r) => {
    const a = (r / AROUND) * 2 * Math.PI;
    const away = r === CROWN ? new Vector3(0, 1, 0) : new Vector3(Math.sin(a), 0, -Math.cos(a));
    const at = S.w ? S.at.divideScalar(S.w) : centre.clone().addScaledVector(away, 0.1);
    const off = S.w ? S.off / S.w : 0.01, hang = S.w ? clamp(centre.y - S.low, 0, 0.4) : 0;
    const len = off * 2 + hang * 0.4;
    return { at, away, reach: clamp(0.016 + len * 0.16, 0.018, 0.032), rate: clamp(22 - len * 60, 12, 20) };
  });

  const roots = chains.filter((c) => c.at[0].y > H.y - 0.2).map((c) => c.at[0]);
  let moved = 0;
  for (const h of hair) {
    const p = h.p, M = new Float32Array(p.n * 4), K = new Float32Array(p.n * 4);
    for (let i = 0; i < p.n; i++) {
      if (!h.S[i]) continue;
      const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
      let f = h.free![i] * (1 - swayOn(p, i)) * (1 - clamp(weightOn(p, i, JAW), 0, 1));
      for (const r of roots) f *= sm(0.02, 0.07, Math.hypot(x - r.x, y - r.y, z - r.z));
      f *= 1 - 0.6 * sm(H.y - 0.12, H.y - 0.2, y) * (1 - sm(0.01, 0.04, h.gap[i]));
      if (f < 0.01) continue;
      const a = angleOf(x, z), r0 = Math.floor(a) % AROUND, r1 = (r0 + 1) % AROUND, u = a - Math.floor(a), c = crownOf(x, y, z);
      const reach = (regions[r0].reach * (1 - u) + regions[r1].reach * u) * (1 - c) + regions[CROWN].reach * c;
      M[i * 4] = a; M[i * 4 + 1] = f * reach; M[i * 4 + 2] = c;
      M[i * 4 + 3] = 0.5 + 0.5 * Math.sin(x * 70 + y * 45 + z * 55);
      K[i * 4] = h.dir[i * 3]; K[i * 4 + 1] = h.dir[i * 3 + 1]; K[i * 4 + 2] = h.dir[i * 3 + 2];
      K[i * 4 + 3] = Math.max(0, h.gap[i] - 0.003) * 0.6;
      moved++;
    }
    p.g.setAttribute(MOVE, new BufferAttribute(M, 4));
    p.g.setAttribute(KEEP, new BufferAttribute(K, 4));
  }
  return moved ? { regions, centre, moved, marked } : null;
}

function smooth(p: Part, S: Uint8Array, free: Float32Array) {
  const G = 0.012, grid = new Map<number, [number, number]>();
  for (let i = 0; i < p.n; i++) {
    if (!S[i]) continue;
    const k = key(Math.floor(p.P[i * 3] / G), Math.floor(p.P[i * 3 + 1] / G), Math.floor(p.P[i * 3 + 2] / G)), c = grid.get(k);
    if (c) { c[0] += free[i]; c[1]++; } else grid.set(k, [free[i], 1]);
  }
  for (let i = 0; i < p.n; i++) {
    if (!S[i]) continue;
    const fx = p.P[i * 3] / G - 0.5, fy = p.P[i * 3 + 1] / G - 0.5, fz = p.P[i * 3 + 2] / G - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
    let a = 0, w = 0;
    for (let c = 0; c < 8; c++) {
      const ox = c & 1, oy = (c >> 1) & 1, oz = c >> 2, q = grid.get(key(ix + ox, iy + oy, iz + oz));
      if (!q) continue;
      const k = (ox ? fx - ix : 1 - fx + ix) * (oy ? fy - iy : 1 - fy + iy) * (oz ? fz - iz : 1 - fz + iz);
      a += (q[0] / q[1]) * k; w += k;
    }
    if (w > 1e-4) free[i] = Math.min(free[i] + 0.15, free[i] * 0.4 + (a / w) * 0.6);
  }
}
