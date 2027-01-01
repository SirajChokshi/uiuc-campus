import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Area, QuestSet, QuestWorld, SetOpts } from '../api.ts';
import { questWorld } from '../index.ts';

export interface Gear {
  props: { root: THREE.Group; seal(): void; rewind(part?: (o: THREE.Object3D) => void): void; hush(): void; dispose(): void };
  offs: (() => void)[];
}
interface Built { props: Gear['props']; gear: Gear; sealGear(): void; shelve(): void }

export const venueKey = (id: string) => `pastimes:${id.replace(/^pastimes-/, '')}`;
export const venueOpts = (id: string, at: XZ, r = 30): SetOpts => ({ key: venueKey(id), area: { at, r }, layout: `${Math.round(at[0])},${Math.round(at[1])}` });

export function standIn(h: PackHost, id: string, color: string, set: QuestSet): Session {
  const own: Record<string, unknown> = {
    activity: { id }, color, icon: 'intro', data: { gear: set }, live: false, retried: false, bonus: 0,
    cleanup() {}, cleanupStep() {}, on() { return () => {}; }, say() {}, hush() {}, fail() {},
  };
  const s = Object.create(h);
  for (const k in own) Object.defineProperty(s, k, { value: own[k], writable: true, enumerable: true, configurable: true });
  return s as Session;
}

const keepGear = (set: QuestSet, make: () => Gear, rest?: () => void) => set.keep<Gear>('gear', {
  build: make,
  rest: (g) => { g.props.hush(); rest?.(); },
  drop: (g) => { for (const f of g.offs.splice(0)) f(); g.props.dispose(); },
});

export function takeGear(ctx: Ctx, o: SetOpts, make: () => Gear, rest: () => void) {
  const w = questWorld(ctx), set = w.take(o), stood = !!set.get('gear'), gear = keepGear(set, make, rest);
  if (stood) gear.props.rewind((q) => { if (q.visible && q.parent) w.unseen([q.position.x, q.position.z], () => q.removeFromParent(), 0.5); else q.removeFromParent(); });
  if (gear.props.root.parent !== set.root) set.root.add(gear.props.root);
  return { set, gear };
}

export function furnish(set: QuestSet, h: PackHost, id: string, color: string, make: (s: Session) => Built) {
  if (set.get('gear')) return;
  const st = make(standIn(h, id, color, set));
  set.root.add(st.props.root);
  st.sealGear();
  st.shelve();
  keepGear(set, () => st.gear);
  st.props.hush();
}

export function fixture(w: QuestWorld, o: SetOpts, id: string, color: string, make: (s: Session) => Built) {
  let failed = false;
  return w.fixture({ ...o, activity: id, open: () => !failed && !w.find(o.key)?.held, stage: (set, h) => {
    try { furnish(set, h, id, color, make); } catch (e) { failed = true; throw e; }
  } });
}

export function clearGround(set: QuestSet, ground: Area, crowd = 0.7) {
  set.clear({ people: 0 }, ground);
  const mid = 'at' in ground ? ground.at : ground.path[0];
  set.clear({ people: crowd, traffic: 0.6 }, { at: mid, r: 150 });
}
