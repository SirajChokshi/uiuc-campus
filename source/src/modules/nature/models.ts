import * as THREE from 'three/webgpu';
import { LEAF_GAIN, cellRect, type Cell } from './atlas.ts';
import { rngFrom } from './site.ts';
import type { Species } from './species.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
type Vec = THREE.Vector3;
type RGB = [number, number, number];
type Rect = [number, number, number, number];

export const lin = (hex: number, gain = 1): RGB => { const c = new THREE.Color(hex); return [c.r * gain, c.g * gain, c.b * gain]; };
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; tint: number[] = []; idx: number[] = [];
  get count() { return this.pos.length / 3; }
  vert(p: Vec, n: Vec, u: number, v: number, c: RGB, sway: number, leaf: boolean) {
    this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.uv.push(u, v);
    this.tint.push(c[0], c[1], c[2], leaf ? sway + 0.001 : -sway - 0.001);
    return this.count - 1;
  }
  quad(a: number, b: number, c: number, d: number) { this.idx.push(a, b, c, a, c, d); }

  tube(pts: Vec[], rad: number[], sides: number, c: RGB, sway: (p: Vec) => number, shade: (p: Vec) => number = () => 1) {
    const [u0, v0, u1, v1] = cellRect('bark', 0.03);
    const t = V(), n = V(), b = V(), p = V(), d = V();
    t.subVectors(pts[1], pts[0]).normalize();
    n.set(1, 0, 0);
    if (Math.abs(t.x) > 0.9) n.set(0, 0, 1);
    n.addScaledVector(t, -n.dot(t)).normalize();
    const base = this.count;
    for (let i = 0; i < pts.length; i++) {
      t.subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
      n.addScaledVector(t, -n.dot(t)).normalize();
      b.crossVectors(t, n);
      const col = mul(c, shade(pts[i])), s = sway(pts[i]);
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2;
        d.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
        p.copy(pts[i]).addScaledVector(d, rad[i]);
        this.vert(p, d, u0 + ((u1 - u0) * k) / sides, i % 2 ? v1 : v0, col, s, false);
      }
      if (i) for (let k = 0; k < sides; k++) {
        const a0 = base + (i - 1) * (sides + 1) + k, a1 = a0 + sides + 1;
        this.quad(a0, a0 + 1, a1 + 1, a1);
      }
    }
  }

  card(o: Vec, up: Vec, side: Vec, rect: Rect, c: RGB, sway: number, normal: (p: Vec) => Vec, leaf = true, dark = 0.8) {
    const [u0, v0, u1, v1] = rect;
    const p = [o.clone().sub(side), o.clone().add(side), o.clone().add(side).add(up), o.clone().sub(side).add(up)];
    const lo = mul(c, dark), hi = mul(c, 2 - dark);
    const a = this.vert(p[0], normal(p[0]), u0, v1, lo, sway * 0.6, leaf);
    this.vert(p[1], normal(p[1]), u1, v1, lo, sway * 0.6, leaf);
    this.vert(p[2], normal(p[2]), u1, v0, hi, sway, leaf);
    this.vert(p[3], normal(p[3]), u0, v0, hi, sway, leaf);
    this.quad(a, a + 1, a + 2, a + 3);
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 4));
    g.setIndex(this.idx);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

export interface PlantModel {
  lods: THREE.BufferGeometry[];
  height: number;
  radius: number;
}

interface Limb { pts: Vec[]; rad: number[]; level: number }
interface Clump { at: Vec; dir: Vec; size: number; lobe?: Vec }

const rand = (r: () => number) => V(r() - 0.5, r() - 0.5, r() - 0.5).normalize();

