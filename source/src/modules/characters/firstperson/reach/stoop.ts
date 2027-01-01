
interface Posture { up: number; fwd: number; nod: number; roll: number }
interface Carriage { to(p: Posture, time: number, dt: number, cut?: boolean): void }
interface Eyes { out?: boolean; foot?: { carry?: Carriage; seated?: boolean } }

let eyesOf: ((cam: object) => Eyes) | null = null, calm: { shake: boolean } | null = null;
try {
  for (const m of Object.values(import.meta.glob<{ eyesOf?: (cam: object) => Eyes }>('../../../player/firstperson/index.ts', { eager: true }))) eyesOf = m.eyesOf ?? null;
  for (const m of Object.values(import.meta.glob<{ comfort?: { shake: boolean } }>('../../../player/nsave/calm.ts', { eager: true }))) calm = m.comfort ?? null;
} catch {   }

export const stoop = { down: 0, fwd: 0, nod: 0, roll: 0 };
let idle = 0, left = 1, owner: object | null = null;
const hooked = new WeakSet<Carriage>();

export function bend(by: object, down: number, fwd: number, nod: number, roll = 0) {
  owner = by; stoop.down = down; stoop.fwd = fwd; stoop.nod = nod; stoop.roll = roll; idle = 0; left = 1;
}
export function unbend(by: object | null = owner) { if (by !== owner) return; owner = null; stoop.down = stoop.fwd = stoop.nod = stoop.roll = 0; }

export function canStoop(cam: object | undefined) {
  const E = cam && eyesOf ? eyesOf(cam) : null, C = E?.foot?.carry;
  if (!E?.out || !C || typeof C.to !== 'function' || E.foot!.seated) return false;
  if (!hooked.has(C)) {
    hooked.add(C);
    const to = C.to.bind(C);
    C.to = (p, time, dt, cut) => {
      to(p, time, dt, cut);
      if (cut) { unbend(); return; }
      if ((idle += dt) > 0.25) left = Math.max(0, left - dt * 3);
      if (!stoop.down && !stoop.fwd && !stoop.nod) return;
      const k = left * (calm && !calm.shake ? 0.4 : 1) * Math.max(0, 1 - Math.abs(p.up) * 4);
      const o = C as unknown as Posture;
      o.up -= stoop.down * k; o.fwd += stoop.fwd * k; o.nod += stoop.nod * k; o.roll += stoop.roll * k;
    };
  }
  return true;
}
