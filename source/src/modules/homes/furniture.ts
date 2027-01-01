import { rgb, type Kit, type Mat, type UVR, type V } from './kit.ts';
import type { Piece, Stock } from './library.ts';
import type { Item, Plan } from './plan.ts';
import { drawArt, drawClock, drawCork, drawLabel, drawRug, drawScreen, type Atlas } from './textures.ts';

export interface Light { p: V; c: V; power: number; range: number }
export interface Anchor { kind: 'tv' | 'fan' | 'fridge' | 'speaker' | 'steam' | 'seat'; p: V; yaw: number; w: number; h: number; item: Item }
export interface Scene { k: Kit; plan: Plan; atlas: Atlas; lights: Light[]; anchors: Anchor[]; map: UVR; yaw: number; lib?: Stock }

const BOOKS = ['#8c2f39', '#2f5d62', '#d9a441', '#34495e', '#e8e0cc', '#5b7f3a', '#6d4c7d', '#c0622f', '#1f2a44'];
const WHITE = '#f1efe9', BLACK = '#1c1d20', STEEL = '#b4b8bc';

export function furnish(s: Scene, it: Item) {
  const { k, plan, atlas, lib } = s, P = plan.pal, v = it.v ?? 0, R = k.rng;
  let { w, d, h } = it, fz = -d / 2;
  const bz = d / 2, hi = k.detail >= 1;
  const model = (o?: Parameters<Stock['fit']>[3]) => {
    const m = lib?.fit(it.kind, w, d, o);
    if (m) { w = m.w; d = m.d; h = m.top; fz = bz - d; }
    return m;
  };
  const prop = (kind: string, x: number, y: number, z: number, yaw = 0, sc?: number | V) => !!lib?.prop(kind, x, y, z, yaw, sc);
  const C = (c: string, m = 1) => rgb(c, m);
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const box = (m: Mat, c: string, x: number, y: number, z: number, bw: number, bh: number, bd: number) => k.box(m, C(c), x, y, z, bw, bh, bd);
  const rb = (m: Mat, c: string, x: number, y: number, z: number, bw: number, bh: number, bd: number, r = 0.03, b = 0) => k.rbox(m, C(c), x, y, z, bw, bh, bd, r, b);
  const cyl = (m: Mat, c: string, x: number, y: number, z: number, r: number, ch: number, r2 = r, n = 14) => k.cyl(m, C(c), x, y, z, r, ch, r2, n);
  const rod = (m: Mat, c: string, a: V, b: V, r: number) => k.rod(m, C(c), a, b, r);
  const light = (x: number, y: number, z: number, power = 1, range = 4, c = P.lamp) => s.lights.push({ p: k.at(x, y, z), c: C(c), power, range });
  const anchor = (kind: Anchor['kind'], x: number, y: number, z: number, aw = w, ah = h) => s.anchors.push({ kind, p: k.at(x, y, z), yaw: s.yaw, w: aw, h: ah, item: it });
  const legs = (m: Mat, c: string, lw: number, ld: number, lh: number, t = 0.04) => { for (const i of [-1, 1]) for (const j of [-1, 1]) box(m, c, i * (lw / 2 - t), 0, j * (ld / 2 - t), t, lh, t); };
  const art = (n: number, aw: number, ah: number) => atlas.add(`art${n}`, Math.round(256 * Math.min(1.6, aw / ah)), 256, (g, W, H) => drawArt(g, W, H, n, P, R));
  const screen = () => atlas.add('screen', 256, 160, (g, W, H) => drawScreen(g, W, H, R));
  const wood = P.wood;

  const books = (x0: number, x1: number, y: number, z: number, maxH = 0.26, depth = 0.18) => {
    for (let x = x0; x < x1 - 0.05;) {
      const t = 0.025 + R() * 0.035, bh = maxH * (0.7 + R() * 0.3);
      if (R() < 0.08) { x += 0.08; continue; }
      k.box('matte', C(pick(BOOKS), 0.8 + R() * 0.3), x + t / 2, y, z + (R() - 0.5) * 0.02, t, bh, depth);
      x += t + 0.002;
    }
  };
  const stack = (x: number, y: number, z: number, n = 3) => { for (let i = 0; i < n; i++) { k.push(x, y + i * 0.035, z, (R() - 0.5) * 0.5); box('matte', pick(BOOKS), 0, 0, 0, 0.24, 0.033, 0.17); box('matte', '#eee8d8', 0, 0.004, -0.002, 0.242, 0.025, 0.16); k.pop(); } };
  const mug = (x: number, y: number, z: number, c = pick(BOOKS)) => { cyl('gloss', c, x, y, z, 0.04, 0.1); cyl('matte', '#3a2416', x, y + 0.1, z, 0.034, 0.002); box('gloss', c, x + 0.05, y + 0.025, z, 0.025, 0.05, 0.012); };
  const bottle = (x: number, y: number, z: number, c = '#6fa8c9') => k.lathe('gloss', C(c), x, y, z, [[0, 0], [0.035, 0], [0.035, 0.16], [0.015, 0.2], [0.015, 0.23], [0, 0.23]], 10);
  const can = (x: number, y: number, z: number) => cyl('metal', pick(['#c0392b', '#2e86c1', '#27ae60', '#222']), x, y, z, 0.033, 0.12);
  const smallPlant = (x: number, y: number, z: number, sc = 1) => {
    cyl('gloss', '#c46a45', x, y, z, 0.05 * sc, 0.1 * sc, 0.07 * sc);
    for (let i = 0; i < 7; i++) { const a = i * 0.9; k.push(x, y + 0.1 * sc, z, a, 0.5 + R() * 0.4); k.ball('matte', C('#4f8a3c', 0.8 + R() * 0.4), 0, 0.07 * sc, 0, 0.025 * sc, 0.08 * sc, 0.01 * sc, 6); k.pop(); }
  };
  const tableLamp = (x: number, y: number, z: number) => {
    if (prop('table_lamp', x, y, z)) return light(x, y + 0.4, z - 0.1, 0.7, 3.2);
    k.lathe('gloss', C(P.fabric2), x, y, z, [[0, 0], [0.06, 0], [0.09, 0.08], [0.07, 0.16], [0.02, 0.22], [0.015, 0.3]], 14);
    k.lathe('glow', C(P.lamp, 1.3), x, y + 0.26, z, [[0.16, 0], [0.11, 0.2]], 18, true);
    light(x, y + 0.4, z - 0.1, 0.7, 3.2);
  };
  const deskLamp = (x: number, y: number, z: number) => {
    if (prop('desk_lamp', x, y, z, -0.6)) return light(x, y + 0.3, z - 0.15, 0.55, 2.4);
    cyl('metal', P.metal, x, y, z, 0.07, 0.02);
    rod('metal', P.metal, [x, y, z], [x, y + 0.3, z + 0.06], 0.01); rod('metal', P.metal, [x, y + 0.3, z + 0.06], [x, y + 0.4, z - 0.1], 0.01);
    k.lathe('metal', C(P.metal), x, y + 0.33, z - 0.12, [[0.08, 0], [0.03, 0.09], [0, 0.1]], 12);
    cyl('glow', '#fff0d0', x, y + 0.325, z - 0.12, 0.07, 0.005);
    light(x, y + 0.3, z - 0.15, 0.55, 2.4);
  };
  const laptop = (x: number, y: number, z: number) => {
    if (prop('laptop', x, y, z, 0.1)) return;
    box('metal', '#9aa0a6', x, y, z, 0.34, 0.015, 0.23); box('matte', '#222', x, y + 0.015, z + 0.02, 0.28, 0.002, 0.11);
    k.push(x, y + 0.015, z + 0.115, 0, 0.25); box('metal', '#9aa0a6', 0, 0, 0, 0.34, 0.22, 0.01); k.decal(screen(), 0, 0.012, -0.007, 0.31, 0.195, [1, 1, 1], 'screen'); k.pop();
  };
  const monitor = (x: number, y: number, z: number, mw = 0.6) => {
    box('matte', BLACK, x, y, z, 0.2, 0.012, 0.16); box('matte', BLACK, x, y, z + 0.03, 0.04, 0.15, 0.03);
    box('matte', BLACK, x, y + 0.12, z, mw, mw * 0.58, 0.03); k.decal(screen(), x, y + 0.135, z - 0.017, mw - 0.03, mw * 0.58 - 0.03, [1, 1, 1], 'screen');
    box('matte', '#2a2a2e', x, y, z - 0.25, 0.42, 0.02, 0.14); rb('matte', '#2a2a2e', x + 0.3, y, z - 0.25, 0.06, 0.03, 0.1, 0.015);
  };
  const drawers = (x: number, y: number, dw: number, dh: number, n: number, c: string, z = fz) => {
    for (let i = 0; i < n; i++) {
      const yy = y + (i * dh) / n;
      rb('wood', c, x, yy + 0.008, z - 0.008, dw - 0.03, dh / n - 0.016, 0.02, 0.006);
      box('metal', P.metal, x, yy + dh / n / 2, z - 0.028, Math.min(0.16, dw * 0.3), 0.015, 0.02);
    }
  };
  const duvet = (cx: number, top: number, z0: number, z1: number, bw: number, c1: string, c2: string, drop = 0.22) => {
    const ph = R() * 6, n = hi ? 22 : 10;
    const A = C(c1), B = C(c2), Wt = C(WHITE), mixc = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    const ss = (e: number, x: number) => Math.min(1, Math.max(0, (x - e) * n + 0.5));
    const col = (_u: number, t: number) => mixc(mixc(B, A, ss(0.36, t)), Wt, ss(0.86, t));
    k.sheet('fabric', col, n, n, (u, t) => {
      const e = (u - 0.5) * (bw + drop * 2), over = Math.max(0, Math.abs(e) - bw / 2);
      const zz = z0 - drop + t * (z1 - z0 + drop), overZ = Math.max(0, z0 + 0.03 - zz);
      const x = cx + Math.sign(e) * (Math.abs(e) - over * 0.85), z = zz + overZ * 0.85;
      const wr = (Math.sin(u * 17 + ph) * Math.sin(t * 11 + ph * 2) + Math.sin(u * 7 + t * 9 + ph)) * 0.012;
      return [x, top + 0.03 + wr - Math.max(over, overZ), z];
    }, true);
  };
  const pillow = (x: number, y: number, z: number, c: string, pw = 0.6) => { k.push(x, y, z, (R() - 0.5) * 0.15, -0.25); rb('fabric', c, 0, 0, 0, pw, 0.13, 0.4, 0.06, 0.04); k.pop(); };

  if (lib && (it.kind === 'sofa' || it.kind === 'sectional' || it.kind === 'armchair' || it.kind === 'beanbag')) {
    const m = lib.fit(it.kind, w, d, { w: plan.style === 'healey' && it.kind === 'sofa' ? 1.9 : w });
    if (m) { anchor('seat', (m.seat?.[0] ?? 0) * m.sx, 0, m.z + (m.seat?.[2] ?? -0.05) * m.sz + 0.05); return; }
  }
  switch (it.kind) {
    case 'prop': if (it.y) lib?.hang(it.model ?? '', 0, 0, bz); else prop(it.model ?? '', 0, 0, 0); break;
    case 'bed': {
      if (model({ w: v === 1 ? 1.7 : 1.5 })) break;
      const fr = v ? P.fabric : wood;
      legs('wood', wood, w, d, 0.12, 0.06);
      rb(v ? 'fabric' : 'wood', fr, 0, 0.12, 0, w, 0.22, d, 0.02);
      rb(v ? 'fabric' : 'wood', fr, 0, 0.12, bz - 0.04, w + 0.06, 1.05, 0.08, 0.03);
      if (v) for (let i = 0; i < 5; i++) rb('fabric', fr, -w / 2 + (i + 0.5) * (w / 5), 0.5, bz - 0.09, w / 5 - 0.01, 0.62, 0.05, 0.025);
      rb('fabric', WHITE, 0, 0.34, -0.02, w - 0.06, h - 0.34, d - 0.12, 0.06);
      duvet(0, h, fz + 0.04, bz - 0.65, w - 0.04, P.bedding, P.bedding2);
      pillow(-w / 4 + 0.02, h, bz - 0.35, WHITE); pillow(w / 4 - 0.02, h, bz - 0.35, WHITE); pillow(0, h + 0.06, bz - 0.55, P.fabric2, 0.4);
      break;
    }
    case 'twin': {
      k.push(0, 0, 0, v ? -Math.PI / 2 : Math.PI / 2);
      const bw = d, bl = w;
      const bed = h > 0.8 && lib?.fit('twin', bw, bl, { center: true });
      if (bed) {
        k.pop();
        prop('dorm_dresser', -0.45, 0, fz + 0.36); prop('dorm_pedestal', 0.3, 0, fz + 0.36); prop('backpack', 0.78, 0, fz + 0.35, Math.PI / 2);
        lib!.hang('dorm_bed_shelf', 0.1, h - 0.2, fz + 0.03);
        break;
      }
      for (const i of [-1, 1]) for (const j of [-1, 1]) box('gloss', BLACK, i * (bw / 2 - 0.03), 0, j * (bl / 2 - 0.03), 0.05, h + 0.25, 0.05);
      for (const j of [-1, 1]) rb('wood', wood, 0, h - 0.1, j * (bl / 2 - 0.03), bw - 0.08, 0.28, 0.03, 0.012);
      box('wood', wood, 0, h - 0.3, 0, bw, 0.1, bl);
      rb('fabric', WHITE, 0, h - 0.2, 0, bw - 0.06, 0.2, bl - 0.08, 0.05);
      duvet(0, h, -bl / 2 + 0.06, bl / 2 - 0.55, bw - 0.04, v ? '#6b8f71' : P.bedding, v ? '#e8e2d0' : P.bedding2, 0.18);
      pillow(0, h, bl / 2 - 0.3, WHITE);
      if (h > 0.8) {
        box('wood', wood, 0, 0.02, 0.4, bw - 0.3, 0.55, 0.8);
        for (let i = 0; i < 3; i++) { k.push(v ? bw / 2 - 0.15 : -bw / 2 + 0.15, 0, 0.4, v ? -Math.PI / 2 : Math.PI / 2); drawers(0, 0.03 + i * 0.18, 0.78, 0.18, 1, P.wood2, 0); k.pop(); }
        box('wood', wood, 0, 0.02, -0.55, bw - 0.3, 0.6, 0.42);
        rb('gloss', '#8fa3b0', 0, 0, -0.15, 0.5, 0.3, 0.3, 0.03);
      }
      k.pop();
      break;
    }
    case 'nightstand':
      if (!model()) {
        legs('wood', wood, w, d, 0.12); box('wood', wood, 0, 0.12, 0, w, h - 0.12, d); drawers(0, 0.14, w, h - 0.16, 2, P.wood2);
      }
      if (v === 1) { stack(-0.05, h, 0, 3); box('matte', BLACK, 0.1, h, -0.12, 0.14, 0.07, 0.06); box('glow', '#ff5a3a', 0.1, h + 0.025, -0.152, 0.08, 0.025, 0.004); }
      else { tableLamp(0, h, 0.03); box('gloss', BLACK, 0.12, h, -0.13, 0.07, 0.01, 0.14); }
      break;
    case 'desk': {
      if (!model()) {
        box('wood', v === 3 ? P.wood2 : wood, 0, h - 0.035, 0, w, 0.035, d);
        if (v === 3) { for (const i of [-1, 1]) { box('metal', P.metal, i * (w / 2 - 0.05), 0, 0, 0.04, h - 0.035, 0.06); box('metal', P.metal, i * (w / 2 - 0.05), 0, 0, 0.05, 0.03, d - 0.1); } }
        else { legs('wood', wood, w, d, h - 0.035); box('wood', wood, w / 2 - 0.22, 0.1, 0, 0.4, h - 0.14, d - 0.04); drawers(w / 2 - 0.22, 0.1, 0.4, h - 0.14, 3, P.wood2, fz + 0.02); }
      }
      if ((v === 3 || v === 0) && !(v === 0 && lib?.get('laptop'))) monitor(-0.05, h, 0.15, v === 3 ? 0.75 : 0.55); else laptop(-0.1, h, 0);
      if (v === 3) { box('matte', BLACK, 0, h, -0.12, 0.8, 0.004, 0.32); box('glow', '#8a5cff', -w / 2 + 0.1, h, 0.1, 0.01, 0.3, 0.01); }
      deskLamp(-w / 2 + 0.12, h, 0.18);
      mug(w / 2 - 0.15, h, -0.12);
      k.push(w / 2 - 0.3, h, -0.05, 0.3); box('matte', '#f4f1e6', 0, 0, 0, 0.2, 0.015, 0.27); box('matte', '#234', 0.03, 0.015, 0, 0.01, 0.01, 0.14); k.pop();
      stack(w / 2 - 0.18, h, 0.18, 2 + (v % 3));
      if (v === 2) { can(0.2, h, 0.1); can(0.27, h, 0.18); }
      if (v === 4) { rb('fabric', '#30343a', -0.42, h, -0.15, 0.22, 0.1, 0.09, 0.04); box('glow', '#4fc3f7', -0.42, h + 0.1, -0.15, 0.12, 0.004, 0.015); anchor('speaker', -0.42, h + 0.1, -0.15); }
      break;
    }
    case 'chair': {
      if (model()) break;
      const c = v ? '#2b2d33' : P.fabric2;
      for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; rod('metal', BLACK, [0, 0.08, 0], [Math.cos(a) * 0.28, 0.05, Math.sin(a) * 0.28], 0.018); k.ball('matte', C(BLACK), Math.cos(a) * 0.28, 0.03, Math.sin(a) * 0.28, 0.03, 0.03, 0.03, 6); }
      cyl('metal', BLACK, 0, 0.08, 0, 0.025, 0.36);
      rb('fabric', c, 0, 0.43, 0, 0.48, 0.08, 0.46, 0.035);
      k.push(0, 0.5, 0.22, 0, 0.12); rb('fabric', c, 0, 0.05, 0, 0.44, h - 0.5, 0.06, 0.03); if (v) rb('fabric', P.fabric2, 0, 0.15, -0.035, 0.3, 0.3, 0.02, 0.01); k.pop();
      for (const i of [-1, 1]) { box('matte', BLACK, i * 0.25, 0.46, 0.05, 0.03, 0.18, 0.04); box('matte', BLACK, i * 0.25, 0.64, 0, 0.05, 0.03, 0.26); }
      if (it.face === 'w' && hi) { k.push(0, 0.5, 0.22, 0, 0.12); rb('fabric', '#7a7f87', 0, h - 0.72, 0.005, 0.47, 0.3, 0.1, 0.045, 0.015); k.pop(); }
      break;
    }
    case 'dchair':
      if (model()) break;
      legs('wood', wood, 0.42, 0.42, 0.45, 0.035); rb('wood', wood, 0, 0.44, 0, 0.44, 0.04, 0.44, 0.01);
      for (const i of [-1, 1]) box('wood', wood, i * 0.19, 0.45, 0.19, 0.035, 0.45, 0.035);
      box('wood', wood, 0, 0.72, 0.19, 0.42, 0.16, 0.025);
      break;
    case 'stool':
      if (model()) break;
      for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; rod('metal', P.metal, [Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2], [Math.cos(a) * 0.12, h, Math.sin(a) * 0.12], 0.012); }
      cyl('metal', P.metal, 0, 0.25, 0, 0.17, 0.01); cyl('wood', P.wood2, 0, h - 0.03, 0, 0.18, 0.04, 0.18, 18);
      break;
    case 'wardrobe': {
      if (model()) break;
      const c = v === 2 ? '#e9e7e2' : wood, m: Mat = v === 2 ? 'matte' : 'wood';
      box(m, c, 0, 0, 0, w, h, d); box(m, c, 0, h, -0.01, w + 0.04, 0.04, d + 0.02);
      const half = w / 2;
      rb(m, c, half / 2, 0.08, fz - 0.01, half - 0.02, h - 0.14, 0.025, 0.008);
      box('metal', P.metal, 0.06, 1.0, fz - 0.035, 0.02, 0.18, 0.025);
      if (it.act) {
        box('matte', '#2a2420', -half / 2, 0.08, fz - 0.002, half - 0.06, h - 0.14, 0.006);
        for (let i = 0; i < 6; i++) rb('fabric', pick(BOOKS), -w / 2 + 0.1 + (i * (half - 0.18)) / 5, 0.95 + R() * 0.2, fz - 0.02, 0.06, 0.6, 0.05, 0.02);
        k.push(-w / 2, 0, fz, 0.6); rb(m, c, half / 2, 0.08, 0, half - 0.02, h - 0.14, 0.025, 0.008); k.pop();
      } else { rb(m, c, -half / 2, 0.08, fz - 0.01, half - 0.02, h - 0.14, 0.025, 0.008); box('metal', P.metal, -0.06, 1.0, fz - 0.035, 0.02, 0.18, 0.025); }
      if (v === 1) box('matte', '#2a2420', 0, 1.85, fz - 0.05, w - 0.04, 0.015, 0.01);
      break;
    }
    case 'dresser': {
      if (!model()) {
        const c = v === 2 ? P.wood2 : wood;
        box('wood', c, 0, 0.06, 0, w, h - 0.06, d); legs('wood', c, w, d, 0.06); drawers(0, 0.07, w, h - 0.08, 4, c);
      }
      if (it.act === 'music') {
        rb('fabric', '#30343a', -0.15, h, 0, 0.32, 0.16, 0.14, 0.06); box('glow', '#4fc3f7', -0.15, h + 0.16, 0, 0.2, 0.005, 0.02);
        anchor('speaker', -0.15, h + 0.1, 0); box('matte', '#e8e8e8', 0.2, h, 0, 0.3, 0.04, 0.3); box('matte', '#c0392b', 0.2, h + 0.04, 0, 0.25, 0.2, 0.08);
        k.decal(atlas.add('cereal', 128, 128, (g, W, H) => drawLabel(g, W, H, 'OATS', '#d35400', '#fff')), 0.2, h + 0.06, -0.042, 0.22, 0.16);
      } else { smallPlant(-w / 2 + 0.15, h, 0, 1.3); k.push(w / 2 - 0.2, h, 0.05, -0.3); box('wood', P.wood2, 0, 0, 0, 0.18, 0.23, 0.02); k.decal(art(5, 1, 1), 0, 0.02, -0.012, 0.14, 0.19); k.pop(); bottle(0.05, h, 0.05, '#c9a0dc'); }
      break;
    }
    case 'sofa': case 'sectional': case 'armchair': {
      const c = it.kind === 'armchair' ? P.accent : P.fabric, arm = 0.16, n = it.kind === 'armchair' ? 1 : it.kind === 'sectional' ? 3 : 2, cw = (w - arm * 2) / n;
      legs('wood', '#3a2a20', w - 0.05, d - 0.05, 0.1, 0.05);
      rb('fabric', c, 0, 0.1, 0, w, 0.22, d, 0.04);
      for (const i of [-1, 1]) rb('fabric', c, i * (w / 2 - arm / 2), 0.1, 0, arm, 0.52, d, 0.06);
      rb('fabric', c, 0, 0.3, bz - 0.1, w - 0.02, h - 0.3, 0.2, 0.06);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + arm + cw * (i + 0.5);
        rb('fabric', c, x, 0.31, -0.08, cw - 0.01, 0.15, d - 0.2, 0.06, 0.02);
        k.push(x, 0.44, bz - 0.27, 0, 0.18); rb('fabric', c, 0, 0, 0, cw - 0.02, h - 0.42, 0.17, 0.07, 0.03); k.pop();
      }
      if (n > 1) {
        for (const i of [-1, 1]) { k.push(i * (w / 2 - 0.42), 0.45, 0.02, i * 0.4, 0.3); rb('fabric', i > 0 ? P.fabric2 : P.bedding2, 0, 0, 0, 0.42, 0.4, 0.12, 0.06, 0.05); k.pop(); }
        rb('fabric', P.curtain, w * 0.18, 0.46, -0.12, 0.55, 0.04, 0.6, 0.02, 0.02); rb('fabric', P.curtain, w * 0.18, 0.18, fz - 0.01, 0.55, 0.32, 0.04, 0.02);
      }
      anchor('seat', 0, 0, -0.05);
      break;
    }
    case 'coffee':
      const table = lib?.fit('coffee', w, Math.min(d, w * 0.6), { center: true });
      if (table) h = table.top;
      else if (v) { cyl('wood', P.wood2, 0, h - 0.04, 0, 0.45, 0.04, 0.45, 28); for (let i = 0; i < 3; i++) rod('metal', P.metal, [Math.cos(i * 2.1) * 0.3, 0, Math.sin(i * 2.1) * 0.3], [Math.cos(i * 2.1) * 0.25, h - 0.04, Math.sin(i * 2.1) * 0.25], 0.015); }
      else { rb('wood', wood, 0, h - 0.05, 0, w, 0.05, d, 0.01); legs('wood', wood, w, d, h - 0.05); box('wood', wood, 0, 0.12, 0, w - 0.1, 0.025, d - 0.1); stack(0.2, 0.145, 0, 2); }
      if (!(plan.style === 'healey' && prop('pizza_box', -0.2, h, 0, 0.2, 0.9))) {
        k.push(-0.15, h, 0.02, 0.2); box('matte', '#c9a27a', 0, 0, 0, 0.38, 0.045, 0.38);
        k.flat(atlas.add('pizza', 128, 128, (g, W, H) => drawLabel(g, W, H, 'PIZZA', '#c9a27a', '#a8322a')), 0, 0.047, 0, 0.3, 0.3, [1, 1, 1], 'decal', 0); k.pop();
      }
      can(0.2, h, 0.1); can(0.28, h, -0.05); box('matte', BLACK, 0.15, h, -0.15, 0.05, 0.02, 0.17);
      break;
    case 'tvstand': case 'tvwall': {
      if (lib?.get('tv')?.screen && model()) {
        const tv = lib.get('tv')!, sc = tv.screen!, k2 = Math.min(1, (w - 0.1) / tv.w), z = bz - d / 2 + 0.06;
        lib.put(tv, 0, h, z, { s: k2, skip: (m) => /screen/.test(m.name) });
        if (it.kind === 'tvwall') prop('game_console', w / 2 + 0.2, 0, bz - 0.18, 0.3);
        anchor('tv', ((sc.min.x + sc.max.x) / 2) * k2, h + ((sc.min.y + sc.max.y) / 2) * k2, z + sc.min.z * k2 - 0.004, (sc.max.x - sc.min.x) * k2, (sc.max.y - sc.min.y) * k2);
        break;
      }
      const c = v || it.kind === 'tvwall' ? P.wood2 : wood;
      if (it.kind === 'tvwall') { box('wood', c, 0, 0.2, 0, w, h - 0.2, d); for (let i = 0; i < 4; i++) box('wood', c, -w / 2 + (i + 0.5) * (w / 4), 0.21, fz - 0.008, w / 4 - 0.015, h - 0.22, 0.016); }
      else { legs('wood', c, w, d, 0.15); box('wood', c, 0, 0.15, 0, w, h - 0.15, d); drawers(-w / 4, 0.16, w / 2, h - 0.17, 1, P.wood2); drawers(w / 4, 0.16, w / 2, h - 0.17, 1, P.wood2); }
      const tw = it.kind === 'tvwall' ? 1.45 : 1.2, th = tw * 0.5625, ty = it.kind === 'tvwall' ? 0.95 : h + 0.1, tz = it.kind === 'tvwall' ? bz - 0.05 : 0.05;
      if (it.kind === 'tvstand') { box('matte', BLACK, 0, h, tz, 0.4, 0.015, 0.2); box('matte', BLACK, 0, h, tz + 0.02, 0.06, 0.12, 0.03); }
      box('gloss', '#111214', 0, ty, tz, tw + 0.03, th + 0.03, 0.04);
      anchor('tv', 0, ty + 0.015 + th / 2, tz - 0.023, tw, th);
      box('matte', '#eee', -w / 2 + 0.25, h, -0.05, 0.3, 0.06, 0.25); box('glow', '#6cf', -w / 2 + 0.25, h + 0.03, -0.177, 0.1, 0.008, 0.004);
      smallPlant(w / 2 - 0.15, h, 0, 1.2);
      if (it.kind === 'tvwall') box('fabric', '#222', 0, h, 0, 0.9, 0.07, 0.1);
      break;
    }
    case 'records':
      box('wood', wood, 0, 0.1, 0, w, h - 0.1, d); legs('wood', wood, w, d, 0.1);
      box('matte', '#1e1712', 0, 0.15, fz - 0.002, w - 0.08, h - 0.2, 0.005);
      for (let i = 0; i < 24; i++) box('matte', pick(BOOKS), -w / 2 + 0.07 + i * 0.032, 0.16, fz - 0.01, 0.022, 0.31, 0.02);
      box('wood', P.wood2, 0, h, 0, 0.45, 0.08, 0.35); cyl('gloss', '#111', -0.04, h + 0.08, 0, 0.15, 0.01, 0.15, 24); cyl('matte', '#d35400', -0.04, h + 0.09, 0, 0.05, 0.003);
      rod('metal', STEEL, [0.17, h + 0.11, 0.12], [0.08, h + 0.11, -0.05], 0.006);
      anchor('speaker', 0, h + 0.1, 0);
      for (let i = 0; i < 2; i++) { box('wood', wood, -0.25 + i * 0.5, 1.25 + i * 0.1, bz - 0.02, 0.34, 0.34, 0.02); k.decal(art(i + 2, 1, 1), -0.25 + i * 0.5, 1.26 + i * 0.1, bz - 0.032, 0.32, 0.32); }
      break;
    case 'speaker':
      box('wood', wood, 0, 0, 0, w, h, d); drawers(0, 0.05, w, h - 0.1, 2, P.wood2);
      cyl('fabric', '#2c2f33', 0, h, 0, 0.1, 0.3, 0.1, 18); cyl('glow', '#3fd0c9', 0, h + 0.3, 0, 0.1, 0.01, 0.1, 18);
      anchor('speaker', 0, h + 0.2, 0);
      k.decal(art(plan.style === 'john' ? 1 : 4, 0.7, 1), 0, 1.3, bz + 0.01, 0.6, 0.85);
      break;
    case 'bookshelf': {
      if (model()) { if (h < 1.2) { if (v === 1) prop('game_console', 0, h, bz - d / 2); else mug(0.15, h, bz - d / 2); } break; }
      const n = Math.max(2, Math.round(h / 0.38));
      box('wood', wood, 0, 0, bz - 0.01, w, h, 0.02);
      for (const i of [-1, 1]) box('wood', wood, i * (w / 2 - 0.015), 0, 0, 0.03, h, d);
      for (let i = 0; i <= n; i++) {
        const y = i === n ? h - 0.03 : 0.05 + (i * (h - 0.08)) / n;
        box('wood', wood, 0, y, 0, w, 0.03, d);
        if (i < n) { if (i % 2) { books(-w / 2 + 0.04, 0.1, y + 0.03, 0); smallPlant(0.3, y + 0.03, 0, 1.1); } else { stack(-0.28, y + 0.03, 0, 4); books(-0.1, w / 2 - 0.04, y + 0.03, 0); } }
      }
      break;
    }
    case 'floorlamp':
      if (prop('floorlamp', 0, 0, 0)) { light(0, 1.4, -0.1, 0.9, 4); break; }
      cyl('metal', P.metal, 0, 0, 0, 0.15, 0.03); cyl('metal', P.metal, 0, 0, 0, 0.012, h - 0.2);
      if (v) k.ball('glow', C(P.lamp, 1.4), 0, h - 0.15, 0, 0.16, 0.16, 0.16, 16); else k.lathe('glow', C(P.lamp, 1.3), 0, h - 0.3, 0, [[0.22, 0], [0.16, 0.3]], 20, true);
      light(0, h - 0.2, -0.1, 0.9, 4);
      break;
    case 'pendant':
      cyl('matte', BLACK, 0, 0.2, 0, 0.006, plan.h - (it.y ?? 0) - 0.2);
      k.lathe('metal', C(P.metal), 0, 0, 0, [[w / 2, 0], [w * 0.4, 0.1], [0.04, 0.22], [0, 0.23]], 18);
      cyl('glow', '#fff0d0', 0, -0.005, 0, w / 2 - 0.01, 0.005, w / 2 - 0.01, 18);
      light(0, -0.15, 0, 0.6, 3);
      break;
    case 'ceilingfan':
      cyl('metal', P.metal, 0, 0.15, 0, 0.015, plan.h - (it.y ?? 0) - 0.15); cyl('metal', P.metal, 0, 0.05, 0, 0.1, 0.1);
      k.ball('glow', C(P.lamp, 1.3), 0, 0.03, 0, 0.1, 0.07, 0.1, 12);
      anchor('fan', 0, 0.1, 0);
      break;
    case 'plant': {
      if (model()) break;
      cyl('gloss', v ? '#e8e4dc' : '#b5653f', 0, 0, 0, 0.15, 0.35, 0.2, 18); cyl('matte', '#3b2a1e', 0, 0.35, 0, 0.18, 0.005);
      const n = hi ? 16 : 9;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, t = 0.5 + (i / n) * (h - 0.6), len = 0.25 + R() * 0.2;
        const tip: V = [Math.cos(a) * len * 0.6, t, Math.sin(a) * len * 0.6];
        rod('matte', '#4a6b2f', [0, 0.35, 0], tip, 0.008);
        k.push(tip[0], tip[1], tip[2], -a + Math.PI / 2, 0.9 + R() * 0.5);
        k.ball('matte', C(v ? '#2f6b3a' : '#4c7f34', 0.75 + R() * 0.5), 0, 0.12, 0, 0.08, 0.15, 0.012, 8); k.pop();
      }
      break;
    }
    case 'radiator':
      for (let i = 0; i < 14; i++) rb('gloss', '#d8d4c8', -w / 2 + 0.04 + (i * (w - 0.08)) / 13, 0.08, 0, 0.05, h - 0.08, d, 0.02);
      box('gloss', '#d8d4c8', 0, 0.12, 0, w, 0.05, 0.08);
      break;
    case 'hvac':
      box('gloss', '#cfc8b8', 0, 0.05, 0, w, h - 0.05, d);
      for (let i = 0; i < 8; i++) box('matte', '#555', 0, h, -0.1 + i * 0.025, w - 0.2, 0.004, 0.012);
      rb('gloss', '#dcd8cc', 0.25, 0.86, bz - 0.02, 0.6, 0.38, 0.3, 0.015); for (let i = 0; i < 5; i++) box('matte', '#77736a', 0.2, 0.93 + i * 0.05, bz - 0.172, 0.4, 0.015, 0.005);
      break;
    case 'fridge': case 'microfridge': {
      if (model()) {
        if (it.kind === 'microfridge' && h < 1) prop('microwave', 0, h, bz - d / 2, 0, 0.9);
        else if (it.kind === 'microfridge') for (let i = 0; i < 2; i++) cyl('matte', i ? '#f2f2f2' : '#d63a2f', -0.1 + i * 0.13, h, bz - d / 2, 0.04, 0.11, 0.05);
        break;
      }
      const mini = it.kind === 'microfridge', c = mini ? '#26282b' : v ? STEEL : '#ecebe6', m: Mat = v ? 'metal' : 'gloss', fh = mini ? 0.9 : h;
      rb(m, c, 0, 0, 0.03, w, fh, d - 0.06, 0.02);
      anchor('fridge', 0, 0, fz + 0.06, w, fh);
      if (mini) {
        rb('gloss', '#2a2c30', 0, fh + 0.02, 0, w, 0.32, d - 0.15, 0.015); box('gloss', '#0c0c0e', -0.06, fh + 0.06, fz + 0.072, 0.38, 0.24, 0.01);
        box('glow', '#5f5', 0.22, fh + 0.24, fz + 0.072, 0.08, 0.03, 0.01);
        for (let i = 0; i < 3; i++) cyl('matte', i % 2 ? '#f2f2f2' : '#d63a2f', -0.15 + i * 0.13, fh + 0.34, 0, 0.04, 0.11, 0.05);
      } else if (!v) for (let i = 0; i < 4; i++) box('matte', pick(['#ffe680', '#ffb3c7', '#a8e0ff', '#fff']), -0.2 + R() * 0.4, 1.0 + R() * 0.5, fz - 0.004, 0.1, 0.12, 0.004);
      if (!mini) box('matte', '#d9a441', 0.1, h, 0.05, 0.2, 0.3, 0.08);
      break;
    }
    case 'kitchen': {
      const mods = ['sink_kitchen', 'cabinet_base', 'stove'].flatMap((n) => lib?.get(n) ?? []);
      if (lib && mods.length === 3) {
        const extra = lib.get('dishwasher'), total = (l: Piece[]) => l.reduce((a, m) => a + m.w, 0), base = mods[1];
        if (extra && total(mods) + extra.w <= w * 1.15) mods.splice(1, 0, extra);
        while (total(mods) < w * 0.8) mods.unshift(base);
        const sx = w / total(mods), up = lib.get('cabinet_wall'), uy = 1.45;
        let x0 = -w / 2, n = 0;
        for (const m of mods) {
          const mw = m.w * sx, x = x0 + mw / 2, z = bz - 0.01 - m.d / 2;
          x0 += mw;
          lib.put(m, x, 0, z, { s: [sx, 1, 1] });
          if (up) lib.put(up, x, uy, bz - 0.01, { s: [mw / up.w, 1, 1] });
          else box('matte', P.cabinet, x, uy, bz - 0.17, mw - 0.01, 0.76, 0.34);
          if (m.name === 'stove') anchor('steam', x, m.top + 0.15, z);
          if (m.name === 'cabinet_base') {
            if (n++ === 0 && prop('coffee_maker', x - mw * 0.22, m.top, z + 0.1)) prop('toaster', x + mw * 0.2, m.top, z + 0.08);
            else mug(x, m.top, z);
          }
        }
        box('glow', '#ffe8c0', 0, uy - 0.005, bz - 0.25, w - 0.1, 0.005, 0.03);
        light(0, 1.4, -0.2, 0.5, 2.5);
        break;
      }
      const n = Math.max(2, Math.round(w / 0.6)), cw = w / n, stove = n - 1 - (n > 3 ? 1 : 0), sink = n > 3 ? 1 : 0;
      box('matte', '#222', 0, 0, 0.04, w, 0.1, d - 0.08); box('matte', P.cabinet, 0, 0.1, 0.01, w, h - 0.14, d - 0.02);
      box(v ? 'gloss' : 'wood', P.counter, 0, h - 0.04, 0, w + 0.02, 0.04, d + 0.02);
      box('gloss', v ? '#cfd6d8' : '#e9e1cf', 0, h, bz - 0.005, w, 0.55, 0.01);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + cw * (i + 0.5);
        if (i === stove) {
          box(v ? 'metal' : 'gloss', v ? STEEL : '#f2f2f0', x, 0.1, fz - 0.005, cw - 0.01, h - 0.14, 0.03);
          box('gloss', '#151515', x, 0.3, fz - 0.022, cw - 0.2, 0.3, 0.01); box('metal', STEEL, x, 0.68, fz - 0.05, cw - 0.15, 0.02, 0.03);
          box('gloss', '#151515', x, h, 0, cw - 0.02, 0.01, d - 0.04);
          for (const a of [-1, 1]) for (const b of [-1, 1]) cyl('matte', '#333', x + a * 0.14, h + 0.01, b * 0.13, 0.08, 0.01);
          cyl('metal', '#555a60', x - 0.14, h + 0.02, -0.13, 0.12, 0.12); cyl('matte', '#c0392b', x - 0.14, h + 0.14, -0.13, 0.105, 0.003);
          anchor('steam', x - 0.14, h + 0.2, -0.13);
          box('metal', STEEL, x, 1.5, 0.12, cw, v ? 0.38 : 0.12, 0.42);
          if (v) box('gloss', '#111', x - 0.06, 1.55, -0.092, cw - 0.22, 0.28, 0.01);
          box('matte', P.cabinet, x, v ? 1.88 : 1.62, bz - 0.17, cw - 0.01, v ? 0.37 : 0.63, 0.34);
        } else {
          rb('matte', P.cabinet, x, 0.12, fz, cw - 0.015, h - 0.36, 0.02, 0.005); rb('matte', P.cabinet, x, h - 0.22, fz, cw - 0.015, 0.16, 0.02, 0.005);
          box('metal', P.metal, x, h - 0.15, fz - 0.02, 0.14, 0.015, 0.02); box('metal', P.metal, x + cw / 2 - 0.07, h - 0.42, fz - 0.02, 0.015, 0.12, 0.02);
          box('matte', P.cabinet, x, 1.47, bz - 0.17, cw - 0.01, 0.78, 0.34); box('metal', P.metal, x + cw / 2 - 0.07, 1.52, bz - 0.35, 0.015, 0.12, 0.02);
        }
        if (i === sink) {
          box('metal', '#7d8288', x, h, -0.02, cw - 0.12, 0.004, 0.4);
          rod('metal', STEEL, [x, h, 0.24], [x, h + 0.3, 0.24], 0.014); rod('metal', STEEL, [x, h + 0.3, 0.24], [x, h + 0.27, 0.08], 0.012);
          bottle(x + 0.3, h, 0.22, '#7fc97f');
        } else if (i !== stove) {
          if (i % 2) { rb('gloss', '#222', x, h, 0.12, 0.2, 0.32, 0.22, 0.02); mug(x, h, -0.08); }
          else { box('wood', '#c49a6c', x, h, 0, 0.36, 0.02, 0.25); for (let j = 0; j < 3; j++) k.ball('gloss', C(['#d63a2f', '#f39c12', '#8bc34a'][j]), x - 0.08 + j * 0.08, h + 0.06, (j % 2) * 0.06, 0.04); }
        }
      }
      box('glow', '#ffe8c0', 0, 1.465, bz - 0.25, w - 0.1, 0.005, 0.03);
      light(0, 1.4, -0.2, 0.5, 2.5);
      break;
    }
    case 'island':
      if (model()) { if (!prop('coffee_maker', -w / 2 + 0.3, h, 0)) mug(-w / 2 + 0.3, h, 0); mug(0, h, -0.1); break; }
      box('matte', P.cabinet, 0, 0, -0.1, w - 0.1, h - 0.05, d - 0.25); box('gloss', P.counter, 0, h - 0.05, 0, w, 0.05, d);
      rb('metal', STEEL, -w / 2 + 0.3, h, 0, 0.28, 0.36, 0.3, 0.02); mug(-w / 2 + 0.55, h, 0.1, WHITE); mug(-w / 2 + 0.65, h, -0.05, P.fabric2);
      k.lathe('gloss', C(WHITE), 0.4, h, 0, [[0, 0], [0.08, 0], [0.16, 0.08], [0.15, 0.08], [0, 0.01]], 16);
      for (let j = 0; j < 4; j++) k.ball('gloss', C(j % 2 ? '#f39c12' : '#c0392b'), 0.4 + Math.cos(j * 1.6) * 0.06, h + 0.08, Math.sin(j * 1.6) * 0.06, 0.045);
      break;
    case 'dining':
      if (!model({ center: true })) { rb('wood', P.wood2, 0, h - 0.04, 0, w, 0.04, d, 0.01); legs('wood', wood, w - 0.05, d - 0.05, h - 0.04, 0.05); }
      cyl('gloss', WHITE, -0.3, h, 0, 0.13, 0.015); cyl('gloss', WHITE, 0.2, h, 0.18, 0.13, 0.015); mug(0.4, h, -0.1);
      cyl('gloss', '#5d8aa8', 0, h, -0.1, 0.05, 0.18, 0.04); for (let i = 0; i < 5; i++) { const p: V = [Math.cos(i * 1.3) * 0.07, h + 0.3 + (i % 2) * 0.05, -0.1 + Math.sin(i * 1.3) * 0.07]; rod('matte', '#4a6b2f', [0, h + 0.17, -0.1], p, 0.005); k.ball('matte', C(i % 2 ? '#e8c14a' : '#d9783a'), p[0], p[1], p[2], 0.032, 0.025, 0.032, 8); }
      k.push(-0.35, h, -0.25, 0.4); box('matte', WHITE, 0, 0, 0, 0.22, 0.01, 0.12); k.pop();
      break;
    case 'keyrack': {
      if (v === 1) {
        box('wood', wood, 0, 0, bz - 0.02, w, h, 0.03); k.decal(s.map, 0, 0.03, bz - 0.037, w - 0.06, h - 0.06);
        box('wood', wood, 0, -0.15, 0, w, 0.03, d); for (let i = 0; i < 3; i++) box('metal', '#d4af37', -0.15 + i * 0.15, -0.25, fz + 0.03, 0.02, 0.1, 0.01);
      } else {
        box('wood', wood, 0, h - 0.04, 0, w, 0.04, d); legs('metal', P.metal, w, d, h - 0.04, 0.03);
        cyl('gloss', P.fabric2, -0.2, h, 0, 0.08, 0.04, 0.1); box('metal', '#d4af37', -0.2, h + 0.04, 0, 0.06, 0.01, 0.02);
        box('matte', '#c9a27a', 0.2, h, 0, 0.3, 0.18, 0.22);
        box('wood', wood, 0, 1.25, bz - 0.015, w, 0.7, 0.03); k.decal(s.map, 0, 1.29, bz - 0.032, w - 0.08, 0.62);
        rb('fabric', '#556b2f', 0, 0, 0, 0.5, 0.3, 0.25, 0.08);
      }
      break;
    }
    case 'tub':
      if (model()) break;
      rb('gloss', WHITE, 0, 0, 0, w, h, d, 0.04); box('gloss', '#cfd8dc', 0, h, 0, w - 0.16, 0.003, d - 0.16);
      box('gloss', '#dfe6e6', 0, h, bz - 0.01, w, 1.5, 0.02);
      rod('metal', STEEL, [-w / 2, 2.0, fz + 0.03], [w / 2, 2.0, fz + 0.03], 0.012);
      k.sheet('fabric', C(P.bedding), 24, 4, (u, t) => [-w / 2 + u * 0.6, 0.5 + t * 1.5, fz + 0.03 + Math.sin(u * 30) * 0.03], true);
      rod('metal', STEEL, [w / 2 - 0.02, 1.8, 0], [w / 2 - 0.15, 1.75, 0], 0.02);
      break;
    case 'showerbox':
      if (model()) break;
      box('gloss', WHITE, 0, 0, 0, w, 0.08, d); box('gloss', '#aeb8bd', 0, 0, bz - 0.01, w, h, 0.02);
      box('glass', '#cfe6ee', -w / 4, 0.08, fz, w / 2, h - 0.1, 0.01); for (const i of [-1, 1]) box('glass', '#cfe6ee', i * (w / 2), 0.08, 0, 0.01, h - 0.1, d);
      box('metal', P.metal, 0, h - 0.03, fz, w, 0.03, 0.03); rod('metal', STEEL, [0, 1.9, bz], [0, 1.9, bz - 0.25], 0.012); cyl('metal', STEEL, 0, 1.87, bz - 0.25, 0.1, 0.02);
      break;
    case 'toilet':
      if (model()) break;
      rb('gloss', WHITE, 0, 0.4, bz - 0.1, 0.42, 0.4, 0.18, 0.03); k.push(0, 0, -0.05, 0, 0, 0, [1, 1, 1.3]);
      k.lathe('gloss', C(WHITE), 0, 0, 0, [[0.11, 0], [0.12, 0.2], [0.19, 0.38], [0.19, 0.42], [0, 0.43]], 18); k.pop();
      break;
    case 'vanity':
      if (model()) { box('glow', '#fff4e0', 0, 2.1, bz - 0.04, w - 0.2, 0.06, 0.06); break; }
      box('wood', v ? P.wood2 : wood, 0, 0.05, 0, w, h - 0.09, d); box('gloss', WHITE, 0, h - 0.04, 0, w + 0.02, 0.04, d + 0.02);
      drawers(0, 0.08, w, h - 0.15, 2, v ? P.wood2 : P.wood2);
      cyl('gloss', '#d5dcdf', 0, h, -0.03, 0.17, 0.004); rod('metal', STEEL, [0, h, 0.18], [0, h + 0.15, 0.18], 0.012); rod('metal', STEEL, [0, h + 0.15, 0.18], [0, h + 0.14, 0.08], 0.01);
      box('metal', '#c8d4dc', 0, 1.15, bz - 0.01, w - 0.1, 0.8, 0.02); box('glow', '#fff4e0', 0, 2.02, bz - 0.04, w - 0.2, 0.06, 0.06);
      mug(w / 2 - 0.1, h, 0.1, '#5dade2');
      break;
    case 'washer':
      const mach = lib?.get('washer');
      if (lib && mach) {
        const sc: V = [w / mach.w, (h / 2) / mach.h, Math.min(1, (d + 0.05) / mach.d)], z = bz - (mach.d * sc[2]) / 2;
        lib.put(mach, 0, 0, z, { s: sc }); lib.put(lib.get('dryer') ?? mach, 0, h / 2, z, { s: sc });
        break;
      }
      for (let i = 0; i < 2; i++) { rb('gloss', WHITE, 0, i * 0.9, 0, w, 0.88, d, 0.02); k.push(0, i * 0.9 + 0.42, fz, 0, -Math.PI / 2); cyl('metal', STEEL, 0, 0, 0, 0.22, 0.03, 0.22, 20); cyl('gloss', '#334', 0, 0.03, 0, 0.16, 0.01, 0.16, 20); k.pop(); }
      break;
    case 'rug': {
      const first = plan.items.find((q) => q.kind === 'rug' && plan.zones.some((z) => /Living|Room/.test(z.name) && q.x > z.x0 && q.x < z.x1 && q.z > z.z0 && q.z < z.z1));
      const rug = first === it ? lib?.get('rug') : undefined;
      if (rug) { lib!.put(rug, 0, 0, 0, { s: w >= d ? [w / rug.w, 1, d / rug.d] : [d / rug.w, 1, w / rug.d], yaw: w >= d ? 0 : Math.PI / 2 }); break; }
      k.flat(atlas.add(`rug${v}`, 384, 320, (g, W, H) => drawRug(g, W, H, v, P, R)), 0, 0.012, 0, w, d, [1, 1, 1], 'decal', 0.3); break;
    }
    case 'mat': box('fabric', v ? '#3a3f44' : '#8a6a45', 0, 0, 0, w, 0.015, d); k.flat(atlas.add('hello', 192, 96, (g, W, H) => drawLabel(g, W, H, 'HOME', v ? '#3a3f44' : '#8a6a45', '#e8dcc0')), 0, 0.017, 0, 0.6, 0.3, [1, 1, 1], 'decal', 0); break;
    case 'yogamat': box('fabric', '#7e57c2', 0, 0, 0, w, 0.012, d); for (const i of [0, 0.2]) { rod('metal', '#333', [w / 2 + 0.15 + i, 0.05, -0.1], [w / 2 + 0.15 + i, 0.05, 0.1], 0.015); for (const j of [-1, 1]) k.ball('matte', C('#222'), w / 2 + 0.15 + i, 0.05, j * 0.1, 0.05); } break;
    case 'art': {
      if (plan.items.find((q) => q.kind === 'art') === it && lib?.hang('art', 0, 0, bz + 0.015)) break;
      box('wood', v > 1 ? BLACK : wood, 0, 0, 0, w, h, d); k.decal(art(v, w, h), 0, 0.04, fz - 0.003, w - 0.08, h - 0.08); break;
    }
    case 'poster': if (lib?.hang('poster', 0, 0, bz + 0.015, 0.95, v)) break; k.decal(art(v === 1 ? 5 : v === 2 ? 4 : v, w, h), 0, 0, bz + 0.012, w, h); break;
    case 'banner': k.decal(atlas.add('banner', 384, 200, (g, W, H) => { drawLabel(g, W, H, 'ILLINI', '#13294b', '#e84a27'); g.strokeStyle = '#e84a27'; g.lineWidth = 10; g.strokeRect(10, 10, W - 20, H - 20); }), 0, 0, bz + 0.012, w, h); break;
    case 'corkboard': box('wood', wood, 0, 0, 0, w, h, d); k.decal(atlas.add('cork', 320, 220, (g, W, H) => drawCork(g, W, H, R)), 0, 0.03, fz - 0.003, w - 0.06, h - 0.06); break;
    case 'mirror': box('wood', wood, 0, 0, 0, w, h, d); box('metal', '#d0dae0', 0, 0.04, fz - 0.003, w - 0.08, h - 0.08, 0.006); break;
    case 'clock': k.push(0, h / 2, bz + 0.02, 0, -Math.PI / 2); cyl('wood', wood, 0, 0, 0, w / 2 + 0.02, 0.04, w / 2 + 0.02, 24); cyl('matte', '#f6f3ea', 0, 0.04, 0, w / 2 - 0.01, 0.002, w / 2 - 0.01, 24); k.pop(); k.decal(atlas.add('clock', 128, 128, drawClock), 0, h * 0.17, bz - 0.025, w * 0.66, h * 0.66); break;
    case 'roomdoor': {
      const leaf = lib?.get('roomdoor');
      if (lib && leaf) {
        lib.put(leaf, 0, 0, bz + 0.025);
        k.decal(atlas.add(`note${v}`, 96, 72, (g, W, H) => drawLabel(g, W, H, ['Do not disturb', 'At the library', 'Shhh, napping'][v % 3], '#fbfbf6', '#2b4c9a', 'italic bold')), 0, 1.35, bz - 0.035, 0.36, 0.27);
        break;
      }
      const c = '#d9d6cf';
      box('gloss', c, 0, 0, bz - 0.02, w, h, 0.04);
      for (const s of [-1, 1]) box('gloss', P.trim, s * (w / 2 + 0.03), 0, bz - 0.03, 0.06, h + 0.06, 0.06);
      box('gloss', P.trim, 0, h, bz - 0.03, w + 0.12, 0.06, 0.06);
      k.ball('metal', C(STEEL), w / 2 - 0.1, 1.0, bz - 0.07, 0.03);
      k.decal(atlas.add(`note${v}`, 96, 72, (g, W, H) => drawLabel(g, W, H, ['Do not disturb', 'At the library', 'Shhh, napping'][v % 3], '#fbfbf6', '#2b4c9a', 'italic bold')), 0, 1.35, bz - 0.043, 0.36, 0.27);
      break;
    }
    case 'switch': box('gloss', WHITE, 0, 0, 0, w, h, d); box('gloss', '#ccc', 0, 0.04, fz - 0.005, 0.02, 0.04, 0.01); break;
    case 'stringlights': {
      const strand = lib?.get('stringlights');
      if (strand) { lib!.hang('stringlights', 0, 0, bz + 0.01, [w / strand.w, 1, 1]); light(0, 0, -0.3, 0.35, 2.5, '#ffb860'); break; }
      const n = Math.round(w / 0.15);
      let prev: V | null = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n, p: V = [-w / 2 + t * w, h - Math.abs(Math.sin(t * Math.PI * 3)) * 0.22, 0];
        if (prev) rod('matte', '#333', prev, p, 0.004);
        k.ball('glow', C('#ffcf80', 1.8), p[0], p[1] - 0.02, p[2], 0.018, 0.022, 0.018, 6); prev = p;
      }
      light(0, 0, -0.3, 0.35, 2.5, '#ffb860');
      break;
    }
    case 'laundry':
      if (model()) break;
      k.lathe('fabric', C('#b8a88a'), 0, 0, 0, [[0, 0], [0.17, 0], [0.21, h], [0.2, h], [0.16, 0.05]], 14);
      k.ball('fabric', C('#5c6bc0'), 0.03, h - 0.02, 0, 0.17, 0.08, 0.16); k.ball('fabric', C('#ddd'), -0.08, h, 0.05, 0.1, 0.06, 0.1);
      break;
    case 'clothes': stack(0, 0.012, 0, 4); k.push(0.25, 0.012, 0.1, 0.8); box('matte', '#f4f1e6', 0, 0, 0, 0.21, 0.005, 0.29); k.pop(); break;
    case 'shoes':
      for (const i of [-1, 1]) for (const j of [0, 1]) { if (j && !hi) continue; const x = i * 0.06 + j * 0.28 - 0.12; rb('matte', WHITE, x, 0, j * 0.03, 0.1, 0.03, 0.27, 0.01); rb('fabric', j ? '#333' : '#c0392b', x, 0.02, j * 0.03 + 0.02, 0.09, 0.08, 0.22, 0.03); }
      break;
    case 'backpack': if (!model()) { rb('fabric', '#2e4a3a', 0, 0, 0, w, h, d, 0.08, 0.02); rb('fabric', '#3d5f4a', 0, 0.05, fz, w * 0.7, h * 0.4, 0.08, 0.03); } break;
    case 'guitar':
      k.push(0, 0.05, 0, 0, 0.15);
      k.ball('gloss', C('#c8873a'), 0, 0.2, 0, 0.19, 0.2, 0.05, 14); k.ball('gloss', C('#c8873a'), 0, 0.42, 0, 0.14, 0.14, 0.05, 14);
      k.ball('matte', C('#221'), 0, 0.33, -0.05, 0.05, 0.05, 0.005); box('wood', '#3a2416', 0, 0.45, -0.02, 0.05, 0.5, 0.03); box('wood', '#3a2416', 0, 0.95, -0.02, 0.08, 0.15, 0.03);
      k.pop(); break;
    default: rb('wood', wood, 0, 0, 0, w, h, d);
  }
}
