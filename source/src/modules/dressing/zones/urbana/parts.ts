import { catenary, leaf, lib, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';

export const BRICK = lib('brick_red', 0x8a4a38);
export const STONE = lib('limestone', 0xa89e8a);
export const WOOD = lib('wood', 0x80604a);
export const PAVE = lib('pavers', 0x7a5a4c);
export const MULCH = lib('gravel', 0x5c4636);
export const GRAVEL = lib('gravel', 0x8a8378);
const CONE = 'veg_flower_coneflower', REED = 'veg_ornamental_grass_fountain';
export const IRON = solid(0x1e2021, { rough: 0.45, metal: 0.5 });
export const BRONZE = solid(0x5a4630, { rough: 0.4, metal: 0.7 });
export const BULB = solid(0xffc27a, { rough: 0.2, glow: 6 });
const CABLE = solid(0x151515, { rough: 0.6 });

export const TAU = Math.PI * 2;
export const pickOf = <T>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];

export const MAGENTA = 0xc0287a, VIOLET = 0x6a48c8, WHITE = 0xe8ecf0, RED = 0xc8202e;
const BLOOMS = [MAGENTA, VIOLET, WHITE, RED];
const GREENS = [0x447a2e, 0x508634, 0x3a7032];
const GRASSES = [0x4e7a30, 0x5a8436, 0x44703a];

function bloom(k: Kit, p: V3, d: V3, size: number, s: Surf, heart: Surf, ao: number) {
  const l = Math.hypot(d[0], d[2]), ux = l > 1e-6 ? -d[2] / l : 1, uz = l > 1e-6 ? d[0] / l : 0;
  const v: V3 = [d[1] * uz, d[2] * ux - d[0] * uz, -d[1] * ux];
  const P = (a: number, r: number, lift = 0): V3 => {
    const c = Math.cos(a) * r, e = Math.sin(a) * r;
    return [p[0] + ux * c + v[0] * e + d[0] * lift, p[1] + v[1] * e + d[1] * lift, p[2] + uz * c + v[2] * e + d[2] * lift];
  };
  const turn = k.vary() * TAU, o = { toward: d, soft: [d, d, d], ao: [ao * 0.65, ao * 1.05, ao * 1.05] };
  const mid = P(0, 0, -size * 0.25);
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * TAU;
    k.face(s, [mid, P(a - 0.6, size, size * 0.12), P(a + 0.6, size, size * 0.12)], o);
  }
  k.face(heart, [P(turn, size * 0.28), P(turn + 2.1, size * 0.28), P(turn + 4.2, size * 0.28)], { toward: d, soft: [d, d, d] });
}

export function flowers(k: Kit, x: number, y: number, z: number, r: number, color?: number) {
  const c = color ?? pickOf(k.rng, BLOOMS), R = k.vary, base = leaf(c), heart = leaf(c === WHITE ? 0xb8c890 : 0x3a1a3a);
  const cy = y + r * 0.45, ry = r * 0.7;
  if (!k.near) {
    k.shrub(x, cy, z, r, ry, r, { color: GREENS[0] });
    k.shrub(x, cy + ry * 0.35, z, r * 0.75, ry * 0.75, r * 0.75, { color: c });
    return;
  }
  k.shrub(x, cy, z, r * 0.92, ry * 0.9, r * 0.92, { color: GREENS[Math.floor(R() * 3)], leafSize: r > 0.25 ? 0.17 : 0.12 });
  const n = Math.round(12 + r * 90);
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996 + R() * 0.4, h = Math.min(0.99, 0.97 - (i / n) * 1.1 + (R() - 0.5) * 0.15), q = Math.sqrt(1 - h * h), f = 1.0 + R() * 0.18;
    const d: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], up = h + 0.6, m = Math.hypot(q, up);
    const n3: V3 = [d[0] / m, up / m, d[2] / m];
    bloom(k, [x + d[0] * r * f, cy + d[1] * ry * f, z + d[2] * r * f], n3, 0.035 + R() * 0.018, shade(base, 0.8 + R() * 0.35), heart, 0.65 + 0.4 * Math.max(0, h));
  }
}

