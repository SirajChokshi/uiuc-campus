import type { XZ } from '../../../core/data.ts';
import { Edge, M, circle, mat, offset, rect, sides, shade, tint, type Door, type Side, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const brick = mat('brick', 0x8c4c3a);
const brickDk = mat('brick', 0x6a382a);
const roof = mat('slate', 0x57392e, { r: 0.85 });
const maroon = mat('metal', 0x6a2c30, { r: 0.55, m: 0.3 });
const deck = mat('plain', 0xb3aea4);
const flatRoof = mat('concrete', 0x77736e);
const white = mat('plain', 0xeeede6, { r: 0.6 });
const whiteDk = mat('plain', 0xc9c5bb, { r: 0.6 });
const flood = mat('plain', 0xeeede6, { r: 0.6, glow: 0.16 });
const trim = mat('plain', 0xd6cebb);
const stone = mat('stone', 0xcdc6b6);
const conc = mat('concrete', 0xaaa599);
const apron = mat('concrete', 0xb9b2a6);
const pave = mat('pavers', 0x9a6f60);
const glass = mat('glass', 0x303c45, { r: 0.22, m: 0.3 });
const litGlass: Mat = { ...glass, glow: 1.3 };
const litCup = mat('plain', 0x2c4a63, { r: 0.3, glow: 5 });
const clockM = mat('plain', 0x86b6d2, { r: 0.4 });
const hand = mat('plain', 0x3c4650);
const gold = mat('plain', 0xa8823e, { r: 0.4, m: 0.6 });
const verd = mat('plain', 0x4f7566, { r: 0.5, m: 0.3 });
const cheek = mat('plain', 0x46382f);
const oak = mat('plain', 0x9b8466, { r: 0.6 });
const leaf = mat('plain', 0xd9d2c2, { r: 0.6 });
const lampM = mat('plain', 0xc8b898, { r: 0.3, glow: 3.2 });
const blue = mat('plain', 0x2448a0, { r: 0.5 });
const canvas = mat('plain', 0xf2f0e8);
const orange = mat('plain', 0xe8742a);
const hedge = mat('foliage', 0x35553a);
const soffit = mat('plain', 0xb9b2a2);
const farWin: Mat = { s: 'facade', c: 0x4b5158, r: 0.3, m: 0.3, glow: 0.7 };

const XN = -2.25, ZN = -256, ZNB = -233.5, EN = 14.2;
const XS = -0.4, ZS = -165.4, ZSB = -186.8, ES = 14.6;
const RN = (ZN + ZNB) / 2, RS = -176, OV = 0.65;
const LOW = 5.2, HIGH = 7.4;

const NORTH: XZ[] = [[-45.8, -262.9], [-28.5, -262.9], [-28.5, ZN], [24, ZN], [24, -263.9], [41.8, -263.9], [41.8, -227.3], [24, -227.3],
  [24, ZNB], [-28.5, ZNB], [-28.5, -225.3], [-45.8, -225.3], [-45.8, -240.2], [-50.7, -240.2], [-50.7, -248.1], [-45.8, -248.1]];
const SOUTH: XZ[] = [[-44.7, -194.6], [-26.5, -194.6], [-26.5, ZSB], [25.7, ZSB], [25.7, ZS], [-26.5, ZS], [-26.5, -158], [-44.7, -158]];

function run(x0: number, z0: number, x1: number, z1: number, nx: number, nz: number): Edge {
  const e = new Edge([x0, z0], [x1, z1]);
  return e.nx * nx + e.nz * nz > 0 ? e : new Edge([x1, z1], [x0, z0]);
}
const spread = (n: number, pitch: number, c = 0) => Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * pitch);
const quadBays = [-21.8, -18.2, -14.6, -9.1, -5.46, -1.82, 1.82, 5.46, 9.1, 14.6, 18.2, 21.8].map((d) => XS + d);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

interface Walls {
  us: number[];
  base?: number;
  rows?: (u: number, i: number) => string;
  dormer?: (u: number, i: number) => boolean;
  dormers?: number[];
  slope?: number;
  plinth?: boolean;
}

