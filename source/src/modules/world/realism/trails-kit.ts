import { F, W, bend, type Kit, type V3 } from './trails-mesh.ts';

const WHITE = 0xe6e6e2, NETWHITE = 0xdedcd4, BLACK = 0x232527, GALV = 0x9da2a3, ALU = 0xb4b8ba, YELLOW = 0xe2b020, ORANGE = 0xd9561a;

export function goal(k: Kit, w: number, h: number, top: number, depth: number, hockey = false) {
  const hw = w / 2, r = hockey ? 0.035 : 0.055;
  k.fin(F.paint, WHITE, 0.35);
  k.tube(bend([[-hw, -0.1, 0], [-hw, h, 0], [hw, h, 0], [hw, -0.1, 0]], 0.06, 3), r, 14);
  if (hockey) {
    k.fin(F.paint, 0x3a4a3c, 0.5);
    k.box(0, 0.23, -depth, w, 0.46, 0.03);
    for (const s of [-1, 1]) k.box(s * hw, 0.23, -depth / 2, 0.03, 0.46, depth);
  }
  k.fin(F.galv, 0x8e9294, 0.5);
  const net = (a: V3, b: V3, c: V3, d: V3, nu: number, nv: number, bulge: number) => k.panel(W.net, NETWHITE, hockey ? 0.045 : 0.12, hockey ? 0.004 : 0.007, a, b, c, d, 1, nu, nv, bulge);
  const back = -depth, bt = -top;
  k.tube(k.near ? bend([[-hw, 0.03, 0], [-hw, 0.03, back], [hw, 0.03, back], [hw, 0.03, 0]], 0.15, 3) : [[-hw, 0.03, back], [hw, 0.03, back]], 0.028, 8);
  if (top > 0.1) {
    for (const s of [-1, 1]) {
      const sx = s * (hw + 0.35);
      k.tube(bend([[sx, -0.05, back - 0.1], [sx, h + 0.25, back + 0.25], [s * hw, h + 0.12, bt - 0.05]], 0.3, 4), 0.022, 6);
      k.rod([s * hw, h + 0.12, bt - 0.05], [s * (hw - 0.02), h, bt], 0.004, 3);
    }
    k.rod([-hw, h - 0.01, bt], [hw, h - 0.01, bt], 0.006, 3);
    k.sheet(W.net, NETWHITE, 0.12, 0.006, 10, 3, (u, v) => [-hw + w * u, h - 0.06 * Math.sin(u * Math.PI) * v - 0.02, bt * v]);
    k.sheet(W.net, NETWHITE, 0.12, 0.006, 12, 5, (u, v) => {
      const bag = Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      return [-hw + w * u, 0.03 + (h - 0.05 - 0.06 * Math.sin(u * Math.PI)) * v, back + (bt - back) * Math.pow(v, 1.5) - 0.12 * bag];
    });
    for (const s of [-1, 1]) k.sheet(W.net, NETWHITE, 0.12, 0.006, 4, 5, (u, v) => [s * (hw + 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), 0.03 + (h - 0.05) * v, (back + (bt - back) * Math.pow(v, 1.5)) * u]);
  } else {
    net([-hw, 0.03, back], [hw, 0.03, back], [hw, h, 0], [-hw, h, 0], 6, 4, -0.05);
    for (const s of [-1, 1]) net([s * hw, 0.03, 0], [s * hw, 0.03, back], [s * hw, h, -0.01], [s * hw, h, 0], 2, 2, 0);
  }
  if (k.near) {
    k.fin(F.plastic, 0x2a2a2a, 0.2);
    for (const s of [-1, 1]) { k.box(s * hw * 0.6, 0.06, back - 0.08, 0.5, 0.1, 0.16, 0.03); k.box(s * hw, h, 0, r * 2.3, r * 2.3, r * 2.3, r); }
  }
}

export function goalpost(k: Kit, pad: number) {
  const hw = 2.82, y = 3.05;
  k.fin(F.paint, YELLOW, 0.3);
  k.tube(bend([[0, -0.2, -1.8], [0, 2.6, -1.8], [0, y - 0.05, -1.2], [0, y, 0]], 0.45, 6), (i) => 0.09 - 0.015 * Math.min(1, i / 14), 14);
  k.tube(bend([[-hw, y + 6.1, 0], [-hw, y, 0], [hw, y, 0], [hw, y + 6.1, 0]], 0.2, 5), 0.055, 12);
  k.fin(F.vinyl, pad, 0.4);
  k.lathe(0, -0.05, -1.8, [[0, 0], [0.2, 0], [0.23, 0.04], [0.24, 0.9], [0.23, 1.86], [0.2, 1.9], [0, 1.92]], 16);
  if (k.near) {
    k.fin(F.cloth, ORANGE);
    for (const s of [-1, 1]) k.cloth(4, 1, (u, v) => [s * hw + 0.03 + u * 0.9, y + 6.05 - v * 0.1 - u * 0.18, Math.sin(u * 7) * 0.05 * u], 0.9, 0.1);
    k.fin(F.paint, YELLOW); k.box(0, y, -0.05, 0.3, 0.16, 0.18, 0.02);
  }
}