export function coneflower(k: Kit, x: number, y: number, z: number, h: number, color = MAGENTA) {
  if (k.near && k.model(CONE, x, y, z, k.rng() * TAU, h / 0.82)) return;
  k.shrub(x, y + h * 0.3, z, h * 0.35, h * 0.35, h * 0.35, { color: GREENS[0], leafSize: 0.14 });
  if (!k.near) return;
  const R = k.vary, stem: V3 = [0, 1, 0], s = leaf(GREENS[1]);
  for (let i = 0; i < 7; i++) {
    const a = R() * TAU, o = h * (0.1 + R() * 0.3), top: V3 = [x + Math.cos(a) * o, y + h * (0.75 + R() * 0.3), z + Math.sin(a) * o];
    k.face(s, [[x - 0.008, y + h * 0.4, z], [x + 0.008, y + h * 0.4, z], top], { toward: stem, soft: [stem, stem, stem] });
    bloom(k, top, stem, 0.06, leaf(color), leaf(0x5a3a28), 1);
  }
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, color?: number) {
  const c = color ?? pickOf(k.rng, GRASSES), turn = k.rng() * TAU;
  if (k.near && k.model(REED, x, y, z, turn, h / 0.9)) return;
  k.tuft(x, y, z, h, h * 0.45, c);
  if (k.near && h > 0.5) k.tuft(x + 0.04, y, z - 0.03, h * 0.7, h * 0.5, c);
}

export function bush(k: Kit, x: number, y: number, z: number, r: number, h = r * 0.8, color?: number) {
  k.shrub(x, y + h * 0.8, z, r, h, r, { color: color ?? pickOf(k.rng, GREENS), leafSize: r > 0.5 ? 0.16 : 0.12 });
}

function hosta(k: Kit, x: number, y: number, z: number, r = 0.22) {
  if (!k.near) return;
  const R = k.vary;
  for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + ring, L = r * (1 - ring * 0.25), up = [0.3, 0.65, 1.2][ring], c = Math.cos(a), s = Math.sin(a);
    const sf = shade(leaf([0x3f7038, 0x4c8040, 0x5c9248][ring]), 0.9 + R() * 0.2), P = (f: number, w: number, arch = 0): V3 => [x + c * L * f - s * w * L, y + L * (f * up + arch) + 0.03 * ring, z + s * L * f + c * w * L];
    const n: V3 = [c * 0.3, 1, s * 0.3];
    k.face(sf, [P(0.1, 0), P(0.55, 0.36, 0.15), P(1, 0), P(0.55, -0.36, 0.15)], { toward: [0, 1, 0], soft: [n, n, n, n], ao: [0.5, 1, 1.1, 1] });
  }
}

export function spill(k: Kit, x0: number, x1: number, y: number, z: number, out: number, drop = 0.35) {
  if (!k.near) return;
  const R = k.vary, s = leaf(0x4a822e), n3: V3 = [0, 0.7, out], soft = [n3, n3, n3, n3];
  for (let x = x0; x < x1; x += 0.06) {
    if (R() < 0.3) continue;
    const d = drop * (0.25 + R() * 0.85), n = Math.max(3, Math.round(d / 0.045)), px = x + R() * 0.05, sway = (R() - 0.5) * 0.12;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.3) / n, side = i % 2 ? 1 : -1, cx = px + sway * t + side * 0.015, cy = y + 0.04 - d * t * (0.5 + 0.5 * t) - 0.04 * t, cz = z + out * (0.03 + 0.1 * Math.sin(t * 1.6));
      const w = 0.03 * (1.15 - t * 0.45) * (0.8 + R() * 0.4), dx = side * w * 1.3, dy = -w * 1.2, mx = cx + dx * 0.5, my = cy + dy * 0.5, ox = -dy * 0.38, oy = dx * 0.38;
      k.face(shade(s, 0.7 + R() * 0.5), [[cx, cy, cz], [mx + ox, my + oy, cz], [cx + dx, cy + dy, cz + out * 0.015], [mx - ox, my - oy, cz]], { toward: [0, 0.5, out], soft });
    }
  }
}

