

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const FALL_G = 13;
export const DRAG = 10;
export const KEPT = 0.85;
export const skid = (speed: number) => clamp(speed * 0.6, 5, 14);

export interface Mover { x: number; y: number; z: number; fx: number; fz: number; hl: number; hw: number; top: number; vx: number; vz: number; own?: boolean;   deck?: [number, number, number] }

export interface Launch {
  x: number; y: number; z: number; ground: number;
  fx: number; fz: number; carry: number;
  speed: number; lift: number;
  skew: number;
  movers: Mover[];
  room(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): number;
  floor?(x: number, top: number, z: number): number;
  prefer: number;
}

export interface Flight {
  ahead: number; left: number;
  vx: number; vy: number; vz: number;
  turn: number; seconds: number; reach: number;
  room: number; blocked: boolean;
  shed: number;
}

export function topAt(m: Mover, x: number, z: number, pad = 0) {
  const px = x - m.x, pz = z - m.z, f = px * m.fx + pz * m.fz;
  if (Math.abs(f) > m.hl + pad || Math.abs(pz * m.fx - px * m.fz) > m.hw + pad) return -Infinity;
  return m.y + (m.deck && (f > m.deck[1] + pad || f < m.deck[2] - pad) ? m.deck[0] : m.top);
}

function beside(L: Launch, s: number) {
  const x = L.x + L.fx * 0.8, z = L.z + L.fz * 0.8, dx = L.fz * s, dz = -L.fx * s;
  let far = L.room(x, L.y, z, dx, 0, dz, 4);
  for (const m of L.movers) {
    if (m.own) continue;
    for (let r = 0.5; r < far; r += 0.5) if (topAt(m, x + dx * r, z + dz * r) > L.y - 0.3) { far = r; break; }
  }
  return far;
}

export function dropAhead(L: Launch, dx: number, dz: number, far: number) {
  if (!L.floor) return far;
  let was = L.ground;
  for (let r = 1; r < far; r += 1) {
    const y = L.floor(L.x + dx * r, was + 1.5, L.z + dz * r);
    if (y < was - 2) return r;
    was = y;
  }
  return far;
}

export function throwOut(L: Launch, rng: () => number): Flight | null {
  const vary = (a: number) => 1 + (rng() * 2 - 1) * a;
  let ahead = L.speed * vary(0.1), lift = L.lift * vary(0.18);
  let left = clamp(L.skew * Math.max(ahead, 12) * 0.5 + (rng() * 2 - 1) * (0.5 + ahead * 0.06), -ahead * 0.55, ahead * 0.55);
  const aloft = (up: number) => (up + Math.sqrt(up * up + 2 * FALL_G * Math.max(0, L.y - L.ground - 0.3))) / FALL_G;
  const full = L.carry + ahead * KEPT, ux = (L.fx * full + L.fz * left) / Math.hypot(full, left), uz = (L.fz * full - L.fx * left) / Math.hypot(full, left);
  const span = L.room(L.x, L.y + 0.9, L.z, ux, 0, uz, Math.min(40, full * aloft(lift) + 6)), edge = dropAhead(L, ux, uz, span);
  if (edge < span) {
    lift = Math.min(lift, 2.5);
    const most = (edge - 3) / (aloft(lift) + 0.35), k = (most - L.carry) / (ahead * KEPT);
    if (k < 1) {
      if (ahead * k < 6) return null;
      ahead *= k; left *= k;
    }
  }
  const on = L.carry + ahead * KEPT, vx = L.fx * on + L.fz * left, vz = L.fz * on - L.fx * left, sp = Math.hypot(vx, vz);
  const dx = vx / sp, dz = vz / sp;
  const air = aloft(lift);
  const far = Math.min(30, sp * air + 2);
  let room = Math.min(L.room(L.x, L.y + 0.3, L.z, dx, 0, dz, far), L.room(L.x, L.y + 0.9, L.z, dx, 0, dz, far));
  for (const m of L.movers) {
    if (m.own || m.deck) continue;
    for (let r = 0.5; r < room; r += 0.5) if (topAt(m, L.x + dx * r, L.z + dz * r) > L.y + 0.5) { room = r; break; }
  }
  const blocked = room < 4;
  let shed = Math.abs(L.skew) > 0.2 ? Math.sign(L.skew) : L.prefer;
  if (blocked) {
    const mine = beside(L, shed);
    if (mine < 2.6) {
      const theirs = beside(L, -shed);
      if (theirs < 2.6) return null;
      shed = -shed;
    }
  }
  const seconds = Math.min(air, room / sp);
  return { ahead, left, vx, vy: lift, vz, turn: Math.atan2(left, on), seconds, reach: Math.min(room, sp * air), room, blocked, shed };
}

export function rehearse() {
  const box = (z: number, own: boolean): Mover => ({ x: 0, y: 0, z, fx: 0, fz: -1, hl: 2.3, hw: 0.95, top: 1.5, vx: 0, vz: 0, own, deck: own ? [0.9, 0.5, -1.3] : undefined });
  for (let n = 0; n < 20; n++) throwOut({ x: 0, y: 1.2, z: -1, ground: 0, fx: 0, fz: -1, carry: n % 2 ? 12 : 0, speed: 12, lift: 3, skew: 0.3, movers: [box(0, true), box(-6, false)], room: (_x, _y, _z, _a, _b, _c, far) => far, prefer: 1 }, () => 0.5);
}