export default {
  key: 'illini_union',
  name: 'Illini Union',
  ref: [-51.1, -264.3, 42.1, -157.6],
  match: /^(the )?illini union( building)?$/,
  height: 20,
  ownCollision: true,
  view: [0, -1],
  doors: [{ at: [XN, -261.3], main: true }, { at: [XS - 18.2, -165.1] }, { at: [XS + 18.2, -165.1] }, { at: [-28, -220.4] }, { at: [-28, -199.4] }],
  doorStyle: { w: 2, h: 3.6, arch: true, trim: white, leaf: white, lamps: true },
  build(k, s) {
    const ground = (x: number, z: number) => clamp(s.ground(x, z) || 0, -4, 4);
    const gS = Math.max(...[-22, -14, -6, 0, 6, 14, 22].flatMap((d) => [1, 4, 7].map((o) => ground(XS + d, ZS + o))));
    const fS = clamp(gS + 0.45, 0.5, 2.2), dyS = clamp(fS - 0.5, 0.5, 1.2), lift = (eave: number) => (eave === ES ? dyS : 0);

    const pane = (lit: number, x: number, y: number): Mat => {
      const p = k.world([x, y, 0]);
      const h = Math.abs(Math.sin(p[0] * 12.9898 + p[1] * 37.719 + p[2] * 78.233) * 43758.5453) % 1;
      return { ...glass, c: shade(glass.c, 0.85 + ((h * 7.31) % 1) * 0.35), glow: h < lit ? 0.5 + ((h * 13.7) % 1) * 0.4 : 0 };
    };
    const disc = (m: Mat, cx: number, cy: number, r: number, z: number, n = 16, sy = 1) =>
      k.poly(m, Array.from({ length: n }, (_, i): V3 => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r * sy, z]));
    const hoop = (m: Mat, cx: number, cy: number, r0: number, r1: number, z: number, n = 16, a0 = 0, a1 = Math.PI * 2, two = false) => {
      for (let i = 0; i < n; i++) {
        const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
        const at = (t: number, r: number): V3 => [cx + Math.cos(t) * r, cy + Math.sin(t) * r, z];
        if (two) k.quad2(m, at(a, r0), at(a, r1), at(b, r1), at(b, r0)); else k.quad(m, at(a, r0), at(a, r1), at(b, r1), at(b, r0));
      }
    };
    const bar = (m: Mat, x0: number, y0: number, x1: number, y1: number, t: number, z: number, two = false) => {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, ox = (-(y1 - y0) / l) * t, oy = ((x1 - x0) / l) * t;
      const a: V3 = [x0 - ox, y0 - oy, z], b: V3 = [x1 - ox, y1 - oy, z], c: V3 = [x1 + ox, y1 + oy, z], d: V3 = [x0 + ox, y0 + oy, z];
      if (two) k.quad2(m, a, b, c, d); else k.quad(m, a, b, c, d);
    };
    const lights = (x0: number, y0: number, x1: number, y1: number, c: number, r: number, z: number) => {
      const cols = k.hi ? c : Math.min(c, 2), rows = k.hi ? r : 2;
      for (let i = 1; i < cols; i++) { const x = x0 + ((x1 - x0) * i) / cols; const t = k.hi ? 0.03 : 0.045; k.panel(white, x - t, y0, x + t, y1, z); }
      for (let i = 1; i < rows; i++) {
        const y = y0 + ((y1 - y0) * i) / rows, t = i * 2 === rows ? 0.055 : 0.028;
        k.panel(white, x0, y - t, x1, y + t, z + 0.004);
      }
    };
    const casing = (x0: number, y0: number, x1: number, y1: number, f: number, z: number) => {
      const d = z + 0.15;
      k.panel(white, x0 - f, y0, x0 + 0.04, y1 + f, d); k.panel(white, x1 - 0.04, y0, x1 + f, y1 + f, d);
      k.panel(white, x0 + 0.04, y1 - 0.04, x1 - 0.04, y1 + f, d);
      const side = (x: number, dir: number, top: number) => k.polyTo(whiteDk, [[x, y0, z], [x, y0, d], [x, top, d], [x, top, z]], [dir, 0, 0]);
      side(x0 + 0.04, 1, y1 - 0.04); side(x1 - 0.04, -1, y1 - 0.04); side(x0 - f, -1, y1 + f); side(x1 + f, 1, y1 + f);
      k.quad(whiteDk, [x0, y1 - 0.04, z], [x1, y1 - 0.04, z], [x1, y1 - 0.04, d], [x0, y1 - 0.04, d]);
      k.box(trim, x0 - f - 0.08, y0 - 0.14, z, x1 + f + 0.08, y0 + 0.04, z + 0.24, 'n');
    };
    const sash = (cx: number, y: number, w: number, h: number, lit = 0.4, z = 0) => {
      if (k.lo) return;
      const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, f = 0.16, g = pane(lit, cx, y);
      if (k.hi) {
        k.panel(g, x0, y, x1, y1, z + 0.04);
        lights(x0, y, x1, y1, 4, h > 2.3 ? 6 : 4, z + 0.07);
        casing(x0, y, x1, y1, f, z);
      } else {
        k.panel(white, x0 - f, y - 0.1, x1 + f, y1 + f, z + 0.04);
        k.panel(g, x0 + 0.04, y + 0.05, x1 - 0.04, y1 - 0.03, z + 0.08);
        lights(x0 + 0.04, y + 0.05, x1 - 0.04, y1 - 0.03, 2, 2, z + 0.12);
      }
    };
    const key = (cx: number, y0: number, y1: number) => {
      if (k.lo) return;
      k.quad(trim, [cx - 0.13, y0, 0.09], [cx + 0.13, y0, 0.09], [cx + 0.2, y1, 0.09], [cx - 0.2, y1, 0.09]);
    };
    const arched = (cx: number, y: number, w: number, h: number, lit = 0.6) => {
      if (k.lo) return;
      const r = w / 2, ys = y + h - r, g = pane(lit, cx, y);
      k.archPanel(white, cx, y - 0.1, w + 0.4, h + 0.3, 0.04);
      k.archPanel(g, cx, y + 0.05, w - 0.08, h - 0.1, 0.08, r - 0.04);
      lights(cx - r + 0.04, y + 0.05, cx + r - 0.04, ys, 3, h > 2.5 ? 6 : 4, 0.12);
      if (k.hi) {
        k.panel(white, cx - r, ys - 0.04, cx + r, ys + 0.04, 0.125);
        k.panel(white, cx - 0.03, ys, cx + 0.03, y + h - 0.06, 0.12);
        k.panel(white, cx - r * 0.8, ys + r * 0.5, cx + r * 0.8, ys + r * 0.5 + 0.06, 0.125);
        k.box(trim, cx - r - 0.25, y - 0.2, 0, cx + r + 0.25, y, 0.24, 'n');
      }
    };
    const oculus = (cx: number, cy: number) => {
      if (k.lo) return;
      const n = k.pick(16, 8, 6);
      disc(white, cx, cy, 0.9, 0.05, n); disc(glass, cx, cy, 0.64, 0.09, n);
      k.panel(white, cx - 0.04, cy - 0.64, cx + 0.04, cy + 0.64, 0.13); k.panel(white, cx - 0.64, cy - 0.04, cx + 0.64, cy + 0.04, 0.135);
      if (k.hi) for (let i = 0; i < 4; i++) k.at(cx, cy, 0, 0, () => k.rotZ((i * Math.PI) / 2, () =>
        k.quad(trim, [-0.13, 0.7, 0.1], [0.13, 0.7, 0.1], [0.19, 1.18, 0.1], [-0.19, 1.18, 0.1])));
    };
    const dormer = (cx: number, eave: number, slope: number) => {
      const z = -0.9, w = 1.05, y0 = eave + (0.9 + OV) * slope - 0.55, y1 = y0 + 2.1, yr = y1 + 0.75, zb = z - 2.6 / slope;
      if (k.lo) { k.poly(white, [[cx - 0.8, y0, z + 0.1], [cx + 0.8, y0, z + 0.1], [cx + 0.8, y1, z + 0.1], [cx, yr, z + 0.1], [cx - 0.8, y1, z + 0.1]]); return; }
      k.box(cheek, cx - w, y0 - 0.4, zb, cx + w, y1, z, 'nsbt');
      k.poly(white, [[cx - w, y0 - 0.4, z], [cx + w, y0 - 0.4, z], [cx + w, y1, z], [cx, yr, z], [cx - w, y1, z]]);
      const o = w + 0.2, zf = z + 0.18;
      k.quad(roof, [cx + o, y1 - 0.12, zf], [cx + o, y1 - 0.12, zb], [cx, yr + 0.06, zb], [cx, yr + 0.06, zf]);
      k.quad(roof, [cx - o, y1 - 0.12, zb], [cx - o, y1 - 0.12, zf], [cx, yr + 0.06, zf], [cx, yr + 0.06, zb]);
      const g = pane(0.15, cx, y0);
      if (k.hi) {
        const pts: V3[] = [[cx - 0.52, y0 + 0.45, z + 0.04], [cx + 0.52, y0 + 0.45, z + 0.04]];
        for (let i = 0; i <= 6; i++) pts.push([cx + Math.cos((i / 6) * Math.PI) * 0.52, y1 - 0.35 + Math.sin((i / 6) * Math.PI) * 0.52, z + 0.04]);
        k.poly(g, pts);
        lights(cx - 0.52, y0 + 0.45, cx + 0.52, y1 - 0.35, 3, 4, z + 0.07);
        k.panel(white, cx - 0.52, y1 - 0.38, cx + 0.52, y1 - 0.32, z + 0.075);
        bar(white, cx - 0.45, y1 - 0.1, cx + 0.45, y1 - 0.1, 0.03, z + 0.07);
        k.panel(white, cx - 0.03, y1 - 0.35, cx + 0.03, y1 + 0.17, z + 0.07);
        for (const sg of [-1, 1]) k.box(whiteDk, cx + sg * 0.82 - 0.13, y0, z, cx + sg * 0.82 + 0.13, y1 - 0.1, z + 0.1, 'nbt');
        k.quad(white, [cx + o, y1 - 0.3, zf], [cx + o, y1 - 0.12, zf], [cx, yr + 0.06, zf], [cx, yr - 0.14, zf]);
        k.quad(white, [cx - o, y1 - 0.12, zf], [cx - o, y1 - 0.3, zf], [cx, yr - 0.14, zf], [cx, yr + 0.06, zf]);
        for (const sg of [-1, 1]) k.polyTo(soffit, [[cx + sg * o, y1 - 0.3, zf], [cx + sg * o, y1 - 0.3, zb], [cx + sg * w, y1 - 0.2, zb], [cx + sg * w, y1 - 0.2, zf]], [0, -1, 0]);
      } else {
        k.poly(g, [[cx - 0.5, y0 + 0.45, z + 0.05], [cx + 0.5, y0 + 0.45, z + 0.05], [cx + 0.5, y1 - 0.3, z + 0.05], [cx, y1 + 0.15, z + 0.05], [cx - 0.5, y1 - 0.3, z + 0.05]]);
      }
    };

    const exposed: Edge[] = [];
    const pending: (() => void)[] = [];
    const wallBays = new Map<Edge, number[]>();
    const wall = (e: Edge, eave: number, o: Walls) => {
      const base = o.base ?? 0, dy = lift(eave), slope = o.slope ?? 0.78;
      if (!base) { exposed.push(e); wallBays.set(e, o.us); }
      const pitch = o.slope ?? 0.78;
      pending.push(() => k.on(e, () => {
        const us = o.us.slice().sort((a, b) => a - b);
        const rowsOf = (u: number, i: number) => (o.rows?.(u, i) ?? 'rrr').split('');
        if (k.hi) for (let x = 0.3; x < e.len - 0.3; x += 0.9) k.box(whiteDk, x, eave - 0.62, 0.2, x + 0.24, eave - 0.4, 0.5, 'nt');
        if (!base) {
          if (o.plinth !== false) {
            let a = 0;
            for (const d of [...e.doors].sort((p, q) => p.u - q.u)) {
              if (d.u - 1.25 > a) k.relief(stone, a, -3, d.u - 1.25, 0.7 + dy, 0.12);
              a = d.u + 1.25;
            }
            k.relief(stone, a, -3, e.len, 0.7 + dy, 0.12);
          }
          if (k.hi && e.len > 12) for (const x of [0.55, e.len - 0.55]) if (e.clear(x, 0.3, 1.5)) {
            k.box(whiteDk, x - 0.07, -3, 0.1, x + 0.07, eave - 1.4, 0.24, 'nbt');
            k.box(whiteDk, x - 0.18, eave - 1.5, 0, x + 0.18, eave - 1.05, 0.3, 'nt');
          }
        }
        (o.dormers ?? us.filter(o.dormer ?? (() => true))).forEach((u) => dormer(u, eave, slope));
        if (k.lo) {
          const f0 = base > 0.5 ? 1 : 0;
          const from = (i: number) => (rowsOf(us[i], i)[0] === '-' ? Math.max(f0, 1) : f0);
          let i = 0;
          while (i < us.length) {
            let j = i;
            const f = from(i), p = us[i + 1] - us[i] || 3.8;
            if (p < 5) while (j + 1 < us.length && Math.abs(us[j + 1] - us[j] - p) < 0.3 && from(j + 1) === f) j++;
            const q = j > i ? p : 3.8, c = j - i + 1;
            k.panel(farWin, us[i] - q / 2, dy + f * 4.55, us[j] + q / 2, dy + 13.65, 0.1, [[0, f], [c, f], [c, 3], [0, 3]]);
            i = j + 1;
          }
          return;
        }
        const belt = 4.55 + dy;
        us.forEach((u, i) => rowsOf(u, i).forEach((c, f) => {
          const up2 = dy - 0.6 * Math.max(0, dy - 0.4), y = [1.05 + dy, 5.85 + up2, 10.45 + up2][f], h = [3.0, 2.9, 1.9][f];
          const over = e.doors.some((d) => Math.abs(d.u - u) < 2.2 && ground(...e.at(d.u, 1.5)) > y - 3);
          if (c === '-' || y < base - 0.2) return;
          if ((f === 0 && !e.clear(u, 1.6, 1.5)) || (f === 1 && over)) return;
          const top = f === 0 ? belt : eave - 1.05;
          if (c === 't') { arched(u, y - 0.45, 2.1, eave - 1.6 - (y - 0.45), 0.5); k.relief(white, u - 1.15, belt + 0.45, u + 1.15, y - 0.1, 0.08); }
          else if (c === 'o') oculus(u, y + 1);
          else if (c === 'a') { arched(u, y, 1.7, 3.1, 0.8); key(u, y + 3.25, belt); }
          else {
            if (c === 'f') sash(u, belt + 1.2, 1.6, y + h - belt - 1.2, 0.4); else sash(u, y, f === 2 ? 1.4 : 1.5, h, f === 0 ? 0.45 : 0.28);
            if (f !== 1 && top - (y + h) > 0.25) key(u, y + h + 0.12, top);
          }
        }));
      }));
    };

    const shell = (r: XZ[], eave: number) => {
      const dy = lift(eave);
      k.prism(brick, r, -3, eave - 0.05, null);
      k.solidPrism(r, -3, eave + 5);
      k.band(trim, r, 4.55 + dy, 5.0 + dy, 0.12);
      if (k.lo) {
        k.prism(white, offset(r, OV), eave - 1.0, eave, null);
        k.cap(soffit, offset(r, OV), eave - 1.0, true);
        return;
      }
      k.band(white, r, eave - 1.05, eave - 0.4, 0.2);
      k.band(white, r, eave - 0.4, eave, OV);
    };

    const hipped = (x0: number, z0: number, x1: number, z1: number, y: number, h: number, ins: [number, number, number, number], top: Mat = deck, end: Mat = brick) => {
      const [w, n, e, so] = ins, Y = y + h;
      const A: V3 = [x0, y, z1], B: V3 = [x1, y, z1], C: V3 = [x1, y, z0], D: V3 = [x0, y, z0];
      const a: V3 = [x0 + w, Y, z1 - so], b: V3 = [x1 - e, Y, z1 - so], c: V3 = [x1 - e, Y, z0 + n], d: V3 = [x0 + w, Y, z0 + n];
      const faceOf = (i: number, P: V3, Q: V3, q: V3, p: V3) => {
        const m = i === 0 ? end : roof;
        if (Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.01) k.poly(m, [P, Q, q]); else k.quad(m, P, Q, q, p);
      };
      faceOf(so, A, B, b, a); faceOf(e, B, C, c, b); faceOf(n, C, D, d, c); faceOf(w, D, A, a, d);
      k.quad(top, a, b, c, d);
    };
    const all4 = (i: number): [number, number, number, number] => [i, i, i, i];

    shell(NORTH, EN);
    const tN = RN - (ZN - OV), sN = 9.4 / tN, dN = 5.5 / sN;
    hipped(-45.8 - OV, -262.9 - OV, -28.5 + OV, -225.3 + OV, EN, 7.3, all4((17.3 + 2 * OV) / 2), roof);
    hipped(24 - OV, -263.9 - OV, 41.8 + OV, -227.3 + OV, EN, 7.3, all4((17.8 + 2 * OV) / 2), roof);
    hipped(-40, ZN - OV, 35, ZNB + OV, EN, 5.5, [0, dN, 0, dN], deck, roof);
    hipped(XN - 14.6 - tN * 0.85, ZN - OV + 0.03, XN + 14.6 + tN * 0.85, ZNB + OV - 0.03, EN, 9.4, [tN * 0.85, tN - 0.03, tN * 0.85, tN - 0.03], roof);
    hipped(-50.7 - OV, -248.1 - OV, -42, -240.2 + OV, EN, 3.5, [(7.9 + 2 * OV) / 2, (7.9 + 2 * OV) / 2, 0, (7.9 + 2 * OV) / 2], roof, roof);

    const front = run(-28.5, ZN, 24, ZN, 0, -1), fc = front.u(XN, ZN);
    const flank = [10.6, 14.7, 18.8, 22.9];
    const fUs = [...[-1, 1].flatMap((g) => flank.map((d) => fc + g * d))];
    wall(front, EN, { us: fUs, slope: sN });
    const back = run(-28.5, ZNB, 24, ZNB, 0, 1);
    wall(back, EN, { base: LOW, slope: sN, us: [...flank.flatMap((d) => [26.25 - d, 26.25 + d]), ...spread(4, 4.3, 26.25)] });
    wall(run(-45.8, -262.9, -28.5, -262.9, 0, -1), EN, { us: spread(3, 4.4, 8.65), rows: (_, i) => (i === 0 ? 'rro' : 'rrr') });
    wall(run(24, -263.9, 41.8, -263.9, 0, -1), EN, { us: spread(3, 4.6, 8.9), rows: () => 'rt-' });
    wall(run(-45.8, -225.3, -28.5, -225.3, 0, 1), EN, { us: spread(4, 3.6, 8.65), rows: (_, i) => (i % 3 === 0 ? 'rro' : 'rrr'), dormer: (_, i) => i % 3 !== 0 });
    wall(run(24, -227.3, 41.8, -227.3, 0, 1), EN, { us: spread(3, 4.6, 8.9) });
    const east = run(41.8, -263.9, 41.8, -227.3, 1, 0);
    wall(east, EN, { us: spread(8, 4.1, east.len / 2), dormer: (_, i) => i > 0 && i < 7 && i !== 4 });
    wall(run(-45.8, -262.9, -45.8, -248.1, -1, 0), EN, { us: spread(3, 4.2, 7.4), dormer: (_, i) => i > 0 });
    wall(run(-45.8, -240.2, -45.8, -225.3, -1, 0), EN, { us: spread(3, 4.2, 7.45), dormer: (_, i) => i < 2 });
    wall(run(-50.7, -248.1, -50.7, -240.2, -1, 0), EN, { us: spread(2, 3.4, 3.95) });
    wall(run(-28.5, -262.9, -28.5, ZN, 1, 0), EN, { us: [3.4], dormer: () => false });
    wall(run(24, -263.9, 24, ZN, -1, 0), EN, { us: [3.9], dormer: () => false, rows: () => 'rt-' });

    shell(SOUTH, ES);
    const tS = ZS + OV - RS, sS = 10.2 / tS, dS = 6.2 / sS;
    const sw = (18.2 + 2 * OV) / 2;
    hipped(-44.7 - OV, -194.6 - OV, -26.5 + OV, -158 + OV, ES, 7.5, all4(sw), roof);
    const bx = ZSB + 2.9;
    hipped(-36, bx, 25.7, ZS + OV, ES, 6.2, [0, 0, 0, dS]);
    hipped(-36, ZSB - OV, 25.7, bx, ES, 2.7, [0, bx - ZSB + OV, 0, 0]);
    const gz = ZS + OV - dS;
    k.beam(white, [25.75, ES, ZS + 0.3], [25.75, ES + 6.2 - 0.3, gz], 0.3, 0.4);
    k.beam(white, [25.75, ES + 0.4, ZSB], [25.75, ES + 2.7, bx], 0.3, 0.4);
    k.box(trim, 25.2, ES + 6.1, bx - 0.1, 25.85, ES + 6.4, gz, 'b');
    k.face(25.7, (bx + gz) / 2 + 0.5, 1, 0, () => { oculus(0, ES + 3.2); });
    if (k.mid) for (const g of [-1, 1]) k.cbox(brick, XS + g * 11.85, ES + 2, bx - 0.3, 1.6, 4.8, 0.8);
    hipped(XS - 17 - tS * 0.8, RS - tS, XS + 17 + tS * 0.8, ZS + OV - 0.03, ES, 10.2, [tS * 0.8, tS, tS * 0.8, tS - 0.03], roof);

    const quad = run(-26.5, ZS, 25.7, ZS, 0, 1);
    wall(quad, ES, {
      us: quadBays.map((x) => quad.u(x, ZS)), slope: sS, plinth: false,
      rows: (_, i) => (i >= 3 && i <= 8 ? '-fr' : '-rr'),
    });
    const rear = run(-26.5, ZSB, 25.7, ZSB, 0, -1);
    wall(rear, ES, { base: LOW, slope: 2.7 / (bx - ZSB + OV), us: quadBays.map((x) => rear.u(x, ZSB)) });
    wall(run(25.7, ZSB, 25.7, ZS, 1, 0), ES, { us: spread(5, 3.8, 10.7), dormers: [] });
    wall(run(-44.7, -194.6, -27.6, -194.6, 0, -1), ES, { us: spread(4, 3.5, 8.9), dormers: spread(3, 3.8, 8.9) });
    wall(run(-44.7, -158, -26.5, -158, 0, 1), ES, { us: spread(4, 3.6, 9.1), dormers: spread(3, 3.8, 9.1) });
    wall(run(-44.7, -194.6, -44.7, -158, -1, 0), ES, { us: spread(9, 3.6, 18.3), dormer: (_, i) => [1, 2, 4, 6, 7].includes(i) });
    const spur = run(-26.5, ZS, -26.5, -158, 1, 0);
    wall(spur, ES, { us: [3.7], dormers: [], plinth: false });

    const stacks: [number, number, number, number][] = [
      [XN - 12, -249.7, 25.8, 0], [XN + 12, -249.7, 25.8, 0], [XN - 12, -240.2, 25.8, 0], [XN + 12, -240.2, 25.8, 0],
      [-41.6, -251.2, 23.6, 1], [-41.6, -236.8, 23.6, 1],
      [XS - 11.85, -171, 26.6, 0], [XS + 11.85, -171, 26.6, 0], [-40.2, -183.2, 24.6, 1], [-40.2, -168.1, 24.6, 1],
    ];
    for (const [x, z, top, turn] of stacks) k.at(x, 0, z, turn ? Math.PI / 2 : 0, () => {
      const mid = top - 4.2;
      if (k.lo) { k.cbox(brick, 0, 15, 0, 1.8, top - 15.5, 2.7, 'bt'); k.cbox(trim, 0, top - 0.5, 0, 2, 0.5, 2.9); return; }
      k.cbox(brick, 0, 14, 0, 1.9, mid - 14, 2.8);
      k.cbox(brick, 0, mid, 0, 1.6, 3.7, 2.4);
      k.cbox(trim, 0, top - 0.7, 0, 1.9, 0.35, 2.7, '');
      k.cbox(conc, 0, top - 0.35, 0, 1.4, 0.35, 2.1);
      k.cbox(trim, 0, mid - 0.15, 0, 2.1, 0.3, 3.0, '');
      if (k.hi) for (const g of [-1, 1]) k.face(0, g * 1.4, 0, g, () => k.archPanel(brickDk, 0, mid - 3.4, 0.55, 2.8, 0.04));
    });

    const CH = 0.56;
    const ring8 = (h: number, y: number, x: number, z: number): V3[] => {
      const t = h * CH, c: P2[] = [[t, h], [h, t], [h, -t], [t, -h], [-t, -h], [-h, -t], [-h, t], [-t, h], [t, h]];
      return c.map(([a, b]): V3 => [x + a, y, z + b]);
    };
    const tower = (m: Mat, x: number, z: number, prof: P2[]) => k.grid(m, prof.map(([h, y]) => ring8(h, y, x, z)), { flat: true });
    const each4 = (x: number, z: number, h: number, fn: (e: Side) => void) => {
      for (const [e, a, b] of [['S', 0, 1], ['E', 1, 0], ['N', 0, -1], ['W', -1, 0]] as [Side, number, number][]) k.face(x + a * h, z + b * h, a, b, () => fn(e));
    };
    const clock = (cy: number, r: number) => {
      const n = k.pick(20, 8, 6);
      if (k.hi) disc(whiteDk, 0, cy, r * 1.16, 0.04, n);
      disc(clockM, 0, cy, r, 0.08, n);
      if (k.lo) return;
      bar(hand, 0, cy, -0.45 * r, cy + 0.55 * r, 0.04, 0.12); bar(hand, 0, cy, 0.5 * r, cy - 0.15 * r, 0.05, 0.125);
      if (k.hi) for (let i = 0; i < 12; i++) {
        const c = Math.cos(i * 0.5236), d = Math.sin(i * 0.5236);
        bar(hand, c * r * 0.74, cy + d * r * 0.74, c * r * 0.9, cy + d * r * 0.9, 0.03, 0.12);
      }
    };
    const bellRoof = (x: number, z: number, y: number, r: number, h: number) => {
      const prof: P2[] = [[1, 0], [0.87, 0.09], [0.75, 0.25], [0.65, 0.5], [0.58, 0.75], [0.47, 0.93], [0.2, 1]];
      tower(roof, x, z, (k.hi ? prof : k.mid ? [prof[0], prof[2], prof[3], prof[5], prof[6]] : [prof[0], prof[2], prof[5], [0.01, 1]]).map(([a, b]): P2 => [a * r, y + b * h]));
      const v = y + h;
      if (k.lo) return k.cbox(verd, x, v - 0.2, z, 0.15, 3.5, 0.15, 'bt');
      if (k.hi) k.ball(verd, x, v + 0.25, z, 0.3, 0.3, 0.3, 10); else k.cbox(verd, x, v, z, 0.45, 0.5, 0.45, '');
      k.cbox(verd, x, v, z, 0.09, 3.35, 0.09, 'bt');
      k.quad2(verd, [x - 1.2, v + 2.2, z], [x + 1.0, v + 2.2, z], [x + 1.0, v + 2.3, z], [x - 1.2, v + 2.3, z]);
      k.quad2(verd, [x - 0.1, v + 2.0, z + 0.02], [x + 1.2, v + 1.9, z + 0.02], [x + 1.0, v + 2.6, z + 0.02], [x - 0.1, v + 2.5, z + 0.02]);
      k.quad2(verd, [x - 1.25, v + 2.22, z + 0.02], [x - 0.9, v + 2.05, z + 0.02], [x - 0.9, v + 2.45, z + 0.02], [x - 1.25, v + 2.28, z + 0.02]);
    };
    {
      const x = XN, z = RN, ct = 25.9, yb = 26.45, yt = 29.5, h = 1.95;
      k.cbox(white, x, 21.5, z, 4.1, ct - 21.5, 4.1);
      k.cbox(white, x, ct, z, 4.6, 0.35, 4.6, '');
      each4(x, z, 2.05, () => clock(24.75, 0.85));
      if (k.lo) tower(mat('plain', 0xa9a59c), x, z, [[h, ct + 0.3], [h, yt + 0.6]]);
      else {
        tower(white, x, z, [[h + 0.1, ct + 0.3], [h + 0.1, yb], [0, yb]]);
        tower(white, x, z, [[0, yt - 0.2], [h + 0.08, yt - 0.2], [h + 0.08, yt + 0.15], [h + 0.45, yt + 0.4], [h + 0.45, yt + 0.6]]);
        const w = h * CH, a0 = h * (1 - CH) * Math.SQRT1_2;
        const bay = (half: number) => {
          const r = half * 0.82, ys = yb + 1.7, n = k.pick(8, 4, 4), top = yt - 0.1;
          for (const g of [-1, 1]) k.box(white, g * r, yb, -0.18, g * half, top, 0.04, k.hi ? 'bt' : 'nbt');
          const p = (i: number): P2 => [Math.cos((Math.PI * i) / n) * r, ys + Math.sin((Math.PI * i) / n) * r];
          for (let i = 0; i < n; i++) {
            const [ax, ay] = p(i), [bx2, by2] = p(i + 1);
            k.quad2(white, [bx2, by2, 0], [ax, ay, 0], [ax, top, 0], [bx2, top, 0]);
            if (k.hi) k.polyTo(whiteDk, [[ax, ay, 0], [bx2, by2, 0], [bx2, by2, -0.18], [ax, ay, -0.18]], [-(ax + bx2), ys - (ay + by2) / 2, 0]);
          }
          k.panel(white, -r, yb + 0.5, r, yb + 0.56, -0.1);
        };
        each4(x, z, h, () => bay(w));
        for (let i = 0; i < 4; i++) k.at(x, 0, z, Math.PI / 4 + (i * Math.PI) / 2, () => k.at(0, 0, h * (1 + CH) * Math.SQRT1_2, 0, () => bay(a0)));
        k.lathe(M.bronze, x, yb + 1.45, z, k.hi ? [[0, 0], [0.55, 0], [0.4, 0.28], [0.32, 0.75], [0.14, 0.9], [0.06, 1.6]] : [[0.55, 0], [0.3, 0.8], [0.1, 1.6]], 10);
      }
      k.solid(x - 2, 20, z - 2, x + 2, 31, z + 2);
      bellRoof(x, z, yt + 0.6, h + 0.5, 2.5);
    }
    {
      const x = XS, z = RS, ct = 27.0, yb = 27.4, yt = 31.3, h = 1.8;
      k.cbox(flood, x, 22.5, z, 3.8, ct - 22.5, 3.8);
      k.cbox(flood, x, ct, z, 4.5, 0.4, 4.5, '');
      k.solid(x - 1.9, 22, z - 1.9, x + 1.9, 34, z + 1.9);
      each4(x, z, 1.9, () => {
        clock(25.85, 0.85);
        if (k.hi) for (const g of [-1, 1]) k.relief(flood, g * 1.6, 24, g * 1.9, ct, 0.06);
      });
      tower(flood, x, z, k.lo ? [[h, yb - 0.1], [h, yt + 0.5]] : [[h + 0.08, yb - 0.05], [h + 0.08, yb + 0.35], [h, yb + 0.35], [h, yt], [h + 0.45, yt + 0.3], [h + 0.45, yt + 0.5]]);
      each4(x, z, h, () => {
        const y0 = yb + 0.8, y1 = yt - 0.5;
        k.panel(litCup, -0.6, y0, 0.6, y1, 0.05);
        if (k.lo) return;
        lights(-0.6, y0, 0.6, y1, 4, 6, 0.09);
        if (k.hi) {
          for (const g of [-1, 1]) k.relief(flood, g * 0.6, y0, g * 0.85, y1 + 0.15, 0.12);
          k.relief(flood, -0.9, y1, 0.9, y1 + 0.2, 0.16); k.relief(flood, -0.9, y0 - 0.15, 0.9, y0, 0.18);
          for (let i = -2; i <= 2; i++) k.box(whiteDk, i * 0.42 - 0.08, yt - 0.1, 0, i * 0.42 + 0.08, yt + 0.15, 0.3, 'nt');
        }
      });
      k.cbox(white, x, 23.5, z - 3.2, 1.6, 3.4, 1.6);
      k.hip(roof, x - 0.8, z - 4, x + 0.8, z - 2.4, 26.9, 1.1, 0, 0.8);
      for (const g of [-1, 1]) k.light([x + g * 3, yb + 1.5, z + 4], 0xdfe8ff, 1.4, 14);
      bellRoof(x, z, yt + 0.5, h + 0.5, 2.9);
    }

     
    const railing = (x0: number, x1: number, y: number, z: number, pitch = 1.4) => {
      if (k.lo) return k.panel(whiteDk, x0, y + 0.5, x1, y + 0.9, z);
      k.box(white, x0, y + 0.88, z - 0.07, x1, y + 0.97, z + 0.07, k.hi ? 'we' : 'nweb');
      if (k.hi) k.box(white, x0, y + 0.08, z - 0.05, x1, y + 0.15, z + 0.05, 'web'); else k.panel(white, x0, y + 0.08, x1, y + 0.15, z);
      const n = Math.max(1, Math.round((x1 - x0) / pitch)), w = (x1 - x0) / n, b0 = y + 0.15, b1 = y + 0.88, cy = (b0 + b1) / 2;
      for (let i = 0; i < n; i++) {
        const a = x0 + i * w, c = a + w / 2, odd = (i - (n >> 1)) % 2 !== 0;
        if (!k.hi) {
          bar(white, a, y, a, b1, 0.06, z);
          for (const g of [-1, 1]) { bar(white, c, b0, c + (g * w) / 2, cy, 0.03, z); bar(white, c + (g * w) / 2, cy, c, b1, 0.03, z); }
          continue;
        }
        k.box(white, a - 0.05, y, z - 0.05, a + 0.05, b1, z + 0.05, 'bt');
        const l = a + 0.05, r = a + w - 0.05;
        if (odd) {
          const m = Math.max(1, Math.round(w / 0.7)), q = (r - l) / m;
          for (let j = 0; j < m; j++) {
            const u = l + j * q;
            bar(white, u, b0, u + q, b1, 0.022, z, true); bar(white, u, b1, u + q, b0, 0.022, z + 0.005, true);
            bar(white, u + q / 2, b0, u + q, cy, 0.018, z, true); bar(white, u, cy, u + q / 2, b1, 0.018, z, true);
          }
        } else {
          hoop(white, c, cy, 0.26, 0.33, z, 10, 0, Math.PI * 2, true);
          bar(white, l, cy, r, cy, 0.02, z, true); bar(white, c, b0, c, b1, 0.02, z + 0.005, true);
          for (const g of [-1, 1]) bar(white, c + g * (0.36 + (w / 2 - 0.4) / 2), b0, c + g * (0.36 + (w / 2 - 0.4) / 2), b1, 0.025, z, true);
        }
      }
      if (k.hi) k.box(white, x1 - 0.05, y, z - 0.05, x1 + 0.05, b1, z + 0.05, 'bt');
    };
    const flight = (x0: number, x1: number, d: number, y: number, tread = 0.42, m: Mat = conc) => {
      const low = (z: number) => Math.max(-4, Math.min(k.terrain(x0, z), k.terrain((x0 + x1) / 2, z), k.terrain(x1, z)));
      let g = low(d + 1);
      g = low(d + Math.max(0, (y - g) / 0.16) * tread);
      const drop = y - g;
      if (drop < 0.08) return d;
      const n = Math.max(1, Math.round(drop / 0.16)), end = d + n * tread;
      for (let i = 1; i < n && k.mid; i++) k.box(m, x0, g - 1.5, d + (i - 1) * tread, x1, y - (drop * i) / n, d + i * tread, 'bn');
      if (k.lo || n === 1) k.quad(m, [x0, g, end], [x1, g, end], [x1, y, d], [x0, y, d]);
      k.ramp(x0, x1, d, end, y, g);
      return end;
    };
    const incline = (x0: number, x1: number, d: number, y: number, most: number, rail = true) => {
      let L = 2, g = k.terrain((x0 + x1) / 2, d + 2);
      for (let i = 0; i < 2; i++) {
        L = clamp((y - g) * 5, 1.5, most);
        g = Math.max(-4, Math.min(k.terrain(x0, d + L), k.terrain(x1, d + L)));
      }
      if (y - g < 0.08) return d;
      const e = d + L;
      k.quad(conc, [x0, g, e], [x1, g, e], [x1, y, d], [x0, y, d]);
      for (const [x, sg] of [[x0, -1], [x1, 1]]) if (rail) k.polyTo(stone, [[x, g, e], [x, y, d], [x, -3, d], [x, -3, e]], [sg, 0, 0]);
      k.ramp(x0, x1, d, e, y, g);
      if (!rail) return e;
      if (k.mid) k.beam(white, [x1 - 0.2, y + 0.9, d], [x1 - 0.2, g + 0.9, e], 0.07);
      if (k.hi) for (let i = 0; i <= 3; i++) { const t = i / 3; k.cbox(white, x1 - 0.2, y + (g - y) * t - 0.05, d + L * t, 0.06, 0.95, 0.06, 'bt'); }
      return e;
    };
    const fan = (cx: number, ys: number, r: number, z: number) => {
      k.panel(white, cx - r, ys - 0.07, cx + r, ys + 0.07, z + 0.005);
      if (!k.hi) return bar(white, cx, ys, cx, ys + r, 0.04, z);
      hoop(white, cx, ys, r * 0.58, r * 0.64, z, 8, 0, Math.PI);
      for (let i = 1; i < 7; i++) { const a = (i * Math.PI) / 7, c = Math.cos(a), d = Math.sin(a); bar(white, cx + c * r * 0.15, ys + d * r * 0.15, cx + c * r, ys + d * r, 0.022, z + 0.003); }
    };
    const lamp = (q: number) => k.at(0, 0, 0, Math.PI / 4, () => {
      k.lathe(lampM, 0, 0, 0, [[0.13 * q, 0], [0.2 * q, 0.42 * q]], 4, { flat: true });
      k.cone(M.iron, 0, 0.42 * q, 0, 0.27 * q, 0.24 * q, 4, true);
      if (!k.hi) return;
      k.lathe(M.iron, 0, -0.16 * q, 0, [[0, 0], [0.15 * q, 0.16 * q]], 4, { flat: true });
      for (let i = 0; i < 4; i++) { const c = Math.cos(i * 1.5708), d = Math.sin(i * 1.5708); k.beam(M.iron, [c * 0.13 * q, 0, d * 0.13 * q], [c * 0.2 * q, 0.42 * q, d * 0.2 * q], 0.035); }
    });
    const sconce = (cx: number, y: number) => {
      if (k.lo) return;
      k.at(cx, y, 0.36, 0, () => lamp(0.9));
      if (k.hi) { k.box(M.iron, cx - 0.09, y + 0.1, 0, cx + 0.09, y + 0.6, 0.05, 'n'); k.box(M.iron, cx - 0.025, y + 0.52, 0, cx + 0.025, y + 0.57, 0.38, 'n'); }
    };
    const cafe = (cx: number, y: number, z: number, turn: number, top: Mat | null) => {
      if (k.lo) return;
      k.at(cx, y, z, turn, () => {
        if (top) {
          const N = 8, r = 1.25, e = 2.15, pt = (i: number): V3 => [Math.cos((i / N) * 6.2832) * r, e, Math.sin((i / N) * 6.2832) * r];
          for (let i = 0; i < N; i++) { k.poly(i % 2 ? top : tint(top, 0.93), [pt(i), [0, e + 0.5, 0], pt(i + 1)]); if (k.hi) k.poly(tint(top, 0.8), [pt(i + 1), [0, e + 0.5, 0], pt(i)]); }
          if (k.hi) k.cbox(oak, 0, 0, 0, 0.06, e + 0.4, 0.06, 'bt');
        }
        k.box(blue, -0.42, 0.7, -0.42, 0.42, 0.75, 0.42, k.hi ? '' : 'nsewb');
        if (!k.hi) { k.quad2(blue, [-0.4, 0, 0], [0.4, 0, 0], [0.4, 0.7, 0], [-0.4, 0.7, 0]); return; }
        if (!top) k.cbox(blue, 0, 0, 0, 0.08, 0.7, 0.08, 'bt');
        for (let i = 0; i < 4; i++) if (i !== 3 || !top) k.at(0, 0, 0, i * Math.PI / 2, () => {
          k.quad(blue, [-0.23, 0.45, 1.05], [0.23, 0.45, 1.05], [0.23, 0.45, 0.62], [-0.23, 0.45, 0.62]);
          k.quad2(blue, [-0.23, 0.6, 1.06], [0.23, 0.6, 1.06], [0.23, 0.9, 1.1], [-0.23, 0.9, 1.1]);
          for (const g of [-0.21, 0.21]) k.quad2(blue, [g, 0, 1.08], [g, 0, 1.02], [g, 0.9, 1.06], [g, 0.9, 1.12]);
          for (const g of [-0.21, 0.21]) k.panel(blue, g - 0.025, 0, g + 0.025, 0.45, 0.66);
        });
      });
    };

    const inPortico = (d: Door) => Math.abs(d.at[0] - XN) < 9.5 && d.at[1] < ZN + 3 && d.at[1] > -268;
    const gate = s.doors.find(inPortico);
    for (const d of s.doors) {
      if (inPortico(d)) d.done = true;
      else if (gate && d.name && d.name === gate.name && d.at[1] < ZN) {
        d.done = true;
        if (d.main) { d.main = false; gate.main = true; }
      }
    }
    const gN = Math.max(ground(-8, -258), ground(XN, -258), ground(4, -258), ground(XN, -261));
    const fN = clamp(Math.max(0.15, gN + 0.15), -1, 1.3);
    k.face(XN, ZN, 0, -1, () => {
      const D = 5.0, W = 7.4, colTop = Math.max(4.45, fN + 3.6), top = colTop + 0.9, bays = [-4.3, 0, 4.3], pairs = [-6.45, -2.15, 2.15, 6.45];
      k.box(brick, -W, -3, 0, W, EN - 1.0, 0.3, 'bn');
      k.box(stone, -W - 0.2, -3, 0, W + 0.2, fN, D + 0.2, 'bn', pave);
      k.solid(-W - 0.2, -3, 0, W + 0.2, fN, D + 0.2);
      if (fN - gN < 0.45) incline(-W - 0.2, W + 0.2, D + 0.2, fN, 1.5, false);
      else flight(-W, W, D + 0.2, fN);
      for (const g of [-1, 1]) k.at(g * (W + 0.2), 0, (D + 0.2) / 2, (g * Math.PI) / 2, () => flight(-(D + 0.2) / 2, (D + 0.2) / 2, 0, fN));
      k.box(white, -W, colTop, 0, W, top, D, 'n', cheek);
      k.solid(-W, colTop, 0, W, top, D);
      if (k.mid) {
        k.box(white, -W - 0.25, top - 0.28, 0, W + 0.25, top - 0.04, D + 0.25, 'n');
        for (const c of pairs) {
          k.box(white, c - 0.6, colTop - 0.2, 0.3, c + 0.6, colTop, D - 0.2, 'nt');
          if (k.hi) for (const g of [-0.48, 0.48]) k.relief(white, c + g - 0.3, fN, c + g + 0.3, colTop, 0.22, 0.3);
        }
        for (const g of [-1, 1]) k.column(white, g * 6.93, fN, 2.5, 0.3, colTop - fN, k.hi ? 'doric' : 'plain');
      }
      for (const g of [-1, 1]) k.solid(g * 6.93 - 0.3, fN, 2.2, g * 6.93 + 0.3, colTop, 2.8);
      for (const c of pairs) {
        k.solid(c - 0.78, fN, D - 0.8, c + 0.78, colTop, D - 0.2);
        for (const g of [-0.48, 0.48]) k.column(white, c + g, fN, D - 0.5, 0.3, colTop - fN, k.hi ? 'doric' : 'plain');
      }
      railing(-W + 0.1, W - 0.1, top, D - 0.15, 1.46);
      if (k.mid) for (const g of [-1, 1]) k.at(g * (W - 0.15), 0, 2.6, (g * Math.PI) / 2, () => railing(-2.25, 2.25, top, 0));

      k.at(0, 0, 0.3, 0, () => {
        for (const c of bays) {
          const r = 1.15, ys = Math.min(fN + 2.6, colTop - 1.4), g: Mat = { ...glass, glow: 0.8 };
          k.archPanel(white, c, fN, 2.7, ys - fN + 1.35, 0.05);
          k.archPanel(g, c, fN, r * 2, ys - fN + r, 0.1);
          k.light([c, colTop - 0.8, 2.2], 0xffc98a, 1.2, 12);
          if (k.lo) continue;
          k.panel(white, c - 0.78, fN, c + 0.78, ys, 0.14);
          const gy0 = ys - Math.min(1.5, (ys - fN) * 0.62);
          for (const q of [-1, 1]) k.panel(g, c + (q < 0 ? -0.58 : 0.14), gy0, c + (q < 0 ? -0.14 : 0.58), ys - 0.3, 0.18);
          fan(c, ys, r, 0.14);
          if (k.hi) {
            k.panel(whiteDk, c - 0.015, fN, c + 0.015, ys, 0.18);
            k.archRing(white, c, ys, r, 0.2, 0.22);
            k.relief(white, c - r - 0.2, fN, c - r, ys, 0.22); k.relief(white, c + r, fN, c + r + 0.2, ys, 0.22);
            for (const q of [-1, 1]) {
              k.panel(white, c + q * 0.36 - 0.015, gy0, c + q * 0.36 + 0.015, ys - 0.3, 0.21);
              k.panel(white, c + q * 0.36 - 0.22, (gy0 + ys) / 2 - 0.165, c + q * 0.36 + 0.22, (gy0 + ys) / 2 - 0.135, 0.21);
              k.relief(gold, c + q * 0.08 - 0.02, fN + 1, c + q * 0.08 + 0.02, fN + 1.3, 0.1, 0.14);
              const a = c + q * 0.78, b = c + q * r;
              for (let y = fN + 0.3; y + 0.5 < ys; y += 0.5) { bar(white, a, y, b, y + 0.5, 0.02, 0.135); bar(white, b, y, a, y + 0.5, 0.02, 0.135); }
            }
          }
          k.at(c, colTop - 1.15, 2.2, 0, () => lamp(1.15));
          k.cbox(M.iron, c, colTop - 0.5, 2.2, 0.04, 0.5, 0.04, 'bt');
        }
      });

      k.at(0, 0, 0.3, 0, () => {
        for (const c of bays) {
          if (k.lo) { k.panel(farWin, c - 1.7, 4.55, c + 1.7, 13.65, 0.1, [[0, 1], [1, 1], [1, 3], [0, 3]]); continue; }
          sash(c, Math.max(5.8, top + 0.3), 1.5, 8.8 - Math.max(5.8, top + 0.3), 0.5); key(c, 12.47, 13.15);
          k.relief(trim, c - 0.8, 9.35, c + 0.8, 9.95, 0.06);
          sash(c, 10.45, 1.4, 1.9, 0.3);
        }
      });

      const P = 7.9, H = 4.1, pz = 0.45;
      k.poly(white, [[-P, EN, pz], [P, EN, pz], [0, EN + H, pz]]);
      k.box(white, -P - 0.2, EN - 0.4, 0, P + 0.2, EN + 0.05, pz + 0.4, 'n');
      for (const g of [-1, 1]) {
        k.polyTo(roof, [[g * (P + 0.3), EN - 0.1, pz + 0.4], [g * (P + 0.3), EN - 0.1, -0.5], [0, EN + H + 0.15, -6.5], [0, EN + H + 0.15, pz + 0.4]], [g, 1, 0]);
        if (k.mid) {
          k.beam(white, [g * (P + 0.1), EN - 0.05, pz + 0.2], [0, EN + H - 0.05, pz + 0.2], 0.45, 0.4);
          k.polyTo(soffit, [[g * (P + 0.3), EN - 0.15, pz + 0.4], [g * (P + 0.3), EN - 0.15, 0], [0, EN + H + 0.1, 0], [0, EN + H + 0.1, pz + 0.4]], [0, -1, 0]);
        }
      }
      const cy = EN + 1.55, n = k.pick(20, 10, 8);
      if (k.mid) {
        disc(whiteDk, 0, cy, 1.05, pz + 0.04, n, 1.2);
        disc(white, 0, cy, 0.75, pz + 0.08, n);
      }
      disc(glass, 0, cy, 0.55, pz + 0.12, n);
      if (k.hi) {
        hoop(white, 0, cy, 0.2, 0.26, pz + 0.16, 12);
        for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4, c = Math.cos(a) * 0.55, d = Math.sin(a) * 0.55; bar(white, -c, cy - d, c, cy + d, 0.025, pz + 0.155); }
        for (const g of [-1, 1]) { disc(white, g * 1.0, cy - 0.75, 0.25, pz + 0.08, 8); disc(whiteDk, g * 1.25, cy - 1.05, 0.2, pz + 0.05, 8); }
        k.relief(white, -0.15, cy + 1.1, 0.15, cy + 1.65, 0.1, pz);
      }
    });

    const south = s.doors.filter((d) => d.at[0] > -27.5 && d.at[0] < 27.5 && d.at[1] > ZS - 3 && d.at[1] < ZS + 6);
    for (const d of south) d.done = true;
    k.face(XS, ZS, 0, 1, () => {
      const x0 = -26.5 - XS, x1 = 25.6, D = 7.2, belt = 4.55 + dyS;

      k.box(apron, x0, -3, 0, x1, fS, D, 'bnw');
      k.solid(x0, -3, 0, x1, fS, D);
      const wA = -21.7, wB = -14.7, eA = 14.4, eB = 21;
      const gaps: [number, number][] = [[wA, wB], [eA, eB]];
      const axial = south.find((d) => Math.abs(d.at[0] - XS) < 12);
      if (axial) gaps.splice(1, 0, [axial.at[0] - XS - 2.5, axial.at[0] - XS + 2.5]);
      for (const [a, b] of gaps) if (a === eA) incline(a, b, D, fS, 4.2); else flight(a, b, D, fS, 0.45);
      const parapet = (a: number, b: number, z: number) => {
        k.solid(a, fS - 0.5, z - 0.25, b, fS + 1, z + 0.25);
        k.box(trim, a, fS, z - 0.2, b, fS + 0.25, z + 0.2, k.lo ? 'nb' : 'b');
        k.box(trim, a, fS + 0.78, z - 0.22, b, fS + 0.92, z + 0.22, k.lo ? 'nweb' : 'we');
        const n = Math.max(1, Math.round((b - a) / 3.5)), w = (b - a - 0.5) / n;
        for (let i = 0; i <= n; i++) {
          const c = a + 0.25 + i * w;
          if (k.mid || i === 0 || i === n) k.cbox(stone, c, fS, z, 0.5, 1.05, 0.5);
          if (i < n) {
            const l = c + 0.25, r = c + w - 0.25;
            if (k.hi) for (let u = l + 0.25; u < r - 0.1; u += 0.5) k.cbox(trim, u, fS + 0.25, z, 0.12, 0.53, 0.18, 'bt');
            else if (k.mid) for (let u = l + 0.3; u < r - 0.2; u += 0.75) bar(trim, u, fS + 0.3, u, fS + 0.78, 0.07, z + 0.1, true);
          }
        }
      };
      let at = x0;
      for (const [a, b] of gaps) { parapet(at, a, D - 0.25); at = b; }
      parapet(at, x1, D - 0.25);
      k.at(x1 - 0.25, 0, D - 0.5, Math.PI / 2, () => parapet(0, D - 0.5, 0));
      const arches = quadBays.map((x) => x - XS).filter((x) => Math.abs(x) > 12);
      k.relief(stone, x0, fS, x1, fS + 0.5, 0.08);

      arches.forEach((c, i) => {
        const door = i % 3 === 1, r = door ? 1.08 : 1.0, h = Math.min(3.9, belt - 0.55 - fS), ys = fS + h - r;
        const g: Mat = { ...glass, glow: door ? 1.4 : 1.15 }, t = door ? 0.3 : 0.16;
        k.light([c, fS + 2, 1.6], 0xffc98a, door ? 1.2 : 0.6, door ? 14 : 9);
        if (k.lo) { k.archPanel(white, c, fS, r * 2 + 0.4, h + 0.2, 0.1); k.archPanel(g, c, fS + 0.2, r * 2 - 0.1, h - 0.3, 0.2, r - 0.05); return; }
        k.archPanel(g, c, fS, r * 2, h, 0.12);
        if (k.hi) {
          k.archRing(white, c, ys, r, t, 0.32);
          for (const q of [-1, 1]) k.box(white, c + q * r, fS, 0, c + q * (r + t), ys, 0.32, 'nbt');
          k.box(trim, c - 0.16, fS + h + t - 0.08, 0, c + 0.16, belt, 0.2, 'nb');
        } else {
          hoop(white, c, ys, r, r + t, 0.16, 6, 0, Math.PI);
          for (const q of [-1, 1]) k.panel(white, c + q * (r + t / 2) - t / 2, fS, c + q * (r + t / 2) + t / 2, ys, 0.16);
          key(c, fS + h + t - 0.05, belt);
        }
        fan(c, ys, r, 0.17);
        k.panel(leaf, c - 0.07, fS, c + 0.07, ys, 0.16); k.panel(leaf, c - r, fS, c + r, fS + 0.22, 0.165);
        if (k.hi) {
          for (const q of [-1, -0.5, 0.5, 1]) { const th = Math.abs(q) === 1 ? 0.06 : 0.022; k.panel(leaf, c + q * (r - 0.06) - th, fS, c + q * (r - 0.06) + th, ys, 0.16); }
          for (let j = 1; j < 6; j++) { const y = fS + 0.22 + ((ys - fS - 0.28) * j) / 6, th = j === 2 ? 0.05 : 0.02; k.panel(leaf, c - r, y - th, c + r, y + th, 0.165); }
        } else k.panel(leaf, c - r, fS + 1, c + r, fS + 1.1, 0.165);
      });
      for (const c of [-11.9, 11.9, -24.3, 24.3]) {
        sconce(c, Math.min(fS + 2.6, belt - 0.9));
        if (Math.abs(c) < 13) k.light([c, fS + 2.8, 1.2], 0xffc98a, 1, 11);
      }

      const by = belt + 0.75, bw = 10.9, bd = 1.75, bowG: Mat = { ...glass, c: 0x46515b, glow: 0.5 };
      for (const c of [-7.28, 0, 7.28]) {
        const W = 2.9, sag = 1.05, R = (W * W + sag * sag) / (2 * sag), A = Math.asin(W / R), zc = 0.2 + sag - R;
        const on = (a: number, o = 0): XZ => [c + Math.sin(a) * (R + o), Math.max(0, zc + Math.cos(a) * (R + o))];
        const n = k.pick(8, 6, 3), y0 = fS + 0.45, y1 = by - 0.85, y2 = by - 0.42;
        const arc = (o: number, y: number) => Array.from({ length: n + 1 }, (_, i): V3 => { const [x, z] = on(-A + (2 * A * i) / n, o); return [x, y, z]; });
        const skin = (m: Mat, o: number, lo: number, hi: number) => k.grid(m, [arc(o, lo), arc(o, hi)]);
        const outline = (o: number): XZ[] => [[c - W - o, 0], ...arc(o, 0).map((p): XZ => [p[0], p[2]]), [c + W + o, 0]];
        k.solidPrism(rect(c - W, 0, c + W, 0.2 + sag - 0.15), fS - 0.2, by);
        skin(white, 0.08, fS, y0); skin(bowG, 0, y0, y1); skin(white, 0.1, y1, y2);
        for (const q of [-1, 1]) k.polyTo(white, [[c + q * W, fS, 0], [c + q * W, fS, 0.3], [c + q * W, y2, 0.3], [c + q * W, y2, 0]], [q, 0, 0]);
        k.cap(cheek, outline(k.hi ? 0.25 : 0.1), y2);
        if (k.hi) { skin(white, 0.25, y2 - 0.16, y2); k.grid(whiteDk, [arc(0.1, y2 - 0.16), arc(0.25, y2 - 0.16)]); k.grid(white, [arc(0.08, y0), arc(0, y0)]); }
        if (k.lo) continue;
        const cuts = [-A, -A * 0.45, A * 0.45, A], cols = k.hi ? [4, 7, 4] : [2, 3, 2];
        for (const a of cuts) { const [x, z] = on(a, 0.04); k.at(x, 0, z, a, () => k.box(white, -0.13, y0, -0.12, 0.13, y1, 0.1, 'nbt')); }
        const strip = (a: number, t: number, lo: number, hi: number) => {
          const p = on(a - t / R, 0.05), q = on(a + t / R, 0.05);
          k.quad(white, [p[0], lo, p[1]], [q[0], lo, q[1]], [q[0], hi, q[1]], [p[0], hi, p[1]]);
        };
        cols.forEach((m, j) => { for (let i = 1; i < m; i++) strip(cuts[j] + ((cuts[j + 1] - cuts[j]) * i) / m, 0.022, y0, y1); });
        const rows = k.hi ? 7 : 3;
        for (let i = 1; i < rows; i++) {
          const y = y0 + ((y1 - y0) * i) / rows, th = i * 2 === rows + 1 || (!k.hi && i === 2) ? 0.05 : 0.025;
          k.grid(white, [arc(0.06, y - th), arc(0.06, y + th)], { flat: true });
        }
        k.light([c, fS + 2.2, 3], 0xffc98a, 0.9, 12);
      }
      k.box(trim, -bw, by, 0, bw, by + 0.25, bd, 'n');
      if (k.mid) k.box(stone, -bw - 0.1, by + 0.15, 0, bw + 0.1, by + 0.32, bd + 0.1, 'n', conc);
      const fy = by + (k.mid ? 0.32 : 0.25);
      railing(-bw + 0.1, bw - 0.1, fy, bd - 0.12, 1.8);
      if (k.mid) {
        for (const g of [-1, 1]) k.at(g * (bw - 0.1), 0, 0.84, (g * Math.PI) / 2, () => railing(-0.8, 0.8, fy, 0));
        const nC = 12;
        for (let i = 0; i <= nC; i++) {
          const x = -bw + 0.4 + ((2 * bw - 0.8) * i) / nC;
          if (!k.hi) { k.box(trim, x - 0.12, by - 0.3, 0, x + 0.12, by, bd - 0.25, 'nt'); continue; }
          k.at(x, by, 0, -Math.PI / 2, () => k.extrude(trim, [[0, -0.45], [0.35, -0.42], [0.8, -0.24], [bd - 0.2, -0.16], [bd - 0.2, 0], [0, 0]], -0.13, 0.13, [], true));
        }
      }

      for (const g of [-1, 1]) {
        const a = g * 11.6, b = g * 14, z0 = D - 1.8, z1 = D - 0.8;
        k.box(stone, a, fS, z0, b, fS + 0.5, z1);
        k.solid(a, fS - 0.2, z0, b, fS + 0.9, z1);
        if (k.mid) for (const o of [0.65, 1.75]) k.ball(hedge, a + g * o, fS + 0.65, D - 1.3, 0.7, 0.5, 0.55, 8);
      }
      const sets: [number, number, Mat | null][] = [];
      spread(5, 4.4).forEach((x, i) => sets.push([x, 5.2, i % 2 ? orange : canvas]));
      spread(4, 4.4).forEach((x, i) => sets.push([x, 2.8, i === 0 || i === 3 ? null : canvas]));
      sets.forEach(([x, z, m], i) => { if (!axial || Math.abs(x - (axial.at[0] - XS)) > 3) cafe(x, fS, z, 0.5 + i * 1.3, m); });
    });

    const infX = -27.8;
    k.prism(brick, [[-28.5, ZNB], [24, ZNB], [24, ZSB], [-26.5, ZSB], [-26.5, -194.6], [infX, -194.6], [infX, -225.3], [-28.5, -225.3]], -3, LOW, flatRoof);
    k.solid(infX, -3, ZNB, 24, LOW, -194.6); k.solid(-28.5, -3, ZNB, 24, LOW, -225.3); k.solid(-26.5, -3, -194.6, 24, LOW, ZSB);
    const up = rect(-23.8, -220.5, 21, -190.5);
    k.prism(brick, up, LOW, HIGH, flatRoof);
    if (k.mid) k.band(trim, up, HIGH - 0.2, HIGH + 0.05, 0.12);
    if (k.mid) k.box(white, -21, HIGH, -219.3, 19, HIGH + 0.7, -216.3);
    k.gable(maroon, -21, -219.3, 19, -216.3, HIGH + (k.mid ? 0.7 : 0), 1.3, 'x', white, 0);
    for (const x of [-12.3, -2.4, 6.6]) {
      const z = -227, w = 2.0, d = 2.9, y1 = 8.0;
      k.box(white, x - w, LOW, z - d, x + w, y1, z + d, 'bt');
      k.hip(maroon, x - w, z - d, x + w, z + d, y1, 1.6, 0.35);
      if (k.lo) continue;
      for (const e of Object.values(sides(x - w, z - d, x + w, z + d))) k.on(e, () => {
        if (!k.hi) return k.panel(glass, 0.5, LOW + 1.1, e.len - 0.5, y1 - 0.5, 0.05);
        const n = Math.round(e.len / 2), q = e.len / n;
        for (let i = 0; i < n; i++) { const u = q * (i + 0.5); k.panel(litGlass, u - 0.6, LOW + 1, u + 0.6, y1 - 0.4, 0.04); lights(u - 0.6, LOW + 1, u + 0.6, y1 - 0.4, 3, 3, 0.08); }
      });
    }
    const court = run(infX, -225.3, infX, -194.6, -1, 0), side = run(24, -227.3, 24, ZSB, 1, 0);

    const courtUs = spread(7, 4.2, court.len / 2), sideUs = spread(9, 4.2, side.len / 2);
    wallBays.set(court, courtUs); wallBays.set(side, sideUs);
    for (const d of s.doors) {
      if (d.done) continue;
      d.edge.doors = d.edge.doors.filter((q) => q !== d);
      let best = exposed[0], bu = 0, bd = Infinity;
      for (const e of [court, side, ...exposed]) {
        if (e.len < 4.5 || e === spur || e === quad) continue;
        const m = Math.min(1.8, e.len / 2), u = clamp(e.u(d.at[0], d.at[1]), m, e.len - m), p = e.at(u);
        const dist = Math.hypot(p[0] - d.at[0], p[1] - d.at[1]) + (1 - e.nx * d.edge.nx - e.nz * d.edge.nz) * 2;
        if (dist < bd) { bd = dist; best = e; bu = u; }
      }
      if (best === front && Math.abs(bu - fc) < 10) bu = fc + (bu < fc ? -10.6 : 10.6);
      const near = (wallBays.get(best) ?? []).find((u) => Math.abs(u - bu) < 1.6 && u > 1.7 && u < best.len - 1.7 && best.clear(u, 2, 1));
      d.edge = best; d.u = near ?? bu; best.doors.push(d);
    }
    for (const f of pending) f();

    const archway = (u: number, y: number, door: boolean) => {
      if (door) k.light([u, y + 2.8, 1.5], 0xffc98a, 1, 12);
      if (k.lo) return;
      const r = 1.15, top = Math.min(y + 4.1, LOW - 0.45), ys = Math.max(y + 2.3, top - r), g = door ? litGlass : pane(0.85, u, y);
      if (!door) k.panel(stone, u - 2.1, -3, u + 2.1, y + 0.7, 0.03);
      k.archPanel(brickDk, u, y, r * 2 + 0.5, ys - y + r + 0.25, 0.065);
      const y0 = door ? y : y + 0.9, w = 0.95;
      k.panel(white, u - w - 0.15, y0, u + w + 0.15, ys + 0.1, 0.1);
      k.panel(g, u - w + 0.05, y0 + 0.2, u + w - 0.05, ys - 0.05, 0.14);
      lights(u - w + 0.05, y0 + 0.2, u + w - 0.05, ys - 0.05, 4, 5, 0.18);
      if (k.hi) {
        k.panel(white, u - 0.08, y0, u + 0.08, ys, 0.21);
        k.archRing(brick, u, ys, r + 0.05, 0.3, 0.16);
        for (const q of [-1, 1]) k.relief(trim, u + q * 1.05, ys - 0.25, u + q * 1.55, ys, 0.2);
      }
      if (door) sconce(u - 1.95, y + 2.4);
      k.quad(trim, [u - 0.14, ys + r - 0.05, 0.2], [u + 0.14, ys + r - 0.05, 0.2], [u + 0.22, ys + r + 0.45, 0.2], [u - 0.22, ys + r + 0.45, 0.2]);
    };
    const arcade = (e: Edge, us: number[]) => k.on(e, () => {
      k.box(brick, 0, LOW, -0.5, e.len, LOW + 0.6, 0, 'b');
      k.box(trim, 0, LOW + 0.6, -0.6, e.len, LOW + 0.78, 0.12, k.lo ? 'nb' : '');
      if (k.lo) k.panel(farWin, us[0] - 2.1, 0.5, us[us.length - 1] + 2.1, 4.6, 0.2, [[0, 0], [us.length, 0], [us.length, 1], [0, 1]]);
      for (const d of e.doors) { d.done = true; archway(d.u, k.terrain(d.u, 1.2), true); }
      for (const u of us) if (e.clear(u, 2.6, 1.4)) archway(u, k.terrain(u, 1.2), false);
      const back = e === court ? -4 : -3;
      if (k.mid) for (const u of us) if (Math.abs(e.at(u)[1] + 205.5) < 13.5) {
        k.panel(whiteDk, u - 1, LOW + 0.95, u + 1, HIGH - 0.45, back + 0.05);
        if (k.hi) for (let i = 0; i < 4; i++) { const y = LOW + 1.1 + i * ((HIGH - LOW - 1.6) / 4); k.panel(glass, u - 0.9, y, u + 0.9, y + 0.1, back + 0.09); }
      }
    });
    arcade(court, courtUs); arcade(side, sideUs);

    for (const d of s.doors) {
      if (d.done) continue;
      const e = d.edge, u = d.u, g = clamp(ground(...e.at(u, 1.5)), -4, 3);
      const raw = d.raw, rec = s.surveyed && raw ? s.building?.entrances?.find((q) => Math.hypot(q.at[0] - raw[0], q.at[1] - raw[1]) < 0.1) : undefined;
      const stoop = rec?.treatment === 'stoop', y = stoop ? g + 0.6 : g;
      if (stoop) k.on(e, () => k.steps(conc, u, 3.2, y, 1.3));
      k.door(d, { w: 1.8, h: 2.5, y, trim, leaf: white, lamps: false });
      k.on(e, () => { sconce(u + 1.65, y + 2.3); k.light([u, y + 2.6, 1.5], 0xffc98a, 0.8, 10); });
    }

    const fx = -43.1, fz = -207.5, fy = ground(fx, fz);
    if (s.hasProp('fountain', fx, fz, 10)) return;
    k.cap(pave, circle(fx, fz, 5, 20), fy + 0.06);
    k.lathe(stone, fx, fy, fz, [[2.8, -1], [2.8, 0.55], [2.45, 0.55], [2.45, 0.3]], 20);
    k.cap(mat('plain', 0x4b6e78, { r: 0.1, m: 0.4 }), circle(fx, fz, 2.5, 16), fy + 0.4);
    k.solidPrism(circle(fx, fz, 2.8, 12), fy - 2, fy + 3);
    k.lathe(verd, fx, fy, fz, [[0.5, 0.3], [0.4, 0.9], [0.85, 1.5], [0.3, 1.55], [0.4, 2.1], [0, 2.1]], 12);
    if (k.mid) {
      k.tube(verd, [[fx, fy + 2, fz], [fx + 0.05, fy + 2.7, fz], [fx, fy + 3.2, fz], [fx, fy + 3.6, fz]], [0.1, 0.13, 0.17, 0.12], 8);
      k.tube(verd, [[fx, fy + 2.9, fz], [fx, fy + 2.6, fz + 0.35], [fx, fy + 2.1, fz + 0.3]], 0.07, 6);
      k.ball(verd, fx, fy + 3.78, fz, 0.12, 0.14, 0.12, 8);
      k.tube(verd, [[fx, fy + 3.5, fz - 0.5], [fx, fy + 3.55, fz], [fx, fy + 3.75, fz + 0.45]], 0.05, 5);
    }
  },
} satisfies Model;
