import type { XZ } from '../../../core/data.ts';
import { at, edgeAB, pt2, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import type { Edge } from '../poly.ts';
import type { MassSite } from '../sites/_api.ts';
import { B, Brush, L, R, T, paint, type PartOpts } from './mf-parts-core.ts';
import type { KitWall, SiteKit } from './mf-site-kit.ts';

export type { P3, Surf, XZ };

export interface Frame { readonly garage: true; readonly k: MassSite; readonly e: Edge; readonly wall?: Wall; readonly kit?: KitWall;   readonly loose?: boolean }
export type Host = KitWall | Frame;

export interface GarageOpts extends PartOpts {
  y?: number;
}

export const G = {
  concrete: paint(0xa9a59c, SURF.concrete), asphalt: paint(0x55575a, SURF.concrete), slab: paint(0xa29f98, SURF.concrete),
  yellow: paint(0xd9a91c), white: paint(0xe4e2da), red: paint(0xa82a22), blue: paint(0x1f4a9a), black: paint(0x26282a, SURF.metal),
  steel: paint(0x9a9ea1, SURF.metal), rubber: paint(0x1d1e20), dark: paint(0x1c1d1f), glass: paint(0x2c363c, SURF.glass),
  light: paint(0xeef2ff, SURF.lamp), warm: paint(0xffd29a, SURF.lamp), pipe: paint(0x8a3a30),
};

export function frame(k: MassSite | SiteKit, on: Wall | Edge | [XZ, XZ]): Frame {
  const raw = 'masses' in k ? k.raw : k, kit = 'masses' in k ? k.walls[0] : undefined;
  if (Array.isArray(on)) return { garage: true, k: raw, e: edgeAB(on[0], on[1]), kit, loose: true };
  if ('runs' in on) return { garage: true, k: raw, e: on.e, wall: on, kit, loose: true };
  return { garage: true, k: raw, e: on, kit, loose: true };
}

export const hostOf = (h: Host): Frame => ('garage' in h ? h : { garage: true, k: h.kit, e: h.raw.e, wall: h.raw, kit: h });

export function turned(h: Host, s: number, o: number, ds: number, dout: number, len = 1): Frame {
  const f = hostOf(h), l = (Math.hypot(ds, dout) || 1) / len;
  return { garage: true, k: f.k, e: edgeAB(pt2(f.e, s, o), pt2(f.e, s + ds / l, o + dout / l)), kit: f.kit, loose: true };
}

export function groundOf(h: Host, s: number, o = 0.3) { const f = hostOf(h), p = pt2(f.e, s, o); return f.k.groundY(p[0], p[1]) - f.k.model.base; }

export const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export const level = (f: Frame) => (f.k.lod > 0 ? Math.min(2, f.k.lod) : f.k.fine ? 0 : 1);

export class Tool extends Brush {
  flat(s0: number, s1: number, y: number, o0: number, o1: number, up = 1, a = 1, b = a) {
    if (s1 - s0 < 1e-4 || Math.abs(o1 - o0) < 1e-4) return;
    this.quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0, a, b);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number, a = 1, b = a) {
    if (y1 - y0 < 1e-4 || Math.abs(o1 - o0) < 1e-4) return;
    this.quad([s, y0, o0, s, y1, o0, s, y1, o1, s, y0, o1], dir, 0, 0, a, b);
  }
  back(s0: number, s1: number, y0: number, y1: number, o: number, a = 1, b = a) {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    this.quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, a, b);
  }
  solidBox(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0, ao = 1, bev = 0.01) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.block(s0, s1, y0, y1, o0, o1, bev, ao, L | R | (open & 1 ? 0 : B) | (open & 2 ? 0 : T), 0.95);
    this.back(s0, s1, y0, y1, o0, ao * 0.92);
  }
  lit(p: number[], n: P3, face: P3, a: number, b: number) {
    const l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1, x = n[0] / l, y = n[1] / l, z = n[2] / l;
    const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[9] - p[0], vy = p[10] - p[1], vz = p[11] - p[2];
    const d = (uy * vz - uz * vy) * face[0] + (uz * vx - ux * vz) * face[1] + (ux * vy - uy * vx) * face[2];
    const uv = (i: number): [number, number] => (face[1] ? [p[i], p[i + 2]] : face[0] ? [p[i + 2], p[i + 1]] : [p[i], p[i + 1]]);
    const i = [0, 3, 6, 9].map((j, n2) => { const t = uv(j); return this.v(p[j], p[j + 1], p[j + 2], x, y, z, n2 < 2 ? a : b, t[0], t[1]); });
    if (d >= 0) this.m.q(i[0], i[1], i[2], i[3]); else this.m.q(i[0], i[3], i[2], i[1]);
  }
  pillar(s: number, o: number, y0: number, y1: number, r: number, dome = true, n = 12) {
    if (this.lod > 0) { this.lathe(s, o, [[r, y0], [r, y1], [0, y1]], 5); return; }
    if (dome && this.close) this.lathe(s, o, [[r, y0], [r, y1 - r * 0.6], [r * 0.85, y1 - r * 0.25], [r * 0.5, y1 - r * 0.05], [0, y1]], n);
    else this.lathe(s, o, [[r, y0], [r, y1 - (dome ? r * 0.4 : 0)], ...(dome ? [[r * 0.6, y1] as [number, number]] : []), [0, y1]], n);
  }
  ribbon(s0: number, y0: number, s1: number, y1: number, o: number, w: number, ao = 1) {
    const ds = s1 - s0, dy = y1 - y0, l = Math.sqrt(ds * ds + dy * dy) || 1, a = (-dy / l) * w / 2, b = (ds / l) * w / 2;
    const p = [s0 - a, y0 - b, o, s1 - a, y1 - b, o, s1 + a, y1 + b, o, s0 + a, y0 + b, o];
    this.quad(p, 0, 0, 1, ao); this.quad(p, 0, 0, -1, ao);
  }
}