function planting(k: Kit, x0: number, z0: number, x1: number, z1: number, y: number, o: { tall?: number; tone?: number; dense?: number } = {}) {
  const w = x1 - x0, d = z1 - z0, tall = o.tall ?? 0.8, step = 0.62 / (o.dense ?? 1);
  const nx = Math.max(1, Math.round(w / step)), nz = Math.max(1, Math.round(d / step)), tone = o.tone ?? pickOf(k.rng, BLOOMS);
  const r = Math.min(0.36, Math.max(0.2, Math.min(w / nx, d / nz) * 0.6));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const px = x0 + ((i + 0.3 + k.rng() * 0.4) / nx) * w, pz = z0 + ((j + 0.3 + k.rng() * 0.4) / nz) * d, v = k.rng();
    if (v < 0.26) grass(k, px, y, pz, tall * (0.8 + k.rng() * 0.4));
    else if (v < 0.72) flowers(k, px, y - 0.03, pz, r * 0.85, k.rng() < 0.8 ? tone : undefined);
    else if (v < 0.9) bush(k, px, y, pz, r, r * 0.85);
    else { hosta(k, px - 0.1, y, pz); hosta(k, px + 0.12, y, pz + 0.05, 0.18); }
  }
}

export function flowerPot(k: Kit, x: number, y: number, z: number, r: number, glaze: number, tone: number) {
  const h = r * 1.5;
  k.lathe(solid(glaze, { rough: 0.3 }), x, y - 0.02, z, [[r * 0.68, 0], [r * 0.74, h * 0.08], [r * 0.96, h * 0.82], [r * 1.08, h * 0.85], [r * 1.08, h], [r * 0.92, h], [r * 0.9, h * 0.9]], 16);
  k.cyl(solid(0x4a3a2c, { rough: 1 }), x, y + h * 0.85, z, r * 0.92, 0.02, { seg: 12 });
  flowers(k, x, y + h * 0.85 - 0.03, z, r * 1.25, tone);
}

 
function masonryBox(k: Kit, w: number, d: number, h: number, body: Surf = BRICK, cap: Surf = STONE, y = 0) {
  k.box(body, -w / 2, y - 0.25, -d / 2, w / 2, y + h - 0.08, d / 2);
  const t = 0.16, e = 0.035;
  if (!k.near) { k.box(cap, -w / 2 - e, y + h - 0.08, -d / 2 - e, w / 2 + e, y + h, d / 2 + e, 0, 'b'); return; }
  for (const s of [-1, 1]) {
    k.box(cap, -w / 2 - e, y + h - 0.09, s * (d / 2 + e), w / 2 + e, y + h, s * (d / 2 - t + e), 0.02);
    k.box(shade(cap, 0.96), s * (w / 2 + e), y + h - 0.09, -d / 2 + t - e, s * (w / 2 - t + e), y + h - 0.001, d / 2 - t + e, 0.015, 'fk');
  }
  k.face(MULCH, [[-w / 2 + 0.1, y + h - 0.04, -d / 2 + 0.1], [w / 2 - 0.1, y + h - 0.04, -d / 2 + 0.1], [w / 2 - 0.1, y + h - 0.04, d / 2 - 0.1], [-w / 2 + 0.1, y + h - 0.04, d / 2 - 0.1]], { toward: [0, 1, 0] });
}

