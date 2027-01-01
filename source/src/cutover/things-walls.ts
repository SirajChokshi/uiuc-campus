import type { XZ } from '../core/data.ts';
import { yawForward } from '../core/geo.ts';
import type { Any } from './api.ts';

const DECK = 4, LONE = 8, STORE = 16, CURTAIN = 32, SHUTTERS = 64, TRIMMED = 128, SHEET = 256;
const GROUNDED = 1, ARC = 2, FRONT = 4, PROBES = 8, MARKED = 16, PLINTH = 32;
const CLAD = ['none', 'brick', 'stone', 'concrete', 'render', 'boards', 'panels', 'trim'];

interface Style { fh: number; w: number; h: number; sill: number; f: number }
interface Pane { x: number; z: number; tx: number; tz: number; nx: number; nz: number; len: number; y0: number; y1: number; u: number; du: number; v: number; bay: number; st: Style }
interface Wall { ax: number; az: number; tx: number; tz: number; nx: number; nz: number; len: number; y0: number; y1: number; top: number; storey: number; f: number; c: number; runs: number[][]; taken: number[][]; th: number; busy: number[][]; grids: number[][]; glass: number[][]; low: number[][] }
export interface Facade { signed: boolean; walls: Wall[]; panes: Pane[]; styles: Style[]; shell?: Any; ground?: Any[]; glass?: Any[] }
interface Patch { s0: number; s1: number; y0: number; y1: number }
interface Front { center: XZ; yaw: number; width: number }

export function facadeOf(r: Any): Facade | undefined {
  if (!r.walls) return undefined;
  const styles: Style[] = r.styles.map(([fh, w, h, sill, f]: number[]) => ({ fh, w, h, sill, f }));
  const pane = ([x, z, a, len, y0, y1, u, du, v, bay, id]: number[]): Pane => {
    const nx = Math.cos(a), nz = Math.sin(a);
    return { x, z, tx: nz, tz: -nx, nx, nz, len, y0, y1, u, du, v, bay, st: styles[id] };
  };
  return {
    signed: r.signed, styles,
    walls: r.walls.map((w: Any) => ({ ax: w.e[0], az: w.e[1], tx: w.e[2], tz: w.e[3], nx: -w.e[3], nz: w.e[2], len: w.e[4], y0: w.y[0], y1: w.y[1], top: w.y[2], storey: w.y[3], f: w.f, c: w.c, runs: w.r, taken: w.t ?? [], th: w.th ?? 0, busy: w.b ?? [], grids: w.g ?? [], glass: w.p ?? [], low: w.k ?? [] })),
    panes: r.panes.map(pane),
  };
}

function openings(p: Pane, pad: number, lo: number, hi: number, whole: boolean, f: (s0: number, s1: number, y0: number, y1: number) => void) {
  const st = p.st;
  if (p.y1 <= lo || p.y0 >= hi) return;
  if (whole && st.f & LONE) { f(0, p.len, p.y0, p.y1); return; }
  const fh = Math.max(st.fh, 0.3), bw = p.bay, half = st.f & SHEET ? bw / 2 : Math.min(st.w, bw) / 2 + pad;
  const u0 = Math.min(p.u, p.u + p.du * p.len), u1 = u0 + p.len;
  const along = (u: number) => (u - p.u) * p.du;
  for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u1 - 1e-3; k++) {
    const mid = (k + 0.5) * bw, a = Math.max(u0, mid - half), b = Math.min(u1, mid + half);
    if (b - a < 0.05) continue;
    const s0 = Math.min(along(a), along(b)), s1 = Math.max(along(a), along(b));
    for (let r = Math.floor(p.v / fh + 1e-3); p.y0 + r * fh - p.v < Math.min(p.y1, hi) - 1e-3; r++) {
      const y = p.y0 + r * fh - p.v + st.sill, q0 = Math.max(p.y0, y), q1 = Math.min(p.y1, y + st.h);
      if (q1 - q0 > 0.05 && q1 > lo && q0 < hi) f(s0, s1, q0, q1);
    }
  }
}

