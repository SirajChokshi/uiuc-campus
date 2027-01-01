import { clamp } from '../dsp.ts';
import { earOf, type Ear } from './model.ts';

export type View = 'chase' | 'hood' | 'cabin';
interface P { x: number; y: number; z: number }
interface Q extends P { w: number }
export interface Hull { size?: P; seat?: P | null }

const FIELDS = ['cameraView', 'driveView', 'driveCamera', 'vehicleCamera', 'vehicleView', 'cameraMode', 'view', 'camView'];

export function viewNamed(v: unknown): View | null {
  if (v && typeof v === 'object') { const o = v as { kind?: unknown; mode?: unknown; view?: unknown; name?: unknown }; v = o.kind ?? o.mode ?? o.view ?? o.name; }
  if (typeof v !== 'string') return null;
  if (/cockpit|cabin|interior|in_?car|inside|driver|first|dashcam|dashboard|fps/i.test(v)) return 'cabin';
  return /hood|bonnet|bumper|nose|mounted|onboard/i.test(v) ? 'hood' : null;
}
export function reportedView(...from: unknown[]): View | null {
  for (const o of from) {
    if (!o || typeof o !== 'object') continue;
    for (const f of FIELDS) { const v = viewNamed((o as Record<string, unknown>)[f]); if (v) return v; }
  }
  return null;
}

export function earFor(view: View, closed: boolean, riding: boolean, out: Ear): Ear {
  switch (view) {
    case 'cabin': out.cabin = closed ? 1 : 0; out.behind = closed ? 0 : 0.5; out.far = 0; return out;
    case 'hood': out.cabin = closed ? 0.3 : 0; out.behind = -0.6; out.far = 0; return out;
    case 'chase': out.cabin = closed && riding ? 0.8 : 0; if (riding) { out.behind = 0; out.far = 0.4; } return out;
    default: { const never: never = view; throw new Error(never); }
  }
}

export function viewAt(v: Hull, lx: number, ly: number, lz: number, was: View): View {
  const w = (v.size?.x ?? 1.8) / 2, h = v.size?.y ?? 1.5, l = (v.size?.z ?? 4.6) / 2, seat = v.seat?.z ?? 0;
  const pad = was === 'chase' ? 0 : 0.35;
  if (v.size && v.size.x < 1) {
    return Math.abs(lx) < 0.3 + pad && Math.abs(lz - seat + 0.38) < 0.35 + pad && Math.abs(ly - (v.seat?.y ?? 0.8) - 0.68) < 0.4 + pad ? 'hood' : 'chase';
  }
  if (Math.abs(lx) > w + 0.1 + pad || ly < -0.2 - pad) return 'chase';
  const back = (l > 3.5 ? seat + 1.5 : seat + 1) + pad;
  if (lz > back || lz < -l - 0.8 - pad) return 'chase';
  const centred = !!v.seat && Math.abs(v.seat.x) > 0.2 && Math.abs(lx) < (was === 'hood' ? 0.3 : 0.15);
  const edge = (centred ? seat - 0.5 : Math.max(seat - 1, -l + 0.6)) + (was === 'cabin' ? -0.25 : was === 'hood' ? 0.25 : 0);
  if (lz < edge) return ly < h + 0.2 + pad ? 'hood' : 'chase';
  return ly < h * 0.92 + (was === 'cabin' ? 0.3 : 0) ? 'cabin' : 'chase';
}

export function tailMount(v: Hull, lx: number, ly: number, lz: number) {
  const h = v.size?.y ?? 1.5, l = (v.size?.z ?? 4.6) / 2, seat = v.seat?.z ?? 0;
  return Math.abs(lx) < 0.3 && lz > seat + 0.3 && lz < l + 0.5 && ly > Math.min(0.9, h * 0.7) && ly < Math.max(h + 0.2, (v.seat?.y ?? 0) + 1);
}

export class Perspective {
  view: View = 'chase';
  private want: View = 'chase';
  private held = 0;
  private since = -1;
  private raw: Ear = { cabin: 0, behind: 1, far: 0.4 };

  reset() { this.view = this.want = 'chase'; this.held = 0; this.since = -1; }

  step(dt: number, v: Hull, cam: P | null, told: View | null, closed: boolean, riding: boolean, ear: Ear, back = false) {
    const first = this.since < 0;
    this.since = Math.max(0, this.since) + dt;
    const at = cam && Number.isFinite(cam.x + cam.y + cam.z) ? cam : null;
    const rear = !told && back && this.view === 'hood' && !!at && tailMount(v, at.x, at.y, at.z);
    const seen = told ?? (rear ? 'hood' : at ? viewAt(v, at.x, at.y, at.z, this.view) : 'chase');
    if (seen !== this.want) { this.want = seen; this.held = 0; } else this.held += dt;
    if (seen !== this.view && (told || this.held >= (seen === 'chase' ? 0.4 : 0.25))) this.view = seen;

    const r = this.raw;
    earOf(v.size?.z ?? 4.6, at, r);
    earFor(this.view, closed, riding, r);
    if (rear) r.behind = 0.6;
    const ease = (rate: number) => (first ? 1 : 1 - Math.exp(-dt * rate));
    const hood = this.view === 'hood' ? 1 : 0, was = ear.hood ?? 0;
    ear.hood = Math.abs(hood - was) < 0.004 ? hood : was + (hood - was) * ease(8);
    ear.cabin += (r.cabin - ear.cabin) * ease(8);
    if (Math.abs(r.cabin - ear.cabin) < 0.004) ear.cabin = r.cabin;
    const ks = ease(this.view === 'chase' ? 3 : 8);
    ear.behind = clamp(ear.behind + (r.behind - ear.behind) * ks, -1, 1);
    ear.far = clamp(ear.far + (r.far - ear.far) * ks);
    return ear;
  }
}

export function intoFrame(p: P, o: P, q: Q | null, yaw: number, out: P): P {
  const x = p.x - o.x, y = p.y - o.y, z = p.z - o.z;
  const qx = q ? -q.x : 0, qy = q ? -q.y : -Math.sin(yaw / 2), qz = q ? -q.z : 0, qw = q ? q.w : Math.cos(yaw / 2);
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out.x = x + qw * tx + (qy * tz - qz * ty); out.y = y + qw * ty + (qz * tx - qx * tz); out.z = z + qw * tz + (qx * ty - qy * tx);
  return out;
}