export function courtNet(k: Kit, half: number, edge: number, mid: number, small = false, colour = 0x1f3a2e) {
  const top = (x: number) => mid + (edge - mid) * Math.pow(Math.abs(x) / half, 1.6);
  const R = small ? 0.03 : 0.045;
  for (const s of [-1, 1]) {
    k.footing(s * half, 0, 0.16);
    k.fin(F.paint, colour, 0.4);
    if (small) k.post(s * half, 0, -0.1, edge + 0.03, R, 10);
    else k.box(s * half, (edge + 0.02) / 2, 0, 0.075, edge + 0.12, 0.075, 0.01);
    k.box(s * half, edge + 0.05, 0, 0.09, 0.02, 0.09, 0.006);
    if (!small && s > 0 && k.near) {
      k.fin(F.alu, 0xb09048, 0.4);
      k.box(half + 0.07, edge - 0.2, 0, 0.06, 0.12, 0.08, 0.01);
      k.rod([half + 0.08, edge - 0.2, 0], [half + 0.14, edge - 0.2, 0], 0.01, 6);
      k.rod([half + 0.14, edge - 0.2, 0], [half + 0.14, edge - 0.32, 0.05], 0.008, 6);
      k.rod([half + 0.14, edge - 0.32, 0.05], [half + 0.22, edge - 0.32, 0.05], 0.012, 6);
    }
  }
  const lo = small ? 0.08 : 0.06, x0 = half - 0.05;
  k.sheet(W.net, 0x151515, 0.045, 0.004, 16, 2, (u, v) => { const x = -x0 + 2 * x0 * u; return [x, lo + (top(x) - 0.05 - lo) * v, Math.sin(u * Math.PI) * (1 - v) * 0.03]; }, 1);
  const tape: V3[] = []; const n = k.near ? 16 : 4;
  for (let i = 0; i <= n; i++) { const x = -x0 + (2 * x0 * i) / n; tape.push([x, top(x) - 0.03, 0]); }
  k.fin(F.vinyl, WHITE, 0.3);
  k.sweep(tape, [[-0.008, -0.032], [0.008, -0.032], [0.008, 0.032], [-0.008, 0.032]]);
  if (k.near) {
    k.box(0, mid / 2, 0, 0.05, mid, 0.022, 0.003);
    k.fin(F.cloth, 0x1a1a1a);
    for (const s of [-1, 1]) k.box(s * (x0 - 0.02), (lo + top(x0)) / 2, 0, 0.04, top(x0) - lo, 0.02, 0);
  }
}

