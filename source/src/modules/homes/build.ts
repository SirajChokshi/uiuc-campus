import * as THREE from 'three/webgpu';
import { attribute, mix, normalView, normalWorld, saturation, positionViewDirection, texture, uniform, uv, vec3, float, max, dot, reflect, pow, abs } from 'three/tsl';
import type { Quality } from '../../core/types.ts';
import { furnish, type Anchor, type Scene } from './furniture.ts';
import { Stock, type Library } from './library.ts';
import { Buf, Kit, rgb, type Mat, type V } from './kit.ts';
import { FACE_DIR, FACE_YAW, isSolid, rectOf, wallRects, type Face, type Plan, type Surface } from './plan.ts';
import { withSecondUv } from './second-uv.ts';
import { withVertexAlpha } from './vertex-alpha.ts';
import { Atlas, drawLabel, drawMap, shadowTex, sunTex, surface, viewTex, type Surf } from './textures.ts';

export interface Built {
  group: THREE.Group;
  anchors: Anchor[];
  setLight(lamps: number, day: number, tint: THREE.Color, sun: number): void;
  partMat(at: V): THREE.MeshBasicNodeMaterial;
  dispose(): void;
}

const surfCache = new Map<string, Surf>();
let shared: { shadow: THREE.Texture; day: THREE.Texture; night: THREE.Texture; sun: THREE.Texture } | null = null;

function wallFrame(p: Plan, side: Face, at: number): [number, number, number] {
  switch (side) {
    case 'n': return [at, 0, FACE_YAW.s];
    case 's': return [at, p.d, FACE_YAW.n];
    case 'w': return [0, at, FACE_YAW.e];
    case 'e': return [p.w, at, FACE_YAW.w];
  }
}

