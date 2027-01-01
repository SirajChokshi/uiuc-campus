
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export const CONTRAST = 4.25;
export const LEAST = 2.55, MOST = 6.8;
export const SPREAD = 0.6;
export const KNEE = 2.1, KEEP = 0.7;
export const GLOSS = 1.25;
const WARM = [1.08, 1, 0.88];

const CLEAR: Record<string, number> = { clear: 1, cloudy: 0.72 };

export function openness(live: number | undefined, weather: string | undefined) {
  return typeof live === 'number' && Number.isFinite(live) ? Math.min(1, Math.max(0, live)) : CLEAR[weather ?? 'clear'] ?? 0;
}

export function sunGain(key: [number, number, number], y: number, open: number, room: number, exposure = 1, out: [number, number, number] = [0, 0, 0]) {
  const L = luma(...key), on = smooth(0.35, 0.65, open) * smooth(0.03, 0.14, y);
  if (L < 1e-3 || on <= 0) { out[0] = out[1] = out[2] = 0; return out; }
  const tilt = Math.max(0.25, y) ** SPREAD, clear = (L * tilt) / Math.PI / Math.max(open, 0.3);
  const want = Math.min(MOST * clear, Math.max(CONTRAST * room * exposure, LEAST * clear)) * on * (0.4 + 0.6 * open);
  const k = (want * Math.PI) / (tilt * L), high = smooth(0.3, 0.7, y);
  for (let c = 0; c < 3; c++) out[c] = (0.7 * (Math.max(key[c], 1e-3) / L) + 0.3) * (1 + (WARM[c] - 1) * high);
  const n = k / luma(out[0], out[1], out[2]);
  for (let c = 0; c < 3; c++) out[c] = (out[c] * n * L) / Math.max(key[c], 1e-3);
  return out;
}

export const ease = (r: number) => (1 + r ** 4) ** ((KEEP - 1) / 4);

export function roomLight(cells: number[], q = 0.5) {
  if (!cells.length) return 0.5;
  const s = cells.slice().sort((a, b) => a - b), m = s[Math.min(s.length - 1, Math.floor(s.length * q))];
  return Math.min(1.2, Math.max(0.3, (m / (1 + 0.45 * m)) * 1.15));
}

export interface Opening { x: number; y: number; z: number; nx: number; nz: number; w: number; h: number }

export function faces(o: Opening, dx: number, dz: number) { return -(o.nx * dx + o.nz * dz) > 0.05 * Math.hypot(dx, dz); }

export function inBeam(o: Opening, x: number, y: number, z: number, floor: number) {
  const top = o.y + o.h / 2;
  if (y > top + 0.1 || y < floor - 0.1) return false;
  const ax = x - o.x, az = z - o.z, d = ax * o.nx + az * o.nz;
  if (d < -0.6 || d > Math.min(7, (top - y) / 0.25 + 0.5)) return false;
  return Math.abs(ax * o.nz - az * o.nx) < o.w / 2 + 0.4 + Math.max(0, d);
}
