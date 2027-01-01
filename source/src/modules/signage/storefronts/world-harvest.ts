
import type { XZ } from '../../../core/data.ts';
import type { Carrier, Frontage } from '../layout.ts';
import { clamp } from '../util.ts';

const ID = 'osm:way/265099354';
const SIGNS: Record<string, { z: number; tower?: boolean }> = {
  'world-harvest': { z: -569.1 },
  'strawberry-fields-cafe': { z: -550.6, tower: true },
};

function faceBefore(f: Frontage, u: number, tower: boolean): (Carrier & { out: number }) | undefined {
  const b = f.building!, base = b.baseY ?? f.y;
  let best: (Carrier & { out: number }) | undefined;
  for (const p of b.parts ?? []) {
    const ring = p?.polygon?.[0], from = p?.minHeight || 0;
    if (!ring || ring.length < 3 || from < 2.2 || from > 6 || p.height - from < (tower ? 3 : 0.8)) continue;
    let turn = 0;
    ring.forEach((a, i) => { const c = ring[(i + 1) % ring.length]; turn += a[0] * c[1] - c[0] * a[1]; });
    const r = turn > 0 ? [...ring].reverse() : ring;
    r.forEach((a: XZ, i) => {
      const c = r[(i + 1) % r.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 3) return;
      const tx = (c[0] - a[0]) / len, tz = (c[1] - a[1]) / len, nx = -tz, nz = tx;
      if (nx * f.nx + nz * f.nz < 0.95) return;
      const x = f.ox + f.tx * u, z = f.oz + f.tz * u;
      const out = (a[0] - x) * f.nx + (a[1] - z) * f.nz, mid = (x - a[0]) * tx + (z - a[1]) * tz;
      if (out < 1.5 || out > 8 || mid < 0 || mid > len || (best && best.out >= out)) return;
      best = { ox: a[0], oz: a[1], tx, tz, nx, nz, len, mid, ground: f.y, lo: base + from, hi: base + p.height, edge: false, out };
    });
  }
  return best;
}

export function arcadeSigns(fronts: Frontage[]) {
  for (const f of fronts) {
    const s = SIGNS[f.id];
    if (!s || f.side || f.building?.id !== ID || !f.carrier || !f.ctl) continue;
    const k = faceBefore(f, (s.z - f.oz) / f.tz, !!s.tower);
    if (!k) continue;
    const { out, ...face } = k, band = face.hi - face.lo;
    const h = Math.min(f.ctl.h ?? 1.3, band - 0.3), w = Math.min(f.ctl.w ?? 6, face.len - 0.6);
    const y = s.tower ? clamp(face.hi - 1.2 - h, face.lo + 0.15, face.hi - h) : face.lo + (band - h) / 2;
    f.ctl = { ...f.ctl, w, h, y: y - face.ground };
    f.carrier = { ...face, mid: s.tower ? face.len / 2 : face.mid, y };
    f.clear = Math.min(f.clear, Math.min(out, 2.8) + 1.6);
    const skip = f.detail.skipFixtures;
    if (skip !== true) f.detail = { ...f.detail, skipFixtures: [...(skip ? [skip].flat() : []), 'patio_set_umbrella'] };
  }
}