function onWall(F: Facade, w: Wall, pad: (st: Style) => number, lo: number, hi: number, decks: boolean, f: (s0: number, s1: number, y0: number, y1: number, st: Style) => void) {
  for (const p of F.panes) {
    if (p.nx * w.nx + p.nz * w.nz < 0.9 || (!decks && p.st.f & DECK)) continue;
    const dx = p.x - w.ax, dz = p.z - w.az;
    if (Math.abs(dx * w.nx + dz * w.nz) > 1.5) continue;
    const o = dx * w.tx + dz * w.tz, k = p.tx * w.tx + p.tz * w.tz > 0 ? 1 : -1;
    if (Math.max(o, o + k * p.len) < -0.1 || Math.min(o, o + k * p.len) > w.len + 0.1) continue;
    openings(p, pad(p.st), lo, hi, false, (a, b, y0, y1) => f(k > 0 ? o + a : o - b, k > 0 ? o + b : o - a, y0, y1, p.st));
  }
}

const at = (w: Wall, s: number): XZ => [w.ax + w.tx * s, w.az + w.tz * s];

export function signWall(F: Facade | undefined, q: Front, lo: number, hi: number) {
  if (!F?.signed) return undefined;
  const [nx, nz] = yawForward(q.yaw), mid = (lo + hi) / 2;
  const along = (x: number, z: number) => (x - q.center[0]) * nz - (z - q.center[1]) * nx;
  const runs: { w: Wall; s0: number; s1: number; gap: number; off: number }[] = [];
  for (const w of F.walls) {
    if (mid < w.y0 - 0.5 || mid > w.y1) continue;
    const off = (q.center[0] - w.ax) * w.nx + (q.center[1] - w.az) * w.nz, gap = Math.abs(off);
    if (nx * w.nx + nz * w.nz < 0.95 || gap > 0.6) continue;
    for (const r of w.runs) if (r[2] < mid) {
      const a = along(...at(w, r[0])), b = along(...at(w, r[1]));
      runs.push({ w, s0: Math.min(a, b), s1: Math.max(a, b), gap, off });
    }
  }
  let best: (typeof runs)[number] | undefined;
  for (const r of runs) if (r.s0 <= 0 && r.s1 >= 0 && (!best || r.gap < best.gap)) best = r;
  if (!best || best.w.f & ARC) return undefined;
  const home = best, used = [home], reach = q.width / 2;
  let { s0, s1 } = home, top = home.w.top;
  for (let grew = true; grew;) {
    grew = false;
    for (const r of runs) {
      if (used.includes(r) || r.w.f & ARC || Math.abs(r.off - home.off) > 0.1 || r.w.nx * home.w.nx + r.w.nz * home.w.nz < 0.999) continue;
      if (s1 < reach && Math.abs(r.s0 - s1) < 0.1) s1 = r.s1;
      else if (s0 > -reach && Math.abs(r.s1 - s0) < 0.1) s0 = r.s0;
      else continue;
      used.push(r); top = Math.min(top, r.w.top); grew = true;
    }
  }
  const panes: Patch[] = [], solid: Patch[] = [];
  for (const w of new Set(used.map((r) => r.w))) {
    const o = along(w.ax, w.az), k = w.tx * nz - w.tz * nx > 0 ? 1 : -1;
    const take = (to: Patch[], a0: number, b0: number, y0: number, y1: number) => {
      if (y1 <= lo || y0 >= hi) return;
      const a = k > 0 ? o + a0 : o - b0, b = k > 0 ? o + b0 : o - a0;
      if (b > -reach && a < reach) to.push({ s0: a, s1: b, y0, y1 });
    };
    for (const [a0, b0, y0, y1, u0, base, bw, id] of w.grids) {
      if (y1 + 0.06 <= lo || y0 - 0.08 >= hi) continue;
      const st = F.styles[id], fh = Math.max(st.fh, 0.3), half = st.f & SHEET ? bw / 2 : Math.min(st.w, bw) / 2 + (st.f & SHUTTERS ? 0.45 : 0.06);
      for (let i = Math.floor(u0 / bw + 1e-3); i * bw < u0 + b0 - a0 - 1e-3; i++) {
        const c = a0 + (i + 0.5) * bw - u0, p0 = Math.max(a0, c - half), p1 = Math.min(b0, c + half);
        if (p1 - p0 < 0.05) continue;
        for (let r = Math.floor((y0 - base) / fh + 1e-3); base + r * fh < y1 - 1e-3; r++) {
          const y = base + r * fh + st.sill, q0 = Math.max(y0, y), q1 = Math.min(y1, y + st.h);
          if (q1 - q0 > 0.05) take(panes, p0, p1, q0 - 0.08, q1 + 0.06);
        }
      }
    }
    for (const g of w.glass) take(panes, g[0], g[1], g[2], g[3]);
    for (const b of w.busy) if (b[5] === 4 || b[5] === 2) take(solid, b[0], b[1], b[2] <= -1000 ? -1e4 : b[2], b[3]);
  }
  return { s0, s1, top, panes, solid };
}