export function brickPlanter(k: Kit, w: number, d: number, h = 0.55, o: { tall?: number; tone?: number } = {}) {
  masonryBox(k, w, d, h);
  k.detail(() => k.box(shade(STONE, 0.85), -w / 2 - 0.03, -0.2, -d / 2 - 0.03, w / 2 + 0.03, 0.1, d / 2 + 0.03, 0.015, 'b'));
  planting(k, -w / 2 + 0.18, -d / 2 + 0.16, w / 2 - 0.18, d / 2 - 0.16, h - 0.05, o);
  spill(k, -w / 2 + 0.1, w / 2 - 0.1, h, -d / 2 - 0.01, -1, h * 0.55);
}

export function timberPlanter(k: Kit, w: number, d: number, h: number, wood: Surf = WOOD, o: { tall?: number; tone?: number } = {}) {
  if (!k.near) k.box(wood, -w / 2, -0.1, -d / 2, w / 2, h, d / 2);
  else {
    const n = Math.max(3, Math.round(h / 0.13)), s = h / n;
    k.box(shade(wood, 0.45), -w / 2 + 0.02, -0.15, -d / 2 + 0.02, w / 2 - 0.02, h - 0.04, d / 2 - 0.02, 0, 'bt');
    for (let i = 0; i < n; i++) k.box(shade(wood, 0.85 + k.vary() * 0.3), -w / 2, i * s + 0.006, -d / 2, w / 2, (i + 1) * s - 0.006, d / 2, 0.008, 'bt');
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.cbox(IRON, a * (w / 2 - 0.02), -0.05, b * (d / 2 - 0.02), 0.06, h + 0.03, 0.06, 0.005);
    for (const a of [-1, 1]) {
      k.cbox(wood, 0, h - 0.04, a * (d / 2 - 0.03), w + 0.04, 0.04, 0.1, 0.008);
      k.cbox(wood, a * (w / 2 - 0.03), h - 0.04, 0, 0.1, 0.039, d - 0.16, 0.008);
    }
    k.face(MULCH, [[-w / 2 + 0.07, h - 0.03, -d / 2 + 0.07], [w / 2 - 0.07, h - 0.03, -d / 2 + 0.07], [w / 2 - 0.07, h - 0.03, d / 2 - 0.07], [-w / 2 + 0.07, h - 0.03, d / 2 - 0.07]], { toward: [0, 1, 0] });
  }
  planting(k, -w / 2 + 0.12, -d / 2 + 0.1, w / 2 - 0.12, d / 2 - 0.1, h - 0.04, { tall: 0.55, ...o });
}

export function urn(k: Kit, color = 0x27497e, s = 1) {
  k.scaled(0, 0, 0, s, () => {
    k.lathe(solid(color, { rough: 0.25 }), 0, -0.05, 0, [[0.2, 0], [0.22, 0.08], [0.33, 0.35], [0.37, 0.55], [0.35, 0.66], [0.39, 0.68], [0.39, 0.74], [0.34, 0.74], [0.33, 0.69]], 20);
    k.cyl(MULCH, 0, 0.66, 0, 0.33, 0.03, { seg: 14 });
    grass(k, 0, 0.66, 0, 0.75);
    const tone = pickOf(k.rng, BLOOMS);
    flowers(k, 0.12, 0.66, -0.12, 0.2, tone); flowers(k, -0.14, 0.66, 0.06, 0.2, tone);
    k.detail(() => { for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i / 4) * TAU, () => spill(k, -0.18, 0.18, 0.7, -0.37, -1, 0.25)); });
  });
}

 
function chair(k: Kit, s: Surf) {
  k.cbox(s, 0, 0.43, 0, 0.4, 0.03, 0.4, 0.01, k.near ? ' ' : 'b');
  if (!k.near) { k.cbox(s, 0, 0.46, 0.19, 0.4, 0.4, 0.03); k.cbox(s, 0, 0, 0, 0.3, 0.43, 0.3); return; }
  for (const a of [-1, 1]) {
    k.tube(s, [[a * 0.2, 0, -0.2], [a * 0.17, 0.44, -0.17]], 0.013, { seg: 5, caps: false });
    k.tube(s, [[a * 0.2, 0, 0.22], [a * 0.17, 0.44, 0.17], [a * 0.18, 0.78, 0.23], [a * 0.1, 0.86, 0.25], [0, 0.87, 0.255]], 0.013, { seg: 5, caps: false });
  }
  k.rod(s, [-0.19, 0.2, -0.19], [0.19, 0.2, -0.19], 0.01, 4); k.rod(s, [-0.19, 0.2, 0.2], [0.19, 0.2, 0.2], 0.01, 4);
  k.rot(0, 0.66, 0.215, 0.17, 0, 0, () => { k.cbox(s, 0, 0, 0, 0.36, 0.09, 0.015, 0); });
}