function grow(s: Species, seed: number) {
  const r = rngFrom(seed), f = s.form, H = s.model, R = H * s.spread;
  const y0 = H * s.clear, y1 = H - f.card * 0.35, ch = y1 - y0, Rc = R - f.card * 0.3;
  const limbs: Limb[] = [], clumps: Clump[] = [];
  const girth = H * s.girth;

  const env = (y: number) => {
    const t = Math.min(1, Math.max(0, (y - y0) / ch));
    const q = t < f.waist ? (f.waist - t) / (f.waist + (f.waist > 0.6 ? 0.08 : 0.3)) : (t - f.waist) / (1 - f.waist);
    const round = Math.sqrt(Math.max(0, 1 - q * q));
    const cone = Math.pow(1 - t, 0.9);
    return Rc * (round * (1 - f.cone) + cone * f.cone);
  };
  const inside = (p: Vec) => p.y <= y1 && Math.hypot(p.x, p.z) <= env(p.y) + 0.2;

  const curve = (o: Vec, dir: Vec, len: number, r0: number, r1: number, level: number, bend: number, n: number, clip = true) => {
    const pts = [o.clone()], rad = [r0], d = dir.clone().normalize(), p = o.clone();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      d.y += (bend < 0 ? -bend * (0.6 - t * 2.2) : bend * 0.6) / n * 1.6;
      d.addScaledVector(rand(r), f.gnarl * (level ? 0.9 : t > 0.3 ? 0.2 : 0.04)).normalize();
      p.addScaledVector(d, len / n);
      if (clip && i > 1 && !inside(p)) break;
      pts.push(p.clone());
      rad.push(r0 + (r1 - r0) * t);
    }
    rad[rad.length - 1] = r1;
    const l = { pts, rad, level };
    limbs.push(l);
    return l;
  };
  const at = (l: Limb, t: number) => {
    const x = Math.min(0.9999, t) * (l.pts.length - 1), i = Math.floor(x);
    return { p: l.pts[i].clone().lerp(l.pts[i + 1], x - i), d: l.pts[i + 1].clone().sub(l.pts[i]).normalize(), r: l.rad[i] + (l.rad[i + 1] - l.rad[i]) * (x - i) };
  };

  const top = H * f.leader;
  const forked = f.leader < 0.6;
  const trunk = curve(V(0, -0.4, 0), UP, top + 0.4, girth * 1.05, forked ? girth * 0.6 : 0.03, 0, 0, 7, false);
  trunk.pts.splice(1, 0, trunk.pts[0].clone().lerp(trunk.pts[1], 0.45 / ((top + 0.4) / 7)), trunk.pts[0].clone().lerp(trunk.pts[1], 1.0 / ((top + 0.4) / 7)));
  trunk.rad.splice(0, 1, girth * 1.7, girth * 1.25, girth * 1.02);

  const trunkAt = (y: number) => {
    let i = 0;
    while (i < trunk.pts.length - 2 && trunk.pts[i + 1].y < y) i++;
    const t = Math.min(1, Math.max(0, (y - trunk.pts[i].y) / (trunk.pts[i + 1].y - trunk.pts[i].y)));
    return { p: trunk.pts[i].clone().lerp(trunk.pts[i + 1], t), r: trunk.rad[i] + (trunk.rad[i + 1] - trunk.rad[i]) * t };
  };

  const conifer = f.limbs === 0;
  if (conifer) {
    const sparse = s.id === 'pine';
    const whorls = sparse ? 12 : 20;
    for (let w = 0; w < whorls; w++) {
      const t = w / whorls, y = y0 + 0.4 + t * (ch - 0.8) + (r() - 0.5) * 0.3;
      const n = Math.round((sparse ? 7 : 8) - t * 3), off = r() * 6.28;
      for (let k = 0; k < n; k++) {
        if (sparse && r() < 0.15) continue;
        const a = off + (k / n) * 6.28 + (r() - 0.5) * 0.5, tilt = f.angle[0] + (f.angle[1] - f.angle[0]) * t + (r() - 0.5) * 0.2;
        const o = trunkAt(y);
        const len = Math.max(0.5, (env(y) + f.card * 0.2) * (0.8 + r() * 0.3));
        const dir = V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
        const l = curve(o.p, dir, len, Math.max(0.025, o.r * 0.35), 0.015, 1, sparse ? 0.2 : -0.25, 3, false);
        const m = Math.max(1, Math.round(len / (f.card * 0.55)));
        for (let i = 0; i < m; i++) {
          const q = at(l, sparse ? 0.45 + (0.55 * (i + 0.5)) / m : 0.15 + (0.85 * (i + 0.3)) / m);
          clumps.push({ at: q.p, dir: sparse ? V(q.d.x, q.d.y * 0.4, q.d.z).normalize() : q.d, size: f.card * (1.15 - t * 0.45) });
        }
      }
    }
    clumps.push({ at: V(0, H - f.card * 0.8, 0), dir: UP.clone(), size: f.card * 0.8 });
    clumps.push({ at: V(0, H - f.card * 0.8, 0), dir: V(0.05, 1, 0).normalize(), size: f.card * 0.8 });
    return { limbs, clumps, env, y0, y1, conifer };
  }

  const off = r() * 6.28;
  const start = forked ? top * 0.75 : y0 + ch * 0.05, end = forked ? top : Math.min(top, y0 + ch * 0.8);
  const leafy = (l: Limb, from: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const q = at(l, from + ((1 - from) * (i + 0.5 + (r() - 0.5) * 0.6)) / n);
      clumps.push({ at: q.p, dir: q.d, size: f.card });
    }
  };
  for (let k = 0; k < f.limbs; k++) {
    const t = (k + r() * 0.6) / f.limbs, y = start + (end - start) * t, o = trunkAt(y);
    const a = off + k * 2.4 + (r() - 0.5) * 0.6;
    const tilt = f.angle[0] + (f.angle[1] - f.angle[0]) * t + (r() - 0.5) * 0.25;
    const dir = V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    const reach = forked ? H * 0.62 : (env(y + ch * 0.15) / Math.max(0.45, Math.sin(tilt))) * 1.05;
    const r0 = Math.min(o.r * 0.85, forked ? girth * 0.55 : girth * (0.55 - t * 0.25));
    const l = curve(o.p, dir, reach, r0, 0.03, 1, f.bend, 5);
    const len = l.pts[0].distanceTo(l.pts[l.pts.length - 1]);
    const kids = Math.max(3, Math.round(len / (f.card * 0.5)));
    for (let i = 0; i < kids; i++) {
      const q = at(l, 0.3 + (0.65 * (i + r())) / kids);
      const side = V().crossVectors(q.d, UP).normalize().multiplyScalar(i % 2 ? 1 : -1);
      const d2 = q.d.clone().addScaledVector(side, 0.9).add(V(0, 0.25 + r() * 0.3, 0)).normalize();
      const l2 = curve(q.p, d2, Math.max(f.card * 0.8, len * (0.55 - i / kids * 0.25)), Math.max(0.03, q.r * 0.6), 0.02, 2, f.bend * 0.8, 3);
      leafy(l2, 0.35, 3);
    }
    leafy(l, 0.55, 3);
  }
  if (!forked) leafy(trunk, 0.75, 5);

  const anchors = clumps.slice();
  const lobes = Math.round(22 * f.density);
  for (let i = 0; i < lobes; i++) {
    const t = 0.18 + 0.8 * ((i + r()) / lobes), y = y0 + ch * t, a = off + i * 2.4 + r() * 0.5;
    const lr = Math.max(f.card * 0.75, Math.min(Rc, ch * 0.6) * (0.32 + r() * 0.12));
    const e = Math.max(0, env(y) - lr * 0.6) * (0.85 + r() * 0.2);
    const c = V(Math.cos(a) * e, Math.min(y, y1 - lr * 0.5), Math.sin(a) * e);
    let best = anchors[0], bd = Infinity;
    for (const q of anchors) { const d = q.at.distanceToSquared(c); if (d < bd) { bd = d; best = q; } }
    if (bd > 1) limbs.push({ pts: [best.at, best.at.clone().lerp(c, 0.5).add(V(0, 0.2, 0)), c], rad: [0.06, 0.04, 0.015], level: 3 });
    const n = Math.max(4, Math.round((lr * lr * 5) / (f.card * f.card)));
    for (let k = 0; k < n; k++) {
      const d = rand(r);
      d.y = d.y * 0.8 + 0.15;
      clumps.push({ at: c.clone().addScaledVector(d, lr * (0.6 + r() * 0.4)), dir: d.normalize(), size: f.card, lobe: c });
    }
  }
  return { limbs, clumps, env, y0, y1, conifer };
}

