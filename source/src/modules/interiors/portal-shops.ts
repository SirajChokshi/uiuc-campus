import type { Business, Entrance, XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import { hexOf, type Drawn } from '../../core/portal-doors.ts';
import type { FrontSurvey, Storefront } from '../signage/api.ts';

export interface Fronts { near(x: number, z: number, r: number): Storefront[]; survey?(id: string): FrontSurvey[] }

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export class ShopFronts {
  private seen = new Map<string, FrontSurvey[]>();

  find(S: Fronts | undefined, id: string, e: Entrance, from: XZ): { door: Drawn; t: Business; fixed?: boolean } | null {
    if (!S?.near) return null;
    let best: { door: Drawn; t: Business; fixed?: boolean } | null = null, bd = 5;
    const offer = (at: XZ, make: () => { door: Drawn; t: Business; fixed?: boolean }) => {
      const g = gap(at, e.at) < 0.5 ? gap(at, e.at) - 10 : Math.min(gap(at, e.at), gap(at, from) + 1);
      if (g < bd) { bd = g; best = make(); }
    };
    const faces = (yaw: number) => Math.cos(yaw - e.yaw) >= 0.7;
    for (const f of S.near(e.at[0], e.at[1], 6)) {
      if (f.buildingId !== id) continue;
      const D = f.drawnDoor;
      if (D ? !D.drawn || !faces(D.yaw) : (f.mode !== 'full' && f.mode !== 'office') || !faces(f.yaw) || f.cover?.some((c) => c.modelled)) continue;
      let all = this.seen.get(f.business.id);
      if (!all) { if (this.seen.size > 24) this.seen.clear(); try { all = S.survey?.(f.business.id) ?? []; } catch { all = []; } this.seen.set(f.business.id, all); }
      if (D) {
        const q = all.find((s) => gap(s.center, D.front?.center ?? f.center) < 0.5) ?? all.find((s) => s.door);
        const [ox, oz] = yawForward(D.yaw), at: XZ = [D.at[0] + ox * 0.25, D.at[1] + oz * 0.25];
        offer(D.at, () => ({ t: f.business, fixed: !!f.cover?.some((c) => c.modelled), door: { at, y: q?.y ?? f.y, yaw: D.yaw, width: D.width, height: q ? q.doorH - 0.06 : 2.25, leaf: 'glass', leaves: D.width > 1.6 ? 2 : 1, color: hexOf(q?.colors?.frame), hinge: D.hinge === 'right' ? 1 : -1 } }));
        continue;
      }
      for (const q of all) {
        if (!q.door || !faces(q.yaw)) continue;
        const [ox, oz] = yawForward(q.yaw), rx = oz, rz = -ox, u = (q.door[0] + q.door[1]) / 2, w = q.door[1] - q.door[0];
        const on: XZ = [q.left[0] + rx * u, q.left[1] + rz * u];
        offer(on, () => ({ t: f.business, door: { at: [on[0] + ox * 0.25, on[1] + oz * 0.25], y: q.y, yaw: q.yaw, width: w, height: q.doorH - 0.06, leaf: 'glass', leaves: w > 1.6 ? 2 : 1, color: hexOf(q.colors.frame), hinge: -1 } }));
      }
    }
    return best;
  }
}