export function buildUnit(p: Plan, q: Quality, rng: () => number, pins: { x: number; z: number; color: string; here: boolean }[], label: string, outer = false, lib?: Library): Built {
  const seeded = () => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647); };
  const S = q === 'low' ? 256 : 512;
  const surf = (k: Parameters<typeof surface>[0]) => { let s = surfCache.get(k); if (!s) surfCache.set(k, (s = surface(k, rng, S))); return s; };
  shared ??= { shadow: shadowTex(), day: viewTex(seeded(), false), night: viewTex(seeded(), true), sun: sunTex() };
  const sunK = new Kit(rng);
  const k = new Kit(rng); k.detail = q === 'low' ? 0.5 : q === 'ultra' ? 2 : 1;
  const atlas = new Atlas(2048), P = p.pal, seg = q === 'low' ? 0.6 : 0.35;
  const map = atlas.add('map', 256, 192, (g, w, h) => drawMap(g, w, h, pins));
  const stock = lib && new Stock(lib, p.style, k);
  const sc: Scene = { k, plan: p, atlas, lights: [], anchors: [], map, yaw: 0, lib: stock };
  const view = new Kit(rng);

  const floors: Surface[] = [];
  const floorCol = (f: Surface, i: number) => (i === 0 ? P.floor : f === 'tile' ? (p.style === 'healey' ? '#cfc8b8' : '#b8bec2') : f === 'carpet' ? '#8e8a84' : P.floor);
  for (const z of p.zones) {
    let i = floors.indexOf(z.floor); if (i < 0) i = floors.push(z.floor) - 1;
    const b = k.buf(`floor${Math.min(i, 2)}` as Mat), start = b.n;
    k.quad(`floor${Math.min(i, 2)}` as Mat, rgb(floorCol(z.floor, i)), [z.x0, 0, z.z1], [z.x1 - z.x0, 0, 0], [0, 0, z.z0 - z.z1], seg);
    for (let j = start; j < b.n; j++) { b.uv[j * 2] = b.pos[j * 3]; b.uv[j * 2 + 1] = b.pos[j * 3 + 2]; }
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
    sc.lights.push({ p: [cx, p.h - 0.35, cz], c: rgb(z.name === 'Bathroom' ? '#fff1dc' : P.lamp), power: (z.light ?? 1) * 1.15, range: Math.max(4.5, Math.hypot(z.x1 - z.x0, z.z1 - z.z0) * 0.75) });
    if (p.style === 'weston') { k.box('matte', rgb('#ddd'), cx, p.h - 0.07, cz, 0.32, 0.07, 1.2); k.box('glow', rgb('#fff0cc', 1.3), cx, p.h - 0.09, cz, 0.26, 0.02, 1.14); k.box('matte', rgb(P.ceiling), p.w / 2, p.h - 0.18, 0.5, p.w, 0.18, 0.3); }
    else if (!p.items.some((it) => (it.kind === 'ceilingfan' || it.kind === 'pendant') && Math.hypot(it.x - cx, it.z - cz) < 1.5)) {
      k.cyl('metal', rgb(P.metal), cx, p.h - 0.04, cz, 0.22, 0.04, 0.22, 20); k.ball('glow', rgb(P.lamp, 1.3), cx, p.h - 0.05, cz, 0.2, 0.07, 0.2, 16);
    }
  }
  k.quad('matte', rgb(P.ceiling), [0, p.h, 0], [p.w, 0, 0], [0, 0, p.d], seg);

  const trimH = 0.09;
  const wins: { p: V; n: [number, number]; w: number }[] = [];
  for (const side of ['n', 's', 'e', 'w'] as Face[]) {
    const len = side === 'n' || side === 's' ? p.w : p.d, [ox, oz, yaw] = wallFrame(p, side, len / 2);
    const lx = (at: number) => { const [x, z] = wallFrame(p, side, at); return (x - ox) * Math.cos(yaw) - (z - oz) * Math.sin(yaw); };
    const acc = p.accent.includes(side), mat: Mat = acc ? 'wall2' : 'wall', col = rgb(acc ? (p.accentKind === 'brick' ? '#ffffff' : P.accent) : P.wall);
    const holes = p.wins.filter((w) => w.side === side).map((w) => ({ ...w, c: lx(w.at) })).sort((a, b) => a.c - b.c);
    k.push(ox, 0, oz, yaw); view.push(ox, 0, oz, yaw);
    const panel = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 < 0.005 || y1 - y0 < 0.005) return;
      const b = k.buf(mat), s0 = b.n;
      k.quad(mat, col, [x1, y0, 0], [x0 - x1, 0, 0], [0, y1 - y0, 0], seg);
      for (let j = s0; j < b.n; j++) b.uv[j * 2] = b.pos[j * 3] + b.pos[j * 3 + 2], b.uv[j * 2 + 1] = b.pos[j * 3 + 1];
    };
    let cur = -len / 2;
    for (const w of holes) {
      const x0 = w.c - w.w / 2, x1 = w.c + w.w / 2, wh = w.top - w.sill;
      panel(cur, x0, 0, p.h); panel(x0, x1, 0, w.sill); panel(x0, x1, w.top, p.h); cur = x1;
      const fr = rgb(w.kind === 'sash' ? P.trim : w.kind === 'wide' ? '#2b2e31' : '#8c8f91'), R = 0.14;
      k.quad('matte', col, [x0, w.sill, 0], [0, 0, R], [0, wh, 0]); k.quad('matte', col, [x1, w.sill, R], [0, 0, -R], [0, wh, 0]);
      k.quad('matte', col, [x0, w.top, 0], [w.w, 0, 0], [0, 0, R]); k.quad('matte', col, [x0, w.sill, R], [w.w, 0, 0], [0, 0, -R]);
      const u0 = rng() * 0.5;
      view.quad('glow', [1, 1, 1], [x1, w.sill, R], [-w.w, 0, 0], [0, wh, 0], 0, [u0, 0.1, u0 + w.w / 7, 0.1 + Math.min(0.9, wh / 3.2)]);
      const t = w.kind === 'sash' ? 0.08 : 0.05;
      k.box('gloss', fr, w.c, w.top, -0.01, w.w + t * 2, t, 0.04); k.box('gloss', fr, w.c, w.sill - 0.04, -0.03, w.w + t * 2 + 0.04, 0.04, 0.1);
      for (const s of [-1, 1]) k.box('gloss', fr, w.c + s * (w.w / 2 + t / 2), w.sill, -0.01, t, wh, 0.04);
      const bars = w.kind === 'sash' ? 0 : Math.max(1, Math.round(w.w / 1.1) - 1);
      for (let i = 1; i <= bars; i++) k.box('gloss', fr, x0 + (i * w.w) / (bars + 1), w.sill, R - 0.03, 0.05, wh, 0.05);
      if (w.kind === 'sash') { k.box('gloss', fr, w.c, w.sill + wh / 2, R - 0.03, w.w, 0.05, 0.05); k.box('gloss', fr, w.c, w.sill, R - 0.03, 0.025, wh, 0.03); }
      const blind = w.kind === 'slider' ? stock?.get('blinds') : undefined, drape = w.kind === 'slider' ? undefined : stock?.get('curtains');
      if (blind) {
        const n = bars + 1, pw = w.w / n, bh = wh * 0.6;
        for (let i = 0; i < n; i++) stock!.put(blind, x0 + (i + 0.5) * pw, w.top - bh, R - 0.06, { s: [(pw - 0.02) / blind.w, bh / blind.h, 1] });
      } else if (drape) stock!.put(drape, w.c, 0.03, -0.02, { s: [(w.w + 0.9) / drape.w, Math.min(w.top + 0.15, p.h - 0.05) / drape.h, 1] });
      else if (w.kind === 'slider') for (let y = w.top - 0.04; y > w.top - wh * 0.35; y -= 0.045) k.box('matte', rgb(P.curtain), w.c, y, 0.04, w.w - 0.02, 0.03, 0.02);
      else {
        const cw = w.kind === 'sash' ? 0.4 : 0.5, bot = w.kind === 'sash' ? w.sill - 0.15 : 0.04;
        k.rod('metal', rgb(P.metal), [x0 - 0.35, w.top + 0.15, -0.1], [x1 + 0.35, w.top + 0.15, -0.1], 0.012);
        for (const s of [-1, 1]) k.sheet('fabric', rgb(P.curtain), 16, 6, (u, v) => [w.c + s * (w.w / 2 + 0.12) + (u - 0.5) * cw, bot + v * (w.top + 0.15 - bot), -0.1 + Math.sin(u * 25) * 0.035], true);
      }
      const [dx, dz] = FACE_DIR[side], wp = k.at(w.c, (w.sill + w.top) / 2, -0.2);
      wins.push({ p: wp, n: [-dx, -dz], w: w.w });
      const room = p.zones.find((z) => wp[0] >= z.x0 && wp[0] <= z.x1 && wp[2] >= z.z0 && wp[2] <= z.z1);
      const depth = room ? (dx ? room.x1 - room.x0 : room.z1 - room.z0) - 0.4 : 0, len2 = Math.min(depth - w.sill * 0.8, wh * 1.1);
      if (len2 > 0.4) { sunK.push(ox, 0, oz, yaw); sunK.flat([0, 0, 1, 1], w.c + 0.2, 0.025, -w.sill * 0.8 - len2 / 2, w.w * 1.15, len2, [1, 1, 1], 'glow', 0); sunK.pop(); }
    }
    panel(cur, len / 2, 0, p.h);
    k.box('gloss', rgb(P.trim), 0, 0, -0.01, len, trimH, 0.02);
    k.pop(); view.pop();
  }

  if (outer) {
    const o = 0.16, c = rgb('#bdb6a8');
    const ox0 = -o, ox1 = p.w + o, oz0 = -o, oz1 = p.d + o;
    for (const [a, b] of [[[ox0, oz1], [ox1, oz1]], [[ox1, oz0], [ox0, oz0]], [[ox1, oz1], [ox1, oz0]], [[ox0, oz0], [ox0, oz1]]] as [number, number][][])
      k.quad('matte', c, [a[0], -0.03, a[1]], [b[0] - a[0], 0, b[1] - a[1]], [0, p.h + 0.03, 0], 2);
    k.push(p.door, 0, oz1 + 0.01, Math.PI);
    k.box('wood', rgb('#5a3a24'), 0, 0, -0.02, 0.95, 2.08, 0.04); k.box('gloss', rgb(P.trim), 0, 2.08, -0.03, 1.1, 0.08, 0.06);
    for (const s of [-1, 1]) k.box('gloss', rgb(P.trim), s * 0.51, 0, -0.03, 0.07, 2.1, 0.06);
    k.ball('metal', rgb('#c9a54a'), -0.38, 1.0, -0.07, 0.035);
    if (label) k.decal(atlas.add('unit', 128, 64, (g, w, h) => drawLabel(g, w, h, label, '#2a2420', '#e8c878')), 0, 1.6, -0.045, 0.24, 0.12);
    k.pop();
  }

  const rects = wallRects(p);
  for (const r of rects) {
    k.box('wall', rgb(P.wall), (r.x0 + r.x1) / 2, r.y0, (r.z0 + r.z1) / 2, r.x1 - r.x0, r.h - r.y0, r.z1 - r.z0, seg);
    if (r.y0 === 0) k.box('gloss', rgb(P.trim), (r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2, r.x1 - r.x0 + 0.03, trimH, r.z1 - r.z0 + 0.03);
    else {
      const horiz = r.x1 - r.x0 > r.z1 - r.z0;
      for (const e of horiz ? [r.x0, r.x1] : [r.z0, r.z1]) k.box('gloss', rgb(P.trim), horiz ? e : (r.x0 + r.x1) / 2, 0, horiz ? (r.z0 + r.z1) / 2 : e, horiz ? 0.06 : 0.16, 2.13, horiz ? 0.16 : 0.06);
      k.box('gloss', rgb(P.trim), (r.x0 + r.x1) / 2, 2.08, (r.z0 + r.z1) / 2, r.x1 - r.x0 + (horiz ? 0.06 : 0.04), 0.06, r.z1 - r.z0 + (horiz ? 0.04 : 0.06));
    }
  }

  const entry = stock?.get('entry');
  if (entry) {
    k.push(p.door, 0, p.d + 0.025);
    stock!.put(entry, 0, 0, 0, { s: [1, Math.min(1, (p.h - 0.005) / entry.h), 1] });
    if (label) k.decal(atlas.add('unit', 128, 64, (g, w, h) => drawLabel(g, w, h, label, '#2a2420', '#e8c878')), 0, 1.6, -0.06, 0.24, 0.12);
    k.pop();
  } else {
    const dc = rgb(p.style === 'weston' ? '#7a5230' : p.style === 'john' ? '#3b4046' : '#5a3a24');
    k.box('wood', dc, p.door, 0, p.d - 0.025, 0.95, 2.08, 0.05);
    for (const s of [-1, 1]) k.box('gloss', rgb(P.trim), p.door + s * 0.51, 0, p.d - 0.03, 0.07, 2.15, 0.06);
    k.box('gloss', rgb(P.trim), p.door, 2.08, p.d - 0.03, 1.09, 0.07, 0.06);
    for (const y of [0.2, 1.15]) k.rbox('wood', rgb('#ffffff').map((_, i) => dc[i] * 0.85) as V, p.door, y, p.d - 0.055, 0.65, 0.75, 0.02, 0.008);
    k.ball('metal', rgb('#c9a54a'), p.door + 0.38, 1.0, p.d - 0.09, 0.035);
    if (label) k.decal(atlas.add('unit', 128, 64, (g, w, h) => drawLabel(g, w, h, label, '#2a2420', '#e8c878')), p.door, 1.6, p.d - 0.07, 0.24, 0.12);
    if (p.style === 'weston') { k.box('wood', dc, p.door, 2.15, p.d - 0.02, 0.95, Math.max(0.05, p.h - 2.17), 0.04); k.box('gloss', rgb('#c0261e'), p.door, 2.2, p.d - 0.07, 0.12, 0.14, 0.06); }
    if (p.style === 'weston') k.decal(atlas.add('wb', 160, 120, (g, w, h) => drawLabel(g, w, h, 'Go Illini!', '#fafafa', '#1f4fa0', 'italic bold')), p.door, 1.3, p.d - 0.07, 0.45, 0.34);
  }

  for (const it of p.items) {
    sc.yaw = FACE_YAW[it.face];
    k.push(it.x, it.y ?? 0, it.z, sc.yaw);
    furnish(sc, it);
    k.pop();
    if (isSolid(it)) { const r = rectOf(it), e = 0.22; k.flat([0, 0, 1, 1], it.x, 0.02, it.z, r.x1 - r.x0 + e * 2, r.z1 - r.z0 + e * 2, [1, 1, 1], 'shade', 0); }
  }

  const blockers = rects.filter((r) => r.y0 === 0);
  const blocked = (ax: number, az: number, bx: number, bz: number) => {
    for (const r of blockers) {
      let t0 = 0, t1 = 1;
      const dx = bx - ax, dz = bz - az;
      for (const [o, dd, lo, hi] of [[ax, dx, r.x0 + 0.02, r.x1 - 0.02], [az, dz, r.z0 + 0.02, r.z1 - 0.02]]) {
        if (Math.abs(dd) < 1e-9) { if (o < lo || o > hi) { t0 = 2; break; } continue; }
        let a = (lo - o) / dd, b = (hi - o) / dd; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) break;
      }
      if (t0 <= t1) return true;
    }
    return false;
  };
  const occ = p.items.filter(isSolid).map((it) => ({ ...rectOf(it), h: Math.min(it.h, 2.2) }));
  const bake = (b: Buf) => {
    const L = new Float32Array(b.n * 3), D = new Float32Array(b.n);
    const memo = new Map<string, number>();
    for (let i = 0; i < b.n; i++) {
      const nx = b.nor[i * 3], ny = b.nor[i * 3 + 1], nz = b.nor[i * 3 + 2];
      const x = b.pos[i * 3] + nx * 0.04, y = b.pos[i * 3 + 1] + ny * 0.04, z = b.pos[i * 3 + 2] + nz * 0.04;
      const key = `${Math.round(x * 25)},${Math.round(y * 25)},${Math.round(z * 25)},${Math.round(nx * 3)},${Math.round(ny * 3)},${Math.round(nz * 3)}`;
      const m = memo.get(key);
      if (m !== undefined) { L[i * 3] = L[m * 3]; L[i * 3 + 1] = L[m * 3 + 1]; L[i * 3 + 2] = L[m * 3 + 2]; D[i] = D[m]; continue; }
      memo.set(key, i);
      const ds = [x, p.w - x, y, p.h - y, z, p.d - z].map((e) => Math.max(0, e)).sort((a, c) => a - c);
      let ao = 1 - 0.38 * Math.exp(-ds[1] / 0.35) - 0.15 * Math.exp(-ds[2] / 0.5);
      for (const r of blockers) { const dd = Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)); if (dd > 0.03) ao *= 1 - 0.3 * Math.exp(-dd / 0.3) * (Math.abs(ny) > 0.5 ? 1 : 0.5); }
      for (const o of occ) {
        if (y > o.h + 0.3) continue;
        const dd = Math.hypot(Math.max(o.x0 - x, 0, x - o.x1), Math.max(o.z0 - z, 0, z - o.z1), Math.max(0, y - o.h));
        if (dd > 0.05 && dd < 0.8) ao *= 1 - 0.22 * Math.exp(-dd / 0.25);
      }
      const hemi = 0.85 + 0.15 * ny;
      if (x < -0.1 || z < -0.1 || x > p.w + 0.1 || z > p.d + 0.1) { L[i * 3] = L[i * 3 + 1] = L[i * 3 + 2] = 0.6; D[i] = 0.3; continue; }
      let lr = 0.13, lg = 0.115, lb = 0.1;
      for (const l of sc.lights) {
        const dx = l.p[0] - x, dy = l.p[1] - y, dz = l.p[2] - z, dist = Math.hypot(dx, dy, dz) || 1e-3;
        if (dist > l.range) continue;
        const fall = (1 - dist / l.range) ** 1.6 * l.power * (blocked(x, z, l.p[0], l.p[2]) ? 0.12 : 1);
        const ndl = 0.35 + 0.65 * Math.max(0, (nx * dx + ny * dy + nz * dz) / dist);
        const e = fall * ndl * 1.5; lr += l.c[0] * e; lg += l.c[1] * e; lb += l.c[2] * e;
      }
      let day = 0.26;
      for (const w of wins) {
        const dx = w.p[0] - x, dy = w.p[1] - y, dz = w.p[2] - z, dist = Math.hypot(dx, dy, dz) || 1e-3;
        const out = Math.max(0, -(dx * w.n[0] + dz * w.n[1]) / dist);
        const ndl = 0.3 + 0.7 * Math.max(0, (nx * dx + ny * dy + nz * dz) / dist);
        day += ((1.6 * w.w) / (1.5 + dist * dist * 0.35)) * (0.3 + out) * ndl * (blocked(x, z, w.p[0], w.p[2]) ? 0.25 : 1);
      }
      const f = ao * hemi;
      L[i * 3] = Math.min(lr, 2.2) * f; L[i * 3 + 1] = Math.min(lg, 2.2) * f; L[i * 3 + 2] = Math.min(lb, 2.2) * f; D[i] = Math.min(day, 2) * f;
    }
    return { L, D };
  };

  const uLamp = uniform(1), uDay = uniform(1), uSun = uniform(0), uTint = uniform(new THREE.Color(1, 1, 1));
  const group = new THREE.Group(); group.name = 'home-unit';
  const mats: THREE.Material[] = [];
  const geom = (b: Buf, lit: boolean, own = true) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    if (own) g.setAttribute('albedo', new THREE.Float32BufferAttribute(b.col, 3));
    if (lit) { const { L, D } = bake(b); g.setAttribute('lampL', new THREE.Float32BufferAttribute(L, 3)); g.setAttribute('dayL', new THREE.Float32BufferAttribute(D, 1)); }
    g.setIndex(b.idx); g.computeBoundingSphere();
    return g;
  };
  const surfFor: Partial<Record<Mat, Surf>> = { wood: surf('wood'), fabric: surf('fabric'), wall: surf(p.wall), wall2: surf(p.accentKind) };
  floors.slice(0, 3).forEach((f, i) => (surfFor[`floor${i}` as Mat] = surf(f)));
  for (const [name, b] of k.bufs) {
    if (!b.n) continue;
    const m = new THREE.MeshBasicNodeMaterial(); mats.push(m);
    const alb = attribute('albedo', 'vec3');
    const lit = !['glow', 'shade', 'glass', 'screen'].includes(name);
    if (name === 'glow') {
      m.colorNode = alb.mul(mix(float(0.25), float(1), uLamp));
    } else if (name === 'screen') {
      m.colorNode = texture(atlas.map).rgb.mul(1.2);
    } else if (name === 'shade') {
      m.colorNode = vec3(0); m.opacityNode = texture(shared.shadow).a.mul(0.45); m.transparent = true; m.depthWrite = false;
      m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
    } else if (name === 'glass') {
      m.colorNode = alb.mul(0.6); m.opacityNode = float(0.18); m.transparent = true; m.depthWrite = false;
    } else {
      const lamp = attribute('lampL', 'vec3'), day = attribute('dayL', 'float');
      const light = lamp.mul(uLamp).add(uTint.mul(day).mul(uDay)).add(vec3(0.03, 0.036, 0.055));
      const s = surfFor[name];
      const base = name === 'decal' ? alb.mul(texture(atlas.map).rgb) : s ? alb.mul(texture(s.map, uv().div(s.tile)).rgb) : alb;
      let out: THREE.Node<'vec3'> = base.mul(light) as THREE.Node<'vec3'>;
      if (name === 'gloss' || name === 'metal' || name.startsWith('floor')) {
        const ndv = max(dot(normalView, positionViewDirection), 0);
        const fres = pow(float(1).sub(ndv), 4);
        const refl = reflect(positionViewDirection.negate(), normalView);
        const env = mix(float(0.35), float(1.3), abs(refl.y)).mul(light);
        if (name === 'metal') out = base.mul(env).mul(0.9).add(light.mul(fres).mul(0.15)) as THREE.Node<'vec3'>;
        else out = out.add(light.mul(fres).mul(name === 'gloss' ? 0.12 : 0.05)) as THREE.Node<'vec3'>;
      }
      m.colorNode = name === 'decal' ? saturation(out, 0.85) : out;
    }
    m.fog = false;
    const mesh = new THREE.Mesh(geom(b, lit), m); mesh.name = `home:${name}`; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  for (const [src, b] of stock?.bufs ?? []) {
    const m = new THREE.MeshBasicNodeMaterial({ side: src.side, fog: false }); mats.push(m);
    const tex = src.map ? texture(src.map) : null, col = vec3(src.color.r, src.color.g, src.color.b);
    const tinted = b.col.length > 0 && b.col.length === b.pos.length, hue = tinted ? col.mul(attribute('albedo', 'vec3')) : col;
    const base = (tex ? tex.rgb.mul(hue) : hue) as THREE.Node<'vec3'>;
    const lit = !src.transparent && !src.name.startsWith('emissive_');
    if (src.transparent) { m.colorNode = base.mul(0.6); m.opacityNode = float(Math.max(0.15, src.opacity)); m.transparent = true; m.depthWrite = false; }
    else if (!lit) {
      const e = src.emissive?.getHex() ? src.emissive : src.color, glow = vec3(e.r, e.g, e.b).mul(Math.min(1.6, src.emissive?.getHex() ? Math.max(1, src.emissiveIntensity) : 1.2));
      const on = (tex ? tex.rgb.mul(glow) : glow) as THREE.Node<'vec3'>;
      m.colorNode = /screen|led/.test(src.name) ? on : mix(base.mul(0.25), on, uLamp);
    } else {
      const light = attribute('lampL', 'vec3').mul(uLamp).add(uTint.mul(attribute('dayL', 'float')).mul(uDay)).add(vec3(0.03, 0.036, 0.055));
      const orm = src.roughnessMap ? texture(src.roughnessMap) : null;
      const metal = orm ? orm.b.mul(src.metalness) : float(src.metalness ?? 0), shine = (orm ? orm.g.mul(src.roughness) : float(src.roughness ?? 0.8)).oneMinus();
      const fres = pow(float(1).sub(max(dot(normalView, positionViewDirection), 0)), 4);
      const env = mix(float(0.6), float(1.5), abs(reflect(positionViewDirection.negate(), normalView).y));
      let out = base.mul(light).mul(mix(float(1.1), env, metal.mul(0.7))).add(light.mul(fres).mul(shine).mul(0.25)).add(light.mul(metal).mul(0.06));
      if (src.aoMap) out = out.mul(texture(src.aoMap).r);
      m.colorNode = out;
      if (tex && src.alphaTest > 0) { m.opacityNode = tex.a; m.alphaTest = src.alphaTest; }
    }
    const mesh = new THREE.Mesh(withVertexAlpha(withSecondUv(geom(b, lit, tinted), b), b, m, src), m); mesh.name = 'home:model'; mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  const vb = view.bufs.get('glow');
  if (vb) {
    const m = new THREE.MeshBasicNodeMaterial(); mats.push(m);
    m.colorNode = mix(texture(shared.night).rgb.mul(0.8), texture(shared.day).rgb.mul(uTint).mul(1.3), uDay);
    group.add(new THREE.Mesh(geom(vb, false), m));
  }
  const sb = sunK.bufs.get('glow');
  if (sb) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(m);
    m.colorNode = vec3(1.0, 0.85, 0.62).mul(texture(shared.sun).a).mul(uSun).mul(0.22);
    group.add(new THREE.Mesh(geom(sb, false), m));
  }
  const partMat = (at: V) => {
    const b = new Buf(); b.pos.push(...at); b.nor.push(0, 1, 0);
    const { L, D } = bake(b), m = new THREE.MeshBasicNodeMaterial(); mats.push(m);
    const light = vec3(L[0], L[1], L[2]).mul(uLamp).add(uTint.mul(D[0]).mul(uDay)).add(vec3(0.03, 0.036, 0.055));
    m.colorNode = attribute('color', 'vec3').mul(light).mul(normalWorld.dot(vec3(0.5, 0.8, 0.33)).mul(0.25).add(0.8));
    m.fog = false;
    return m;
  };
  for (const m of mats) (m as THREE.MeshBasicNodeMaterial).fog = false;
  return {
    group, anchors: sc.anchors, partMat,
    setLight(l, d, t, s) { uLamp.value = l; uDay.value = d; uTint.value.copy(t); uSun.value = s; },
    dispose() { group.removeFromParent(); group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); mats.forEach((m) => m.dispose()); atlas.map.dispose(); },
  };
}
