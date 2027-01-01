import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import type { HudService } from '../../hud/api.ts';
import { inSight } from '../packs/story/sight.ts';

export const DOWN = 0.2, UP = 0.35;
const PATIENCE = 1;
const SPAN = 12, FAR = 120;

type Screen = Pick<HudService, 'fade'>;
interface Pose { o: THREE.Object3D; at: THREE.Vector3; turn: THREE.Quaternion; was?: { at: THREE.Vector3; turn: THREE.Quaternion } }

const pose = (o: THREE.Object3D): Pose => ({ o, at: o.position.clone(), turn: o.quaternion.clone() });

export function setInSight(ctx: Ctx, at: XZ) {
  if (inSight(ctx, at, FAR)) return true;
  for (const [x, z] of [[SPAN, 0], [-SPAN, 0], [0, SPAN], [0, -SPAN]]) if (inSight(ctx, [at[0] + x, at[1] + z], FAR)) return true;
  return false;
}

interface Dip { screen: Screen; root: THREE.Object3D; t: number; swap: () => void; held: Pose[]; off: (() => void)[] }
let dip: Dip | null = null;

function land(d: Dip, lift = true) {
  if (dip !== d) return;
  dip = null;
  for (const f of d.off) f();
  for (const h of d.held) if (h.was) { h.o.position.copy(h.was.at); h.o.quaternion.copy(h.was.turn); h.o.updateMatrixWorld(); }
  d.swap();
  if (lift) void d.screen.fade(0, UP);
}

function start(ctx: Ctx, screen: Screen, root: THREE.Object3D, swap: () => void, held: Pose[] = []) {
  if (dip) land(dip, false);
  const d: Dip = { screen, root, t: 0, swap, held, off: [] };
  dip = d;
  for (const e of ['activity:start', 'player:teleport', 'player:died', 'police:busted'] as const) d.off.push(ctx.events.on(e, () => land(d)));
  void d.screen.fade(1, DOWN).then(() => {
    land(d, covered());
  }, () => land(d));
  return d;
}

const able = (ctx: Ctx) => !!ctx.services.hud && !!ctx.events && !ctx.services.player.dead && ctx.state.health > 0;

export function raiseSet(ctx: Ctx, screen: Screen, root: THREE.Object3D, at: XZ) {
  if (!able(ctx) || covered() || !setInSight(ctx, at)) return;
  root.visible = false;
  start(ctx, screen, root, () => { root.visible = true; });
}

export function awaitDark(root: THREE.Object3D, dark: Promise<unknown>) {
  const d = dip;
  if (d?.root !== root) return dark;
  dip = null;
  for (const f of d.off) f();
  return dark.then(d.swap, d.swap);
}

export function keepSet(ctx: Ctx, screen: Screen, kit: { root: THREE.Object3D; dispose(): void }, at: XZ, cast: readonly { c: { object: THREE.Object3D; dispose(): void } }[], framed: boolean) {
  return strikeSet(ctx, screen, kit.root, at, () => {
    for (const { c } of cast) { c.object.removeFromParent(); c.dispose(); }
    kit.dispose();
  }, framed);
}

export function strikeSet(ctx: Ctx, screen: Screen, root: THREE.Object3D, at: XZ, clear: () => void, framed = false) {
  if (dip?.root === root) land(dip);
  const P = ctx.services.player;
  if (!root.visible || !able(ctx) || covered() || (ctx.services.police?.level ?? 0) > 0 || !(framed || setInSight(ctx, at))) return false;
  root.name = `${root.name}-leaving`;
  const held = framed ? [pose(ctx.camera), ...(P.character?.object ? [pose(P.character.object)] : [])] : [];
  start(ctx, screen, root, clear, held);
  return true;
}

export function tendDip(dt: number) {
  const d = dip;
  if (!d) return;
  if ((d.t += dt) > PATIENCE) { land(d); return; }
  for (const h of d.held) {
    h.was ??= { at: new THREE.Vector3(), turn: new THREE.Quaternion() };
    h.was.at.copy(h.o.position); h.was.turn.copy(h.o.quaternion);
    h.o.position.copy(h.at); h.o.quaternion.copy(h.turn);
    h.o.updateMatrixWorld();
  }
}
