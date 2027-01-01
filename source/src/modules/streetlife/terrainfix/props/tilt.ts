
import { specOf, type Variant } from '../../catalog.ts';
import type { Item } from '../../layout.ts';

type Height = (x: number, z: number) => number;
const STEEPEST = 0.2, EASY = 0.1;
const OVER = 0.004;

function padOf({ apron: p, y }: Item) {
  const t = p!.tops.map((h) => h + y), c = Math.cos(p!.yaw), n = Math.sin(p!.yaw), { x, z, w, d } = p!;
  return (px: number, pz: number, slack = 0) => {
    const dx = px - x, dz = pz - z, a = dx * c - dz * n, b = dx * n + dz * c;
    if (Math.abs(a) > w / 2 + slack || Math.abs(b) > d / 2 + slack) return undefined;
    const u = a / w + 0.5, v = b / d + 0.5;
    return (t[0] * (1 - u) + t[1] * u) * (1 - v) + (t[3] * (1 - u) + t[2] * u) * v;
  };
}

export function tiltAll(items: readonly Item[], variants: readonly Variant[], ground: Height) {
  const pads = items.filter((i) => i.apron).map(padOf);
  for (const it of items) {
    const v = variants[it.model], k = specOf(it.kind);
    if (!v || k.wall || k.high || Math.max(v.w, v.d) < 0.8 || Math.min(v.w, v.d) < 0.4) continue;
    const pad = pads.find((q) => Math.abs((q(it.x, it.z) ?? Infinity) - it.y) < 0.01);
    const flat = it.kind === 'tree_grate', c = Math.cos(it.yaw), n = Math.sin(it.yaw), f = flat ? 0.48 : 0.45, hw = v.w * f, hd = v.d * f;
    const at = (u: number, w: number) => {
      const x = it.x + u * c + w * n, z = it.z - u * n + w * c;
      return pad?.(x, z, 0.3) ?? ground(x, z);
    };
    const a = at(-hw, -hd), b = at(hw, -hd), d = at(-hw, hd), e = at(hw, hd);
    let rx = (b + e - a - d) / (4 * hw), rz = (d + e - a - b) / (4 * hd);
    const lean = Math.hypot(rx, rz);
    if (!(lean < STEEPEST) || Math.abs(rx * hw) + Math.abs(rz * hd) < 0.005) continue;
    if (!flat && lean > EASY) { rx *= EASY / lean; rz *= EASY / lean; }
    const u = rx * hw, w = rz * hd, p = a + u + w, q = b - u + w, r = d + u - w, s = e - u - w;
    const y = flat ? Math.max(at(0, 0), p, q, r, s) + OVER : Math.min(p, q, r, s);
    if (flat ? y - OVER - Math.min(p, q, r, s) > 0.04 : Math.abs(y - it.y) > 0.2 || Math.abs(a + e - b - d) > 0.12) continue;
    if (it.apron) it.apron.tops = it.apron.tops.map((t) => t + it.y - y);
    it.y = y; it.tiltX = rx; it.tiltZ = rz;
  }
}
