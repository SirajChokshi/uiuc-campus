
export interface Source { x: number; y: number; z: number; color: { r: number; g: number; b: number }; power: number; range: number; indoors: boolean }

export interface Ground {
  water(x: number, z: number): number;
  clear(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number;
}

export interface Eye { x: number; y: number; z: number;   fx: number; fz: number }

export const REACH = 180;
const BANK = 70;

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export const brilliance = (l: Source) => Math.min(l.power / Math.max(1, l.range / 3) ** 2, 1.6) * Math.min(1, 0.35 + l.range / 24);

export const reachFade = (d: number) => 1 - smooth(REACH * 0.65, REACH, d);

export function weight(l: Source, e: Eye) {
  if (l.indoors || l.power <= 0) return 0;
  const dx = l.x - e.x, dz = l.z - e.z, d = Math.hypot(dx, dz);
  if (d > REACH || d < 2) return 0;
  return smooth(0.55, 0.75, (dx * e.fx + dz * e.fz) / d) * reachFade(d) * brilliance(l) / (d + 20);
}

export function landing(l: Source, e: Eye, g: Ground) {
  const dx = l.x - e.x, dz = l.z - e.z, d = Math.hypot(dx, dz);
  let y = NaN;
  const steps = Math.min(32, Math.ceil(d / 3));
  for (let i = 1; i < steps && Number.isNaN(y) && (i / steps) * d < BANK; i++) { const f = 1 - i / steps; y = g.water(e.x + dx * f, e.z + dz * f); }
  const none = { fit: 0, pass: 0 };
  if (Number.isNaN(y)) return none;
  const he = e.y - y, hl = l.y - y;
  if (he < 0.1 || hl < 0.6 || hl > 35) return none;
  for (const m of STRETCH) {
    const f = (he * m) / (he * m + hl);
    if ((1 - f) * d > BANK) continue;
    const x = e.x + dx * f, z = e.z + dz * f;
    if (!Number.isNaN(g.water(x, z))) return { fit: 1 / (1 + Math.abs(Math.log(m))), pass: g.clear(x, y + 0.3, z, l.x, l.y, l.z) };
  }
  return none;
}
const STRETCH = [1, 0.8, 1.25, 0.62, 1.6, 0.48, 2.1, 0.36];

interface Held { l: Source; fade: number; want: boolean; pass: number; aim: number }

export class Mirror {
  readonly slots: (Held | null)[];
  private cand: { l: Source; w: number }[] = [];
  owed = false;
  constructor(n: number) { this.slots = new Array(n).fill(null); }

  choose(all: Iterable<Source>, e: Eye, g: Ground, snap: boolean) {
    const held = new Set<Source>();
    for (const s of this.slots) if (s) { held.add(s.l); s.want = false; }
    const c = this.cand; c.length = 0;
    for (const l of all) { const w = weight(l, e); if (w > 0) c.push({ l, w: held.has(l) ? w * 1.4 : w }); }
    c.sort((a, b) => b.w - a.w);
    const pick: { l: Source; w: number; pass: number }[] = [];
    let looked = 0;
    for (const q of c) {
      if (pick.length >= this.slots.length * 1.5 || ++looked > 40) break;
      const ax = q.l.x - e.x, az = q.l.z - e.z, ad = Math.hypot(ax, az);
      if (pick.some((o) => Math.abs(o.l.x - q.l.x) + Math.abs(o.l.z - q.l.z) < 3 || (ax * (o.l.x - e.x) + az * (o.l.z - e.z)) / (ad * Math.hypot(o.l.x - e.x, o.l.z - e.z)) > 0.9994)) continue;
      const { fit, pass } = landing(q.l, e, g);
      if (pass > 0.02) pick.push({ l: q.l, w: q.w * fit * pass, pass });
    }
    pick.sort((a, b) => b.w - a.w);
    pick.length = Math.min(pick.length, this.slots.length);
    this.owed = false;
    for (const s of this.slots) if (s) { const q = pick.find((o) => o.l === s.l); if (q) { s.want = true; s.aim = q.pass; if (snap) s.pass = q.pass; } }
    if (snap) for (let i = 0; i < this.slots.length; i++) if (!this.slots[i]?.want) this.slots[i] = null;
    for (const q of pick) {
      if (this.slots.some((s) => s?.l === q.l)) continue;
      const i = this.slots.indexOf(null);
      if (i < 0) { this.owed = true; break; }
      this.slots[i] = { l: q.l, fade: snap ? 1 : 0, want: true, pass: q.pass, aim: q.pass };
    }
  }

  step(dt: number) {
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s) continue;
      s.fade = Math.min(1, Math.max(0, s.fade + (s.want ? dt : -dt) * 2));
      s.pass += (s.aim - s.pass) * Math.min(1, dt * 3);
      if (!s.want && s.fade === 0) this.slots[i] = null;
    }
  }

  clear() { this.slots.fill(null); this.owed = false; }
}

export const strength = (s: { l: Source; fade: number; pass: number }, e: Eye) =>
  brilliance(s.l) * smooth(0, 1, s.fade) * s.pass * reachFade(Math.hypot(s.l.x - e.x, s.l.z - e.z));