export function treeModel(s: Species, variant: number, detail = 1): PlantModel {
  const seed = 1000 + variant * 77 + s.id.length * 13 + s.id.charCodeAt(0);
  const sk = grow(s, seed);
  const H = s.model, R = H * s.spread, cy = (sk.y0 + sk.y1) / 2, ch = (sk.y1 - sk.y0) / 2;
  const center = V(0, cy, 0);
  const bark = lin(s.bark, LEAF_GAIN * 1.25);
  const rect = cellRect(s.leaf), coreRect = cellRect('core');

  const depth = (p: Vec) => {
    const e = Math.max(0.5, sk.env(p.y));
    const radial = Math.hypot(p.x, p.z) / e, vert = (p.y - sk.y0) / (sk.y1 - sk.y0);
    return Math.min(1, Math.max(0, Math.max(radial, vert * 1.05 - 0.1)));
  };
  const sway = (p: Vec) => Math.pow(Math.max(0, p.y) / H, 1.6) * 0.35 + Math.min(1, Math.hypot(p.x, p.z) / R) * 0.25;

  const lods = [0, 1].map((lod) => {
    const m = new Mesh(), r = rngFrom(seed + 5 + lod);
    for (const l of sk.limbs) {
      if (lod === 1 && (l.level > 1 || (sk.conifer && l.level > 0))) continue;
      if (lod === 0 && sk.conifer && l.level > 0 && l.pts[0].y > sk.y0 + (sk.y1 - sk.y0) * 0.5) continue;
      let pts = l.pts, rad = l.rad;
      if (lod === 1 || l.level === 3 || (sk.conifer && l.level)) {
        const keep = l.level === 0 && lod === 1 ? [1, 4, pts.length - 1] : l.level === 0 ? pts.map((_, i) => i) : [0, Math.floor(pts.length / 2), pts.length - 1];
        const k2 = l.level === 3 ? [0, pts.length - 1] : [...new Set(keep)];
        pts = k2.map((i) => l.pts[i]); rad = k2.map((i) => l.rad[i]);
      }
      const sides = lod ? (l.level ? 3 : 5) : [9, sk.conifer ? 3 : 5, 3, 3][l.level];
      m.tube(pts, rad, sides, bark, sway, (p) => (p.y < sk.y0 ? 0.8 + 0.2 * Math.min(1, p.y / 2) : 0.55 + 0.4 * depth(p)));
    }

    const target = Math.round((lod ? 110 : 520) * s.form.density * (lod ? 1 : detail));
    const scale = lod ? 1.75 : 1;
    const per = target / sk.clumps.length;
    let acc = r();
    for (const c of sk.clumps) {
      acc += per;
      while (acc >= 1) {
        acc -= 1;
        const size = c.size * scale * (0.8 + r() * 0.45);
        const out = c.at.clone().sub(center);
        out.y *= sk.conifer ? 0.15 : R / ch;
        if (out.lengthSq() < 1e-4) out.copy(UP);
        out.normalize();
        const d = depth(c.at);
        const shade = (0.35 + 0.75 * d * d) * (0.8 + 0.3 * Math.min(1, Math.max(0, (c.at.y - sk.y0) / (sk.y1 - sk.y0))));
        const lift = c.lobe ? 0.82 + 0.3 * (c.dir.y * 0.5 + 0.5) : 0.95;
        const hue = (r() - 0.5) * 0.14, k = shade * lift * LEAF_GAIN * (0.9 + r() * 0.2);
        const col: RGB = [k * (1 + hue), k, k * (1 - hue)];
        let up: Vec, side: Vec, o: Vec;
        if (sk.conifer) {
          const hang = r() < 0.45 && Math.abs(c.dir.y) < 0.8;
          up = c.dir.clone().addScaledVector(rand(r), 0.4);
          if (hang) up.y -= s.id === 'spruce' ? 0.8 : 0.3;
          up.normalize();
          side = V().crossVectors(up, Math.abs(up.y) > 0.95 ? V(1, 0, 0) : UP).normalize().applyAxisAngle(up, hang ? 1.2 + (r() - 0.5) * 0.8 : (r() - 0.5) * 1.3);
          o = c.at.clone().addScaledVector(up, -size * 0.3);
        } else {
          up = out.clone().multiplyScalar(0.6).addScaledVector(c.dir, 0.5).addScaledVector(rand(r), 0.9).add(V(0, 0.2, 0)).normalize();
          const face = out.clone().addScaledVector(c.dir, c.lobe ? 0.6 : 0).addScaledVector(rand(r), 0.9).normalize();
          side = V().crossVectors(up, face);
          if (side.lengthSq() < 1e-3) side.crossVectors(up, rand(r));
          side.normalize();
          o = c.at.clone().addScaledVector(rand(r), size * 0.25).addScaledVector(up, -size * 0.5);
        }
        const nrm = (p: Vec) => {
          const n = p.clone().sub(center);
          n.y = n.y * (sk.conifer ? 0.2 : (R / ch) * 0.9) + R * 0.25;
          n.normalize().lerp(out, 0.25);
          if (c.lobe) n.lerp(p.clone().sub(c.lobe).normalize(), 0.25);
          return n.normalize();
        };
        const useCore = lod === 1 && !sk.conifer && d < 0.75 && r() < 0.5;
        m.card(o, up.multiplyScalar(size), side.multiplyScalar(size * 0.5), useCore ? coreRect : rect, col, sway(c.at) + 0.12, nrm);
      }
    }
    return m.build();
  });
  return { lods, height: H, radius: R };
}

