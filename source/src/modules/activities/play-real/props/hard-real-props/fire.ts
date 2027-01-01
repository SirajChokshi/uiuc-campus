import { Vector3, type Object3D } from 'three/webgpu';
import type { XZ } from '../../../../../core/data.ts';
import type { V3 } from '../../../../../core/physics.ts';
import { carryFire } from '../../../../fx/fire/missions/spots.ts';
import type { Shift } from '../../../packs/jobs/shift.ts';
import type { Thing, ThingOpts } from '../../api.ts';
import { roster, safe } from '../../jobs/enrol.ts';
import { attached } from '../frame.ts';

export const FIRE_BACK = 8;

const LOOSE = new Set(['bin', 'grill', 'table', 'chair', 'cone']);
const MODELS: [RegExp, string][] = [
  [/patio_heater/, 'lamp'], [/trashbags/, 'trashbag'], [/boxes/, 'boxes'], [/crates/, 'crate'],
  [/kegs/, 'keg'], [/chair/, 'chair'], [/sandwich_board/, 'board'],
];

export function fireHeft(form: string, model?: string): string | null {
  const known = model && MODELS.find(([re]) => re.test(model));
  if (known) return known[1];
  return LOOSE.has(form) ? form : null;
}

interface Blaze { at: XZ; src: V3; smokeAt: V3; prop?: Object3D; lift?: number }
interface Crew { fires?: Blaze[] }

const kinds = new WeakMap<object, string | null>();
const P = new Vector3(), A = new Vector3();

export const leftAs = (o: Object3D): string | null | undefined => kinds.get(o);

export function fireProp(sh: Shift<unknown>, o: Object3D, form: string, id?: string) {
  const ctx = sh.s?.ctx, r = roster(ctx);
  if (!r) return;
  safe(() => {
    const what = fireHeft(form, id && ctx.assets?.get?.(id) ? id : undefined);
    if (!what) { if (form !== 'hydrant' && form !== 'dumpster') kinds.set(o, null); return; }
    kinds.set(o, what);
    const opts: ThingOpts = { kind: 'gear', what, activity: sh.s.activity ?? null, restore: FIRE_BACK, judge: () => true };
    r.prop(o, opts);
    const fires = (sh as unknown as Crew).fires ?? [], x0 = o.position.x, y0 = o.position.y, z0 = o.position.z, yaw0 = o.rotation.y;
    let tied: { f: Blaze; x: number; z: number; sx: number; sy: number; sz: number; lift: number }[] = [], t: Thing | null = null, away = false;
    const mid = new Vector3();
    r.during(() => {
      if (!attached(o, ctx.scene)) return false;
      if (!t) {
        const found = r.real.find(o);
        if (!found || !('object' in found)) return true;
        t = found;
        tied = fires.filter((f) => f?.prop === o).map((f) => ({ f, x: f.at[0], z: f.at[1], sx: f.src.x, sy: f.src.y, sz: f.src.z, lift: f.lift ?? 1 }));
      }
      if (!t.alive) return false;
      if (!sh.s.live && t.kind === 'gear') r.prop(o, { kind: 'scenery', restore: undefined, judge: undefined });
      if (!tied.length) return sh.s.live && t.kind === 'gear';
      if (!t.down && !away) return true;
      if (!away) mid.set(0, 0.4 / (o.scale.y || 1), 0);
      away = t.down;
      let dx = 0, dy = 0, dz = 0;
      if (away) { o.updateWorldMatrix(true, false); P.copy(mid).applyMatrix4(o.matrixWorld); dx = P.x - x0; dy = P.y - y0 - 0.4; dz = P.z - z0; }
      A.set(0, away ? 1 : 0, away ? 0 : -1).applyQuaternion(o.quaternion);
      const yaw = Math.hypot(A.x, A.z) > 0.3 ? Math.atan2(-A.x, -A.z) : o.rotation.y;
      for (const q of tied) {
        const f = q.f;
        carryFire(f, yaw - yaw0, away);
        const sink = Math.min(0, Math.max(dy * 2, 0.3 - q.lift));
        f.src.y = q.sy + sink; f.smokeAt.y = f.src.y + 2.5;
        if (f.lift !== undefined) f.lift = q.lift + sink;
        f.at[0] = q.x + dx; f.at[1] = q.z + dz;
        f.src.x = f.smokeAt.x = q.sx + dx; f.src.z = f.smokeAt.z = q.sz + dz;
      }
      return true;
    });
  });
}

export function watchFireProps(sh: Shift<unknown>) {
  const crew = sh as unknown as { prop?(form: string, p: XZ, yaw: number, id?: string): Object3D; root?: Object3D };
  const stage = crew.prop;
  if (typeof stage !== 'function' || (sh.s?.activity?.kind as string | undefined) !== 'firefighter') return;
  crew.prop = (form, p, yaw, id) => {
    const o = stage.call(sh, form, p, yaw, id);
    if (o.parent && o.parent === crew.root) fireProp(sh, o, form, id);
    return o;
  };
}