export function groundFloor(F: Facade | undefined, q: Front, reach = Infinity) {
  if (!F) return undefined;
  const [nx, nz] = yawForward(q.yaw);
  let best: Wall | undefined, wide = 0, mid = 0;
  for (const w of F.walls) {
    if (!(w.f & GROUNDED)) continue;
    const dx = q.center[0] - w.ax, dz = q.center[1] - w.az;
    if (nx * w.nx + nz * w.nz < 0.9 || Math.abs(dx * w.nx + dz * w.nz) > 1.5) continue;
    const m = dx * w.tx + dz * w.tz;
    for (const r of w.runs) {
      const span = Math.min(r[1], m + q.width / 2) - Math.max(r[0], m - q.width / 2);
      if (r[2] <= w.y0 + 0.5 && span > wide) { best = w; wide = span; mid = m; }
    }
  }
  if (!best || !best.storey) return undefined;
  const w = best, top = w.storey, out: Any = { top, marked: !!(w.f & MARKED) };
  if (reach <= top) return out;
  const a = Math.max(0, mid - q.width / 2), b = Math.min(w.len, mid + q.width / 2);
  let sill = Infinity, ledge = Infinity;
  onWall(F, w, () => 0, top - 0.05, top + 1.6, false, (s0, s1, y0) => { if (Math.min(s1, b) - Math.max(s0, a) > 0.25 && y0 >= top - 0.05 && y0 <= top + 1.5) sill = Math.min(sill, y0); });
  for (const k of w.busy) if (k[5] === 4 && k[2] > -999 && Math.min(k[1], b) - Math.max(k[0], a) > 0.5 && k[2] >= Math.max(w.y0 + 2.6, top - 1)) ledge = Math.min(ledge, k[2]);
  if (sill < Infinity) out.sill = sill;
  if (ledge < Infinity) out.ledge = ledge;
  return out;
}

const wideY = (y: number) => (y <= -1000 ? -1e4 : y >= 1000 ? 1e4 : y);