export function volleyNet(k: Kit, half: number, court: number, h = 2.35, guyless = false, pad = 0x27427a) {
  for (const s of [-1, 1]) {
    const x = s * half;
    k.fin(F.alu, ALU, 0.3); k.post(x, 0, guyless ? -0.1 : 0, h + 0.2, 0.045, 12);
    k.fin(F.vinyl, pad, 0.4); k.lathe(x, 0.05, 0, [[0, 0], [0.09, 0], [0.11, 0.04], [0.115, 0.6], [0.11, 1.2], [0.09, 1.25], [0, 1.26]], 12);
    k.fin(F.rubber, BLACK); k.lathe(x, h + 0.2, 0, [[0.048, 0], [0.04, 0.03], [0, 0.04]], 10);
    if (k.near && !guyless) {
      k.fin(F.cloth, 0xd8b030);
      for (const t of [-1, 1]) {
        const a: V3 = [x, h - 0.1, 0], b: V3 = [x + s * 2.2, 0, t * 1.6];
        k.rod(a, b, 0.008, 4);
        k.rod([x, 0.1, 0], b, 0.006, 3);
        k.box(b[0], 0.02, b[2], 0.35, 0.06, 0.08, 0.01);
      }
    }
    if (k.near) { k.fin(F.paint, BLACK); k.box(x + s * 0.08, 1.5, 0, 0.07, 0.12, 0.1, 0.01); }
  }
  const w = Math.min(half - 0.4, court + 0.5), sag = (x: number) => 0.06 * (1 - (x / w) ** 2);
  k.sheet(W.net, 0x141414, 0.1, 0.007, 10, 2, (u, v) => { const x = -w + 2 * w * u; return [x, h - 1 + 0.97 * v - sag(x) * (0.5 + 0.5 * v), 0.02 * Math.sin(u * Math.PI * 3) * (1 - v)]; });
  const band = (y: number, t: number) => { const p: V3[] = []; const n = k.near ? 10 : 2; for (let i = 0; i <= n; i++) { const x = -w + (2 * w * i) / n; p.push([x, y - sag(x), 0]); } k.sweep(p, [[-0.006, -t], [0.006, -t], [0.006, t], [-0.006, t]]); };
  k.fin(F.cloth, WHITE, 0.4); band(h - 0.03, 0.035);
  if (k.near) {
    band(h - 1, 0.025);
    for (const s of [-1, 1]) {
      const c = s * court;
      k.fin(F.cloth, WHITE); k.box(c, h - 0.5 - sag(c), 0, 0.05, 1.0, 0.016, 0.002);
      k.fin(F.cloth, 0x222222);
      for (const y of [h, h - 1]) k.tube([[s * w, y, 0], [s * half, y + 0.02, 0]], 0.006, 3, false);
      for (let i = 0; i < 10; i++) { k.fin(F.plastic, i % 2 ? WHITE : 0xc8261e); k.tube([[c, h - 0.9 + i * 0.17 - sag(c), 0.012], [c, h - 0.73 + i * 0.17 - sag(c), 0.012]], 0.006, 4, false); }
    }
  }
}

export function hoop(k: Kit, reach = 1.2, colour = 0x25282b) {
  const rim = 3.05, by = 2.9, bw = 1.83, bh = 1.07, bz = -reach;
  k.footing(0, 0, 0.35);
  k.fin(F.paint, colour, 0.5);
  k.tube(bend([[0, -0.1, 0], [0, 3.3, 0], [0, 3.85, -reach * 0.45], [0, 3.65, bz + 0.08]], 0.45, 6), 0.07, 14);
  k.rod([0, 2.85, 0], [0, 3.15, bz + 0.06], 0.03, 8);
  for (const s of [-1, 1]) { k.rod([0, 3.1, bz + 0.4], [s * 0.55, 3.05, bz + 0.05], 0.022, 6); k.rod([0, 3.7, bz + 0.4], [s * 0.55, 3.8, bz + 0.05], 0.022, 6); }
  k.box(0, by + bh / 2, bz + 0.05, 1.3, 0.9, 0.03, 0.005);
  k.fin(F.paint, 0xdcdcd6, 0.5);
  k.box(0, by + bh / 2, bz, bw, bh, 0.03, 0.008);
  if (k.near) {
    k.fin(F.paint, 0x2c2c2c, 0.4);
    const fz = bz - 0.018, t = 0.05;
    const frame = (cy: number, w: number, h: number) => {
      k.box(0, cy + h / 2, fz, w, t, 0.006, 0); k.box(0, cy - h / 2, fz, w, t, 0.006, 0);
      for (const s of [-1, 1]) k.box((s * (w - t)) / 2, cy, fz, t, h, 0.006, 0);
    };
    frame(by + bh / 2, bw - 0.04, bh - 0.08); frame(rim + 0.15 + 0.1, 0.59, 0.45);
    for (const s of [-1, 1]) { k.fin(F.galv, GALV); for (const y of [0.15, 0.9]) k.rod([s * 0.12, by + y, bz - 0.02], [s * 0.12, by + y, bz - 0.028], 0.012, 6); }
    k.fin(F.paint, colour, 0.5); k.post(0, 0, 0.03, 0.06, 0.16, 12);
  }
  const cz = bz - 0.15 - 0.23 - 0.02;
  k.fin(F.paint, ORANGE, 0.6);
  k.ring(0, rim, cz, 0.235, 0.011, 28, 8);
  k.box(0, rim - 0.02, bz - 0.09, 0.2, 0.012, 0.16, 0.003);
  k.box(0, rim - 0.05, bz - 0.025, 0.26, 0.13, 0.015, 0.004);
  for (const s of [-1, 1]) k.rod([s * 0.06, rim - 0.1, bz - 0.03], [s * 0.16, rim, cz + 0.17], 0.008, 5);
  k.sheet(W.hex, 0xcfcfc8, 0.06, 0.006, 18, 3, (u, v) => {
    const a = u * Math.PI * 2, r = 0.13 + 0.1 * Math.pow(1 - v, 1.8);
    return [Math.cos(a) * r, rim - 0.42 * v, cz + Math.sin(a) * r];
  });
}