function unit(build: (m: Mesh, r: () => number, lod: number) => void, seed: number): PlantModel {
  return { lods: [0, 1].map((lod) => { const m = new Mesh(); build(m, rngFrom(seed + lod), lod); return m.build(); }), height: 1, radius: 0.5 };
}

export function shrubModel(): PlantModel {
  return unit((m, r, lod) => {
    const c = V(0, 0.36, 0), n = lod ? 16 : 100, rect = cellRect('shrub');
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, e = Math.asin(r() * 1.6 - 0.6);
      const dir = V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const size = lod ? 0.7 : 0.36 + r() * 0.14;
      const p = c.clone().add(V(dir.x * 0.4, dir.y * 0.52, dir.z * 0.4).multiplyScalar(lod ? 0.5 : 0.85 + r() * 0.25));
      const up = V().crossVectors(dir, rand(r)).normalize().lerp(UP, 0.4).normalize();
      const side = V().crossVectors(up, dir).normalize().applyAxisAngle(up, (r() - 0.5) * 1.2);
      const k = LEAF_GAIN * (0.55 + 0.55 * (dir.y * 0.5 + 0.5)) * (0.9 + r() * 0.2);
      const core = i % 4 === 0, s2 = core ? size * 1.5 : size;
      if (core) p.lerp(c, 0.4);
      p.y = Math.max(p.y, 0.12);
      m.card(p.addScaledVector(up, -s2 / 2), up.multiplyScalar(s2), side.multiplyScalar(s2 / 2), core ? cellRect('core') : rect, core ? [k * 0.7, k * 0.7, k * 0.7] : [k, k, k], 0.03,
        (q) => q.clone().sub(V(0, 0.3, 0)).normalize());
    }
  }, 31);
}