export function bistro(k: Kit, color: number, chairs = 2, top: Surf = solid(color, { rough: 0.4, metal: 0.3 })) {
  const s = solid(color, { rough: 0.4, metal: 0.3 });
  k.cyl(top, 0, 0.72, 0, 0.36, 0.03, { seg: 20, caps: true });
  k.cyl(IRON, 0, 0, 0, 0.025, 0.72, { seg: 8, caps: false });
  k.detail(() => {
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.rod(IRON, [0, 0.12, 0], [Math.cos(a) * 0.28, 0.01, Math.sin(a) * 0.28], 0.018, 5); }
    k.cyl(BULB, 0.05, 0.75, 0, 0.03, 0.06, { seg: 6 });
    if (k.vary() < 0.7) for (const a of [-1, 1]) k.cyl(solid(0xd9a53a, { rough: 0.2 }), a * 0.2, 0.75, 0.08 * a, 0.035, 0.13, { seg: 8, top: 0.042 });
  });
  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * TAU + (k.rng() - 0.5) * 0.4, d = 0.55;
    k.at(Math.cos(a) * d, 0, Math.sin(a) * d, Math.atan2(Math.cos(a), Math.sin(a)) + (k.rng() - 0.5) * 0.4, () => chair(k, s));
  }
}

export function picnic(k: Kit, wood: Surf = WOOD) {
  const L = 1.8;
  const n = k.pick(5, 1), pw = 0.76 / n;
  for (let i = 0; i < n; i++) k.cbox(shade(wood, 0.85 + k.vary() * 0.3), 0, 0.72, -0.38 + (i + 0.5) * pw, L, 0.045, pw - (k.near ? 0.012 : 0), 0.008);
  for (const s of [-1, 1]) {
    const m = k.pick(2, 1), bw = 0.28 / m;
    for (let i = 0; i < m; i++) k.cbox(shade(wood, 0.85 + k.vary() * 0.3), 0, 0.41, s * 0.66 - 0.14 + (i + 0.5) * bw, L, 0.045, bw - (k.near ? 0.012 : 0), 0.008);
  }
  for (const x of [-0.62, 0.62]) {
    for (const s of [-1, 1]) k.beam(shade(wood, 0.8), [x, -0.05, s * 0.68], [x, 0.72, s * 0.22], 0.05, 0.13, 0);
    k.beam(shade(wood, 0.8), [x + 0.05, 0.36, -0.78], [x + 0.05, 0.36, 0.78], 0.045, 0.1, 0);
    k.detail(() => { k.beam(shade(wood, 0.8), [x + 0.05, 0.68, -0.35], [x + 0.05, 0.68, 0.35], 0.045, 0.08, 0); k.beam(shade(wood, 0.8), [x, 0.36, 0], [x * 0.3, 0.72, 0], 0.045, 0.08, 0); });
  }
}

