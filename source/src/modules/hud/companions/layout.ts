export interface Box { x: number; y: number; w: number; h: number }
export interface Spot { x: number; y: number; w: number; h: number;   was: number; placed: boolean }

export const EDGE = 8, GAP = 4;

export const overlaps = (a: Box, b: Box, gap = GAP) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? Math.max(lo, hi) : v);

const TRIES: [number, number][] = [[0, 0], [0, -1], [0, -2], [0, -3], [-0.6, 0], [0.6, 0], [-0.6, -1], [0.6, -1], [0, -4], [-0.6, -2], [0.6, -2], [0, 1], [0, -5], [-1.05, 0], [1.05, 0], [-1.05, -1], [1.05, -1], [0, -6], [0, 2], [-0.6, 1], [0.6, 1], [0, -7], [-1.05, -2], [1.05, -2]];
for (let r = 3; r < 9; r++) for (const c of [-0.6, 0.6, -1.05, 1.05]) TRIES.push([c, -r]);
for (let r = 2; r < 6; r++) for (const c of [0, -0.6, 0.6, -1.05, 1.05]) TRIES.push([c, r]);

const probe: Box = { x: 0, y: 0, w: 0, h: 0 };

function free(taken: readonly Box[], n: number) {
  for (let i = 0; i < n; i++) if (overlaps(probe, taken[i])) return false;
  return true;
}

function tryAt(s: Spot, k: number, ax: number, ay: number, W: number, H: number, taken: readonly Box[], n: number) {
  const t = TRIES[k];
  probe.w = s.w; probe.h = s.h;
  probe.x = clamp(ax - s.w / 2 + t[0] * (s.w + GAP), EDGE, W - s.w - EDGE);
  probe.y = clamp(ay - s.h + t[1] * (s.h + GAP), EDGE, H - s.h - EDGE);
  if (!free(taken, n)) return false;
  s.x = probe.x; s.y = probe.y; s.was = k; s.placed = true;
  return true;
}

export function place(s: Spot, ax: number, ay: number, W: number, H: number, taken: readonly Box[], n = taken.length): boolean {
  s.placed = false;
  if (tryAt(s, 0, ax, ay, W, H, taken, n) || under(s, ax, ay, W, H, taken, n) || over(s, ax, ay, W, H, taken, n)) return true;
  if (s.was > 0 && s.was < 3) {
    if (tryAt(s, 0, ax, ay, W, H, taken, n)) return true;
    if (tryAt(s, s.was, ax, ay, W, H, taken, n)) return true;
  }
  for (let k = 0; k < TRIES.length; k++) if (tryAt(s, k, ax, ay, W, H, taken, n)) return true;
  return beside(s, ax, ay, W, H, taken, n);
}

function under(s: Spot, ax: number, ay: number, W: number, H: number, taken: readonly Box[], n: number) {
  probe.w = s.w; probe.h = s.h;
  probe.x = clamp(ax - s.w / 2, EDGE, W - s.w - EDGE);
  const y0 = clamp(ay - s.h, EDGE, H - s.h - EDGE);
  probe.y = y0;
  for (let i = 0; i < n; i++) if (overlaps(probe, taken[i])) probe.y = Math.max(probe.y, taken[i].y + taken[i].h + GAP);
  if (probe.y - y0 > s.h * 0.5 || probe.y + s.h > H - EDGE || !free(taken, n)) return false;
  s.x = probe.x; s.y = probe.y; s.was = 0; s.placed = true;
  return true;
}

function over(s: Spot, ax: number, ay: number, W: number, H: number, taken: readonly Box[], n: number) {
  probe.w = s.w; probe.h = s.h;
  probe.x = clamp(ax - s.w / 2, EDGE, W - s.w - EDGE);
  probe.y = clamp(ay - s.h, EDGE, H - s.h - EDGE);
  for (let k = 0; k < 8; k++) {
    let up = probe.y;
    for (let i = 0; i < n; i++) if (overlaps(probe, taken[i])) up = Math.min(up, taken[i].y - s.h - GAP);
    if (up === probe.y) { s.x = probe.x; s.y = probe.y; s.was = TRIES.length + 1; s.placed = true; return true; }
    probe.y = up;
    if (up < EDGE) return false;
  }
  return false;
}

function beside(s: Spot, ax: number, ay: number, W: number, H: number, taken: readonly Box[], n: number) {
  const x0 = clamp(ax - s.w / 2, EDGE, W - s.w - EDGE), y0 = clamp(ay - s.h, EDGE, H - s.h - EDGE);
  let best = Infinity;
  probe.w = s.w; probe.h = s.h;
  for (let i = 0; i < n; i++) {
    const b = taken[i];
    for (let k = 0; k < 4; k++) {
      probe.x = clamp(k === 0 ? b.x + b.w + GAP : k === 1 ? b.x - s.w - GAP : x0, EDGE, W - s.w - EDGE);
      probe.y = clamp(k === 2 ? b.y + b.h + GAP : k === 3 ? b.y - s.h - GAP : y0, EDGE, H - s.h - EDGE);
      const d = (probe.x - x0) ** 2 + (probe.y - y0) ** 2;
      if (d >= best || !free(taken, n)) continue;
      best = d;
      s.x = probe.x; s.y = probe.y; s.was = TRIES.length; s.placed = true;
    }
  }
  return s.placed;
}

export function project(view: ArrayLike<number>, proj: ArrayLike<number>, x: number, y: number, z: number, W: number, H: number, out: { x: number; y: number; d: number }) {
  const cx = view[0] * x + view[4] * y + view[8] * z + view[12], cy = view[1] * x + view[5] * y + view[9] * z + view[13], cz = view[2] * x + view[6] * y + view[10] * z + view[14];
  if (cz > -0.3) return false;
  const w = proj[3] * cx + proj[7] * cy + proj[11] * cz + proj[15];
  if (!(w > 0)) return false;
  const nx = (proj[0] * cx + proj[4] * cy + proj[8] * cz + proj[12]) / w, ny = (proj[1] * cx + proj[5] * cy + proj[9] * cz + proj[13]) / w;
  if (Math.abs(nx) > 1.05 || ny > 1.3 || ny < -1.05) return false;
  out.x = (nx * 0.5 + 0.5) * W; out.y = (0.5 - ny * 0.5) * H; out.d = -cz;
  return true;
}