export function hedgeModel(): PlantModel {
  return unit((m, r, lod) => {
    const rect = cellRect('shrub'), [u0, v0, u1, v1] = cellRect('mat', 0.03);
    const nrm = (q: Vec) => V(q.x * 1.6, (q.y - 0.4) * 1.3, q.z * 0.4).normalize();
    const k = (y: number): RGB => { const l = LEAF_GAIN * (0.4 + 0.55 * y); return [l, l, l]; };
    const prof: [number, number][] = [[-0.4, -0.05], [-0.45, 0.45], [-0.43, 0.8], [-0.3, 0.93], [0, 0.96], [0.3, 0.93], [0.43, 0.8], [0.45, 0.45], [0.4, -0.05]];
    for (const z0 of [-0.5, 0]) for (let i = 0; i < prof.length - 1; i++) {
      const [ax, ay] = prof[i], [bx, by] = prof[i + 1], va = v0 + ((v1 - v0) * (i % 2)) / 2, vb = va + (v1 - v0) / 2;
      const P = [V(ax, ay, z0), V(ax, ay, z0 + 0.5), V(bx, by, z0 + 0.5), V(bx, by, z0)];
      const a = m.vert(P[0], nrm(P[0]), u0, va, k(ay), 0, true);
      m.vert(P[1], nrm(P[1]), u1, va, k(ay), 0, true); m.vert(P[2], nrm(P[2]), u1, vb, k(by), 0, true); m.vert(P[3], nrm(P[3]), u0, vb, k(by), 0, true);
      m.quad(a, a + 1, a + 2, a + 3);
    }
    for (const s of [-1, 1]) {
      const n = V(0, 0.3, s).normalize(), c = m.vert(V(0, 0.45, s * 0.5), n, (u0 + u1) / 2, (v0 + v1) / 2, k(0.45), 0, true);
      prof.forEach(([x, y], i) => { m.vert(V(x, y, s * 0.5), n, u0 + (u1 - u0) * (x + 0.5), v0 + (v1 - v0) * Math.max(0, y), k(y), 0, true); if (i) m.idx.push(c, c + i, c + i + 1); });
    }
    const n = lod ? 16 : 130;
    for (let i = 0; i < n; i++) {
      const e = Math.floor(r() * (prof.length - 1)), t = r(), [ax, ay] = prof[e], [bx, by] = prof[e + 1];
      const p = V(ax + (bx - ax) * t, Math.max(0.1, ay + (by - ay) * t), (r() - 0.5) * 0.96);
      const dir = V(by - ay, ax - bx, 0).normalize().negate();
      const size = lod ? 0.5 : 0.3 + r() * 0.12;
      const up = V().crossVectors(dir, rand(r)).normalize();
      const side = V().crossVectors(up, dir).normalize().applyAxisAngle(up, (r() - 0.5) * 1.4);
      const sq = (v: Vec, l: number) => V(v.x * l, v.y * l, (v.z * l) / 2);
      const U = sq(up, size);
      m.card(p.addScaledVector(U, -0.5), U, sq(side, size / 2), rect, mul(k(p.y), 0.95 + r() * 0.25), 0.012, nrm);
    }
  }, 41);
}