export function flag(k: Kit, colour: number) {
  if (!k.near) return;
  k.fin(F.plastic, 0xe8c020, 0.2); k.post(0, 0, 0, 1.5, 0.016, 6);
  k.fin(F.cloth, colour, 0.2);
  k.cloth(5, 3, (u, v) => [u * 0.45, 1.48 - (1 - v) * 0.35 - u * 0.08, Math.sin(u * 6 + k.seed) * 0.04 * u], 0.45, 0.35);
}

export function pylon(k: Kit) { if (k.near) { k.fin(F.rubber, ORANGE, 0.3); k.box(0, 0.23, 0, 0.1, 0.46, 0.1, 0.02); } }

export function bench(k: Kit, len = 4.5) {
  k.fin(F.alu, ALU, 0.4);
  k.box(0, 0.44, 0, len, 0.05, 0.28, 0.01);
  k.box(0, 0.22, 0.05, len - 0.3, 0.05, 0.04, 0.005);
  const n = Math.max(2, Math.round(len / 2) + 1);
  k.fin(F.galv, GALV, 0.5);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + 0.3 + (i * (len - 0.6)) / (n - 1);
    k.beam([x, -0.05, -0.2], [x, 0.42, 0], 0.04, 0.04); k.beam([x, -0.05, 0.2], [x, 0.42, 0], 0.04, 0.04);
    if (k.near) k.box(x, 0.0, 0, 0.06, 0.03, 0.5, 0.004);
  }
}

export function bag(k: Kit) { k.fin(F.vinyl, 0xdedad0, 0.7); k.box(0, 0.04, 0, 0.38, 0.08, 0.38, 0.025); }
export function plate(k: Kit) {
  if (!k.near) return;
  const p = [[-0.216, -0.216], [0.216, -0.216], [0.216, 0], [0, 0.216], [-0.216, 0]], y = 0.035, c: V3 = [0, y, 0];
  k.fin(F.rubber, 0xe4e2dc, 0.5);
  p.forEach((a, i) => { const b = p[(i + 1) % 5]; k.face([a[0], y, a[1]], [b[0], y, b[1]], c, c, [0, 1, 0]); });
}

export function foulPole(k: Kit, h = 9, side = 1) {
  k.fin(F.paint, YELLOW, 0.3); k.post(0, 0, -0.2, h, 0.08, 12, 0.06);
  for (const y of [2.8, h - 0.4]) k.rod([0, y, 0], [side * 0.45, y, 0], 0.02, 6);
  k.panel(W.net, YELLOW, 0.1, 0.012, [0.05 * side, 2.8, 0], [side * 0.45, 2.8, 0], [side * 0.45, h - 0.4, 0], [side * 0.05, h - 0.4, 0]);
}

export function takeoffBoard(k: Kit) { if (k.near) { k.fin(F.paint, WHITE, 0.4); k.box(0, 0.012, 0, 1.22, 0.03, 0.2, 0.004); } }

export function throwRing(k: Kit, r: number, toe: boolean) {
  if (!k.near) return;
  k.fin(F.galv, 0x777a7a, 0.6); k.ring(0, 0.03, 0, r, 0.012, 32, 4);
  if (toe) {
    k.fin(F.paint, 0xd8d4c8, 0.5);
    k.sweep(Array.from({ length: 7 }, (_, i): V3 => { const a = -Math.PI / 2 + (i / 6 - 0.5) * 1.15; return [Math.cos(a) * (r + 0.06), 0.06, Math.sin(a) * (r + 0.06)]; }), [[-0.055, -0.05], [0.055, -0.05], [0.055, 0.05], [-0.055, 0.05]]);
  }
}

export function cage(k: Kit) {
  const pts: V3[] = []; const n = 9, R = 3.6, H = 6;
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + 0.9 + (i / (n - 1)) * (Math.PI * 2 - 1.8); pts.push([Math.cos(a) * R, 0, Math.sin(a) * R * 1.1]); }
  k.fin(F.galv, GALV, 0.4);
  for (const p of pts) k.post(p[0], p[2], -0.1, H, 0.06, 8);
  for (let i = 0; i < n - 1; i++) {
    const a = pts[i], b = pts[i + 1], up = (p: V3, y: number): V3 => [p[0], y, p[2]];
    k.fin(F.galv, GALV, 0.4); k.rod(up(a, H), up(b, H), 0.03, 6);
    k.panel(W.net, 0x1c1c1c, 0.05, 0.004, up(a, 0.1), up(b, 0.1), up(b, H), up(a, H), 1, 3, 3, 0.08);
  }
}
