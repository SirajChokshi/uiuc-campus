import type { Building, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Controls } from '../controls.ts';
import type { Carrier, Extra, Frontage, Wall } from '../layout.ts';
import { overridden, type ExtraSign } from '../style.ts';
import { clamp } from '../util.ts';

const facing = (w: { nx: number; nz: number }, yaw: number | undefined) => {
  if (!Number.isFinite(yaw)) return -1;
  const [x, z] = yawForward(yaw!);
  return x * w.nx + z * w.nz;
};
const PLAIN = new Set(['store', 'flush', 'recess']), ROOFED = new Set(['canopy', 'awning']);
const SERVICE = /entrance|entry|door|exit|rear|back|side|service|deliver|staff|employee|garage|loading|\d/i;

export function entranceSigns(fronts: Frontage[], off: Controls, wallsOf: (b: Building) => Wall[], ground: (x: number, z: number) => number, make: (f: Frontage, x: ExtraSign) => Extra) {
  const count = new Map<Building, number>();
  for (const f of fronts) if (f.building) count.set(f.building, (count.get(f.building) ?? 0) + 1);
  for (const f of fronts) {
    const b = f.building, d = f.detail;
    if (!b || count.get(b) !== 1 || f.mode !== 'full' || f.side || !f.ctl || f.ctl === off || f.carrier || f.extras?.length || f.replacedPost) continue;
    if (d.kind !== 'whole_building' || d.front || f.ctl.mount || f.ctl.form || overridden(f.business, 'yaw') || overridden(f.business, 'at')) continue;
    if (b.landmark || b.signs?.length || b.canopies?.length) continue;
    const walls = wallsOf(b), w = walls.find((q) => q.main !== undefined), gate = w?.doors?.find((q) => q.at === w.main);
    if (!w || !gate || gate.e.canopy || w.len < 6 || facing(w, b.front) < 0.9) continue;
    const roofed = ROOFED.has(gate.kind);
    if (!roofed && !PLAIN.has(gate.kind)) continue;
    if (walls.some((q) => q.nx * f.nx + q.nz * f.nz > 0.7 && (q === w || q.entrances.length))) continue;

    const at = (u: number, o = 0): XZ => [w.ox + w.tx * u + w.nx * o, w.oz + w.tz * u + w.nz * o];
    const g = ground(...at(gate.at, 0.8)), base = Number.isFinite(b.baseY) ? b.baseY : g, hi = base + (w.ground && w.ground < w.top - 0.5 ? w.ground : w.top);
    const hang = (u: number, lift: number, h: number, x: ExtraSign) => {
      const s = make(f, { ...x, mount: 'wall', signAt: at(u), signY: lift, signH: h, backing: true });
      const carrier: Carrier = { ox: w.ox, oz: w.oz, tx: w.tx, tz: w.tz, nx: w.nx, nz: w.nz, len: w.len, mid: u, ground: g, lo: g, hi, y: g + lift, edge: false };
      (f.extras ??= []).push({ ...s, carrier });
    };
    const over = (gate.e.height ?? 2.3) + (roofed ? 0.9 : 0.4), ceiling = hi - g - 0.25;
    const face = { ...b.facade, ...b.facade?.ground }, heads = base - g + (face.sillHeight ?? 0.8) + (face.windowHeight ?? 2) + 0.2;
    const lift = heads > over && ceiling - heads >= 0.6 ? heads : over, room = ceiling - lift;
    if (room < 0.6) continue;
    const h = clamp(Math.min(room, w.len * 0.035), 0.6, 1.1);
    hang(gate.at, lift, h, {});
    for (const q of w.doors!) {
      const name = q.e.name?.trim();
      if (q === gate || !name || name.length > 24 || SERVICE.test(name) || !PLAIN.has(q.kind) || Math.abs(q.at - gate.at) < 10) continue;
      hang(q.at, Math.max(lift, (q.e.height ?? 2.3) + 0.4), Math.min(0.6, h), { text: name });
    }
  }
}