export function flowerModel(): PlantModel {
  return unit((m, r, lod) => {
    const green = lin(0x4a682c, LEAF_GAIN), n = lod ? 10 : 40;
    const nrm = (q: Vec) => V(q.x, 0.8, q.z * 0.6).normalize();
    for (let i = 0; i < n; i++) {
      const x = (r() - 0.5) * 0.85, z = (r() - 0.5) * 0.9, a = r() * 6.28, s = lod ? 0.6 : 0.36;
      m.card(V(x, -0.03, z), V(0, 0.75 + r() * 0.2, 0), V(Math.cos(a) * s * 0.6, 0, Math.sin(a) * s * 0.4), cellRect('shrub'), mul(green, 0.8 + r() * 0.4), 0.03, nrm, false, 0.6);
    }
    for (let i = 0; i < (lod ? 10 : 44); i++) {
      const x = (r() - 0.5) * 0.85, z = (r() - 0.5) * 0.9, y = 0.7 + r() * 0.3, a = r() * 6.28, s = lod ? 0.2 : 0.11;
      const up = V(Math.cos(a), (r() - 0.2) * 1.2, Math.sin(a)).normalize();
      const side = V(-Math.sin(a), 0, Math.cos(a));
      const k = 0.9 + r() * 0.4;
      const u = V(up.x * s * 2, up.y * s * 4, up.z * s * 1.2), sd = V(side.x * s, 0, side.z * s * 0.6);
      m.card(V(x, y, z).addScaledVector(u, -0.5), u, sd, cellRect('bloom'), [k, k, k], 0.05, nrm, true, 1);
    }
  }, 51);
}

