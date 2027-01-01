import type { Vehicle, VehicleKind, VehiclesService } from '../../../../vehicles/api.ts';

interface Size { y: number; z: number }

export function eyeHeight(kind: VehicleKind, { y, z }: Size) {
  const [base, per, pivot, pitch] = kind === 'sports' ? [2.1, 0.3, Math.max(1.1, y * 0.92), 0.125]
    : kind === 'suv' || kind === 'pickup' ? [2.4, 0.5, y * 0.92, 0.155]
    : [kind === 'hatchback' ? 2.45 : 2.3, 0.35, Math.max(1.2, y * 0.95), 0.14];
  return pivot + (base + 0.7 * z + per * y) * Math.sin(pitch);
}

export const roofLimit = (kind: VehicleKind, size: Size) => eyeHeight(kind, size) - 0.55;

const LOW: readonly VehicleKind[] = ['sedan', 'hatchback', 'sports'];
const TALL = /lifted|wagon|offroad|suv|van|crossover|truck/;

export function lowBodies(vs: Pick<VehiclesService, 'models'>, want: VehicleKind, turn: number): { kind: VehicleKind; modelId?: string }[] {
  const kinds = [...new Set([...(LOW.includes(want) ? [want] : []), ...LOW])], out: { kind: VehicleKind; modelId?: string }[] = [];
  for (const kind of kinds) {
    const ids = (vs.models?.(kind) ?? []).map((m) => m.id).filter((id) => !TALL.test(id));
    if (!ids.length) { out.push({ kind }); continue; }
    for (let i = 0; i < Math.min(2, ids.length); i++) out.push({ kind, modelId: ids[(turn + i) % ids.length] });
  }
  return out;
}

export function lowest<T extends Pick<Vehicle, 'size'>>(tries: readonly { kind: VehicleKind; modelId?: string }[], limit: number, make: (kind: VehicleKind, modelId?: string) => T | null, drop: (v: T) => void): T | null {
  let best: T | null = null;
  for (const t of tries) {
    const v = make(t.kind, t.modelId);
    if (!v) continue;
    if (best && best.size.y <= v.size.y) { drop(v); continue; }
    if (best) drop(best);
    best = v;
    if (v.size.y <= limit) break;
  }
  return best;
}