const tool = new Tool();
export type Bounds6 = [number, number, number, number, number, number];

export function piece(h: Host, b: Bounds6, o: PartOpts | undefined, draw: (g: Tool) => void, solid?: (g: Tool) => void, own = false): boolean {
  const f = hostOf(h), k = f.k, col = !!k.col;
  if (col && (!solid || o?.solid === false)) return false;
  if (!b.every(Number.isFinite)) return false;
  const off = o?.o ?? 0;
  const run = (m: MeshBuf, base: number) => {
    tool.on(m, f.e);
    tool.w = f.kit as KitWall; tool.base = base; tool.off = off; tool.col = col;
    tool.lod = level(f); tool.hi = tool.lod === 0; tool.close = tool.hi && !col && k.close !== false;
    m.style = 0; m.bay = 0;
    (col ? solid! : draw)(tool);
  };
  if (f.kit) return f.kit.custom(b[0], b[1], b[2], b[3], b[4] + off, b[5] + off, { solid: col, over: f.loose || (o?.over ?? own) }, run);
  run(k.col ?? k.m, k.model.base);
  return true;
}

export function label(f: Frame, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, lit = false) {
  if (f.k.col || f.k.lod > 1 || !text) return;
  const lines = text.split('\n');
  f.k.signs.push({ text: lines[0], p: at(f.e, s, y + f.k.model.base, o), nx: f.e.nx, nz: f.e.nz, w, h, fg, bg, serif: false, lit, ...(lines.length > 1 ? { lines } : {}) });
}

export function cast(f: Frame, s: number, y: number, o: number, color: number, intensity = 1.6, range = 10) {
  if (f.k.col || f.k.lod > 0) return;
  (f.k as { castLight?: (p: P3, l: { color: number; intensity: number; range: number }) => void }).castLight?.(at(f.e, s, y + f.k.model.base, o), { color, intensity, range });
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export const fits = (f: Frame, s0: number, s1: number, y0: number, y1: number, over: boolean) => over || !f.kit || !!f.loose || f.kit.isClear(s0, s1, y0, y1);