export function grassesModel(): PlantModel {
  return unit((m, r, lod) => {
    const n = lod ? 3 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI + r() * 0.3, k = LEAF_GAIN * (0.85 + r() * 0.3);
      const side = V(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6);
      m.card(V((r() - 0.5) * 0.15, -0.04, (r() - 0.5) * 0.15), V((r() - 0.5) * 0.2, 1.05, (r() - 0.5) * 0.2), side, cellRect('blades'), [k, k, k], 0.1,
        (q) => V(q.x * 0.8, 1, q.z * 0.8).normalize(), true, 0.9);
    }
  }, 61);
}

const mulchRect = (alone: boolean): Rect => (alone ? [0.03, 0.03, 0.97, 0.97] : cellRect('mulch', 0.03));

export function bedModel(alone = false): PlantModel {
  return unit((m) => {
    const [u0, v0, u1, v1] = mulchRect(alone), n = 4;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
      const u = i / n, v = j / n, edge = i === 0 || j === 0 || i === n || j === n;
      const rim = i === 0 || i === n;
      m.vert(V(u - 0.5, rim ? -1.5 : edge ? 0.6 : 1, v - 0.5), UP, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, [1, 1, 1], 0, false);
      if (i && j) { const d = j * (n + 1) + i; m.quad(d - n - 2, d - 1, d, d - n - 1); }
    }
  }, 71);
}

export function bedRunModel(ends: number, alone = false): THREE.BufferGeometry {
  const m = new Mesh(), [u0, v0, u1, v1] = mulchRect(alone), c: RGB = [1, 1, 1];
  const R = 0.3, rim = 0.1;
  type E = [number, number, number, number];
  const corner = (s: number): E[] => {
    if (!(ends & (s < 0 ? 1 : 2))) return [[0.5, s * 0.5, -1, 0]];
    const pts: E[] = [[-0.5, s * 0.5, 0, -s]];
    for (let i = 0; i <= 4; i++) { const a = (i / 4) * Math.PI / 2; pts.push([0.5 - R + Math.sin(a) * R, s * (0.5 - R + Math.cos(a) * R), -Math.sin(a), -s * Math.cos(a)]); }
    return s < 0 ? pts : pts.reverse();
  };
  const edge = [...corner(-1), ...corner(1)];
  const vert = (x: number, y: number, z: number, n: Vec, k: number) => m.vert(V(x, y, z), n, u0 + (u1 - u0) * (x + 0.5), v0 + (v1 - v0) * (z + 0.5), mul(c, k), 0, false);
  const mid = vert(-0.5, 1, 0, UP, 0.8);
  let prev = -1;
  for (const [x, z, nx, nz] of edge) {
    const i = vert(x + nx * rim, 1, z + nz * rim, UP, 1);
    vert(x, -1.2, z, V(-nx * 0.5, 1, -nz * 0.5).normalize(), 0.85);
    if (prev >= 0) { m.idx.push(mid, prev, i); m.quad(prev, prev + 1, i + 1, i); }
    prev = i;
  }
  if (!(ends & 1)) m.idx.push(mid, vert(-0.5, 1, -0.5, UP, 0.8), mid + 1);
  if (!(ends & 2)) m.idx.push(mid, prev, vert(-0.5, 1, 0.5, UP, 0.8));
  return m.build();
}