export function umbrella(k: Kit, y: number, r: number, colors: number[]) {
  k.cyl(WOOD, 0, 0.7, 0, 0.022, y - 0.45, { seg: 8 });
  const N = 8, top = y + 0.45, sub = k.pick(4, 1);
  for (let i = 0; i < N; i++) {
    const s = leaf(colors[i % colors.length]), g: V3[][] = [], a0 = (i / N) * TAU;
    for (let j = 0; j <= sub; j++) {
      const t = j / sub, row: V3[] = [];
      for (let c = 0; c <= sub; c++) {
        const u = c / sub, a = a0 + (u / N) * TAU, flat = Math.cos(Math.PI / N) / Math.cos((u - 0.5) * (TAU / N)), q = r * t * flat;
        row.push([Math.cos(a) * q, top - 0.45 * Math.pow(t, 0.85) - Math.sin(u * Math.PI) * 0.04 * t, Math.sin(a) * q]);
      }
      g.push(row);
    }
    k.grid(s, g);
    const e0 = g[sub][0], e1 = g[sub][sub];
    k.detail(() => {
      k.face(s, [e0, e1, [e1[0], e1[1] - 0.1, e1[2]], [e0[0], e0[1] - 0.1, e0[2]]]);
      k.rod(WOOD, [0, y - 0.2, 0], [e0[0] * 0.55, y + 0.14, e0[2] * 0.55], 0.01, 4);
    });
  }
}

export function bench(k: Kit, L = 1.8, wood: Surf = WOOD) {
  const n = k.pick(4, 1);
  for (let i = 0; i < n; i++) k.cbox(shade(wood, 0.85 + k.vary() * 0.3), 0, 0.42, -0.22 + ((i + 0.5) * 0.44) / n, L, 0.04, 0.44 / n - (k.near ? 0.015 : 0), 0.01);
  k.rot(0, 0.52, 0.24, 0.22, 0, 0, () => { const m = k.pick(3, 1); for (let i = 0; i < m; i++) k.cbox(shade(wood, 0.85 + k.vary() * 0.3), 0, (i * 0.36) / m, 0, L, 0.36 / m - (k.near ? 0.025 : 0), 0.035, 0.01); });
  for (const s of [-1, 1]) {
    const x = s * (L / 2 - 0.12);
    if (!k.near) { k.cbox(IRON, x, 0, 0, 0.05, 0.42, 0.4); continue; }
    k.tube(IRON, [[x, 0, -0.24], [x, 0.4, -0.18], [x, 0.6, -0.22], [x, 0.66, -0.12], [x, 0.64, 0.26]], 0.025, { seg: 6 });
    k.tube(IRON, [[x, 0, 0.26], [x, 0.4, 0.18], [x, 0.5, 0.27], [x, 0.88, 0.35]], 0.025, { seg: 6 });
    k.rod(IRON, [x, 0.4, -0.2], [x, 0.4, 0.2], 0.022, 6);
  }
}

export function barrel(k: Kit) {
  const w = shade(WOOD, 0.8), prof: P2[] = [[0.25, -0.02], [0.25, 0], [0.29, 0.2], [0.31, 0.45], [0.29, 0.7], [0.25, 0.9], [0.23, 0.9], [0.23, 0.87], [0, 0.87]];
  k.lathe(w, 0, 0, 0, prof, 18);
  k.detail(() => { for (const [y, r] of [[0.08, 0.268], [0.26, 0.3], [0.6, 0.302], [0.8, 0.27]]) k.cyl(IRON, 0, y, 0, r + 0.006, 0.05, { seg: 18, caps: false, top: (y > 0.45 ? r - 0.008 : r + 0.01) + 0.006 }); });
}

 
export function festoon(k: Kit, a: V3, b: V3, sag = 0.4, gap = 0.6) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(2, Math.round(L / (k.near ? gap : gap * 2)));
  if (k.near) k.cable(CABLE, a, b, sag, 0.007);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = catenary(a, b, sag, (i + 0.5) / n);
    if (!k.near) { k.cbox(BULB, x, y - 0.1, z, 0.07, 0.09, 0.07, 0, 't'); continue; }
    k.cyl(CABLE, x, y - 0.05, z, 0.016, 0.05, { seg: 5, caps: false });
    k.lathe(BULB, x, y - 0.13, z, [[0, 0], [0.032, 0.03], [0.016, 0.08]], 6);
  }
}