export function groundWalls(F: Facade | undefined) {
  if (!F) return undefined;
  if (F.ground) return F.ground;
  const out: Any[] = [];
  for (const w of F.walls) {
    if (!(w.f & PROBES) || w.f & ARC) continue;
    for (const [s0, s1, hide, clear, street, g0, g1] of w.runs) {
      if (hide > -1000 || s1 - s0 < 2 || clear < 0.8) continue;
      const use: Any[] = [], lo = g0 - 0.5, hi = g1 + 3.2;
      const busy = (a: number, b: number, y0: number, y1: number, o: number, kind: string) => use.push({ s0: a - s0, s1: b - s0, y0, y1, out: o, kind });
      for (const [a, b] of w.taken) if (b > s0 && a < s1) busy(a, b, -1e4, 1e4, 3, 'door');
      for (const [a, b, y0, y1, o, k] of w.busy) {
        if (k === 4) continue;
        if (k < 2 && o < 6 && (b < s0 - 8 || a > s1 + 8)) continue;
        busy(a, b, wideY(y0), wideY(y1), o, k === 0 ? 'door' : k === 1 ? 'bay' : 'solid');
      }
      onWall(F, w, (st) => (st.f & SHUTTERS ? 0.45 : st.f & TRIMMED ? 0.12 : 0.04), lo, hi, true, (a, b, y0, y1, st) => {
        if (b < s0 - 0.5 || a > s1 + 0.5) return;
        if (st.f & STORE && y0 < lo + 1.8) busy(a, b, -1e4, 1e4, 0, 'door');
        else busy(a, b, y0 - 0.12, y1 + 0.1, 0, 'window');
      });
      out.push({ at: at(w, s0), dir: [w.tx, w.tz], normal: [w.nx, w.nz], length: s1 - s0, top: w.y1, clear, front: !!(w.f & FRONT), street: !!street, plinth: w.f & PLINTH ? 0.07 : 0, use });
    }
  }
  return (F.ground = out);
}

export function facadeGlass(F: Facade | undefined) {
  if (!F) return undefined;
  if (F.glass) return F.glass;
  const out: Any[] = [];
  for (const p of F.panes) {
    const f = p.st.f, kind = f & DECK ? 'deck' : !(f & SHEET) ? 'window' : f & CURTAIN ? 'curtain' : 'ribbon', n: XZ = [p.nx, p.nz];
    const P = (s: number): XZ => [p.x + p.tx * s, p.z + p.tz * s];
    if (f & SHEET && !(f & LONE)) {
      const rows = new Map<number, number[]>();
      openings(p, 0, -Infinity, Infinity, true, (a, b, y0, y1) => { const k = Math.round(y0 * 20), r = rows.get(k); if (r) { r[0] = Math.min(r[0], a); r[1] = Math.max(r[1], b); } else rows.set(k, [a, b, y0, y1]); });
      for (const [a, b, y0, y1] of rows.values()) out.push({ a: P(a), b: P(b), n, y0, y1, kind });
    } else openings(p, 0, -Infinity, Infinity, true, (a, b, y0, y1) => { if (b - a >= 0.2 && y1 - y0 >= 0.2) out.push({ a: P(a), b: P(b), n, y0, y1, kind }); });
  }
  for (const w of F.walls) for (const [a, b] of w.taken) out.push({ a: at(w, a), b: at(w, b), n: [w.nx, w.nz], y0: w.y0 + 0.45, y1: w.y0 + w.th, kind: 'shop' });
  return (F.glass = out);
}

export function shellOf(F: Facade | undefined) {
  if (!F) return undefined;
  if (F.shell) return F.shell;
  const v: number[] = [], idx: number[] = [], clad: number[] = [];
  for (const w of F.walls) for (const [a, b, y0, y1, o] of w.low) {
    const i = v.length / 10, x = w.ax + w.tx * a + w.nx * o, z = w.az + w.tz * a + w.nz * o, X = x + w.tx * (b - a), Z = z + w.tz * (b - a);
    v.push(x, y0, z, w.nx, 0, w.nz, 0, 0, 1, -1, X, y0, Z, w.nx, 0, w.nz, 1, 0, 1, -1, X, y1, Z, w.nx, 0, w.nz, 1, 1, 1, -1, x, y1, z, w.nx, 0, w.nz, 0, 1, 1, -1);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    clad.push(w.c);
  }
  return (F.shell = {
    vertices: Float32Array.from(v), stride: 10, index: Uint32Array.from(idx), start: 0, end: idx.length, signs: [],
    shown: () => true, cladding: (i: number) => CLAD[clad[i >> 2]] ?? 'none', windows: () => null,
  });
}
