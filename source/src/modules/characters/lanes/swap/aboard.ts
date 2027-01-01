const VEHICLE = /^(drive|ride|car_|bus_(board|enter|exit|climb|sit|ride|stand)|truck_(enter|exit|climb|ride)|mount|dismount|alight|board|jack_(pull|struggle|resist|yield|push)|passenger|pedal|skate|bike_|scooter|moto)/;
const seen = new WeakMap<object, boolean>(), bodies = new WeakSet<object>(), anims = new WeakSet<object>();
let noted = false;
interface Clip { clip: { name: string; door?: unknown } }
interface Moving { cur?: Clip; leaving?: Clip | null; faded?: Clip | null; rowA?: number; rowB?: number; alighting?: boolean }

let last: object | null = null, lastOf = false;
function of(c: Clip | null | undefined) {
  if (!c) return false;
  const k = c.clip;
  if (k === last) return lastOf;
  let v = seen.get(k);
  if (v === undefined) seen.set(k, (v = !!k.door || VEHICLE.test(k.name)));
  last = k; lastOf = v;
  return v;
}

export function aboard(a: Moving | null | undefined) {
  if (!a) return false;
  const c = a.cur, f = a.faded;
  if (of(c) || a.alighting || (noted && anims.has(a))) return true;
  return f !== c && ((!!a.leaving && of(a.leaving)) || (a.rowA !== a.rowB && of(f)));
}
export const isAboard = (m: { anim?: Moving }) => (noted && bodies.has(m)) || aboard(m.anim);
export const notedAboard = (m: object) => noted && bodies.has(m);
export function noteAboard(m: { anim?: Moving }, on: boolean) {
  if (on) { bodies.add(m); noted = true; if (m.anim) anims.add(m.anim); }
  else if (noted) { bodies.delete(m); if (m.anim) anims.delete(m.anim); }
}