export function lightPost(k: Kit, x: number, z: number, h: number, y = 0, s: Surf = IRON) {
  k.cbox(s, x, y - 0.2, z, 0.1, h + 0.2, 0.1, 0.01);
  k.detail(() => { k.cbox(IRON, x, y - 0.1, z, 0.16, 0.35, 0.16, 0.01, 'b'); k.cbox(s, x, y + h, z, 0.13, 0.03, 0.13, 0.01); });
}

export function pickets(k: Kit, x0: number, z0: number, x1: number, z1: number, h = 0.9, y0 = 0, y1 = y0) {
  const L = Math.hypot(x1 - x0, z1 - z0), P = (t: number, y: number): V3 => [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + y, z0 + (z1 - z0) * t];
  k.beam(IRON, P(0, h), P(1, h), 0.05, 0.04, 0.008);
  k.beam(IRON, P(0, 0.15), P(1, 0.15), 0.03, 0.04, 0);
  const posts = Math.max(1, Math.round(L / 2));
  for (let i = 0; i <= posts; i++) { const p = P(i / posts, 0); k.cbox(IRON, p[0], p[1] - 0.2, p[2], 0.07, h + 0.26, 0.07, 0); k.detail(() => k.ball(IRON, p[0], p[1] + h + 0.09, p[2], 0.045, 8)); }
  const n = Math.round(L / k.pick(0.13, 0.5));
  for (let i = 1; i < n; i++) { const p = P(i / n, 0); k.cbox(IRON, p[0], p[1] + 0.1, p[2], 0.018, h - 0.1, 0.018, 0, 'bt'); }
}

export function slatRail(k: Kit, x0: number, x1: number, z: number, h = 0.95, y = 0, wood: Surf = WOOD) {
  const L = x1 - x0, n = Math.max(1, Math.ceil(L / 1.8));
  for (let i = 0; i <= n; i++) k.cbox(shade(wood, 0.8), x0 + (L * i) / n, y - 0.15, z, 0.11, h + 0.15, 0.11, 0.012);
  k.cbox(wood, (x0 + x1) / 2, y + h, z, L + 0.16, 0.05, 0.18, 0.012);
  const m = k.pick(4, 1), s = (h - 0.15) / m;
  for (let i = 0; i < m; i++) k.cbox(shade(wood, 0.8 + k.vary() * 0.35), (x0 + x1) / 2, y + 0.12 + i * s, z, L, s * (k.near ? 0.72 : 1), 0.035, 0.006);
}

export function deck(k: Kit, w: number, d: number, h: number, wood: Surf = WOOD, drop = 0.4) {
  k.box(shade(wood, 0.6), -w / 2, -drop, -d / 2, w / 2, h - 0.03, d / 2, 0);
  if (!k.near) { k.face(wood, [[-w / 2, h, -d / 2], [w / 2, h, -d / 2], [w / 2, h, d / 2], [-w / 2, h, d / 2]], { toward: [0, 1, 0] }); return; }
  const n = Math.round(d / 0.15), s = d / n;
  for (let i = 0; i < n; i++) k.box(shade(wood, 0.8 + k.vary() * 0.35), -w / 2, h - 0.035, -d / 2 + i * s, w / 2, h, -d / 2 + (i + 1) * s - 0.01, 0, 'b');
  for (const a of [-1, 1]) k.box(shade(wood, 0.7), -w / 2 - 0.02, -drop, a * d / 2 - 0.02, w / 2 + 0.02, h - 0.035, a * d / 2 + 0.02, 0, 'b');
}
