import type { V3 } from '../../../core/physics.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import { isCharacter, showing, swap, type Adapter } from './adapter.ts';
import type { LentSource } from './api.ts';

type Any = Record<string, any>;
const BODIES = ['character', 'ch', 'body', 'char', 'figure'];
const PAIRS = ['at', 'pos'];

export const isActor = (a: unknown): a is Actor => !!a && typeof a === 'object' && !!(a as Actor).ped && typeof (a as Actor).walkTo === 'function';
const isV3 = (v: unknown): v is V3 => !!v && typeof (v as V3).x === 'number' && typeof (v as V3).z === 'number' && typeof (v as V3).y === 'number';
const isPair = (v: unknown): v is [number, number] => Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number';

export const actorIn = (o: object): Actor | null => (isActor((o as Any).actor) ? (o as Any).actor : null);

const away = (o: Any) => !!(o.vehicle || o.seat || o.hidden === true || o.gone === true || o.removed === true);

export function figureOf(o: object): { src: LentSource; extra?: (b: Adapter) => () => void } | null {
  if (isCharacter(o)) return { src: { character: o } };
  const w = o as Any, key = BODIES.find((k) => isCharacter(w[k]));
  if (!key) return null;
  const pair = PAIRS.find((k) => isPair(w[k])), v3 = isV3(w.position) ? (w.position as V3) : null;
  const at: V3 = { x: 0, y: 0, z: 0 };
  let held = false, was: Anim | undefined, mine: (() => void) | null = null;
  const lends = 'lent' in w && typeof w.unlend === 'function';
  const src: LentSource = {
    character: () => w[key] as Character | null,
    id: typeof (w.ped as Ped | undefined)?.id === 'number' ? w.ped.id : undefined,
    position: at,
    get yaw() {
      const c = w[key] as Character | null;
      if (!held) {
        if (v3) { at.x = v3.x; at.y = v3.y; at.z = v3.z; } else if (c) { at.x = c.object.position.x; at.y = c.object.position.y; at.z = c.object.position.z; }
        if (pair) { at.x = w[pair][0]; at.z = w[pair][1]; if (!v3 && typeof w.y === 'number') at.y = w.y; }
      }
      return typeof w.yaw === 'number' ? w.yaw : c?.object.rotation.y ?? 0;
    },
    place(p, yaw) {
      if (v3) { v3.x = p.x; v3.y = p.y; v3.z = p.z; }
      if (pair && isPair(w[pair])) { w[pair][0] = p.x; w[pair][1] = p.z; }
      if (typeof w.y === 'number') w.y = p.y;
      if (typeof w.yaw === 'number') try { w.yaw = yaw; } catch {   }
    },
    alive: () => !away(w) && !(lends && w.lent && w.lent !== mine),
    rest: () => was ?? 'idle',
  };
  const extra = (b: Adapter) => {
    held = true; was = showing(b.character()!);
    if (lends) {
      w.lent = mine = () => b.release();
      return () => { held = false; if (w.lent === mine) w.unlend(); mine = null; };
    }
    const undo = typeof w.update === 'function' ? swap(w, 'update', () => () => {}) : null;
    return () => { held = false; undo?.(); };
  };
  return { src, extra };
}

export function holdWrapper(o: object, a: Actor) {
  const w = o as Any, pair = PAIRS.find((k) => isPair(w[k]));
  if (!pair || typeof w.update !== 'function') return null;
  const undo = swap(w, 'update', () => () => {});
  const sync = () => {
    const p = a.position;
    if (isPair(w[pair])) { w[pair][0] = p.x; w[pair][1] = p.z; }
    if (isV3(w.position) && w.position !== p) { w.position.x = p.x; w.position.y = p.y; w.position.z = p.z; }
    if (typeof w.y === 'number') w.y = p.y;
    try { w.yaw = a.yaw; } catch {   }
  };
  return { sync, free: undo };
}
