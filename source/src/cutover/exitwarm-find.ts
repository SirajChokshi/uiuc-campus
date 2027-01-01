import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { maskAhead } from '../modules/player/steadyview/fade.ts';
import { isFireMesh } from '../modules/fx/fire/warm/names.ts';
import type { Any } from './api.ts';
import { drawable } from './exitwarm-build.ts';


export const BODY = 0, HOME = 1, LINGER = 2, STREET = 3;

export interface Want { m: Any; inside: boolean; rank: number }

const caster = (m: Any) => m.count === 0 || (m.castShadow && !m.receiveShadow) || (m.geometry.isInstancedBufferGeometry && m.geometry.instanceCount === 0 && m.castShadow && !m.geometry.attributes.normal);

const EFFECTS = new Set(['fx:sprites', 'fx:decals', 'fx:chips']);
const CROWD = 5;

export function homeOf(scene: THREE.Object3D): Any {
  for (const o of scene.children as Any[]) if (o.detailOf?.here && o.name.startsWith('home:')) return o.detailOf;
  return null;
}

export const under = new WeakMap<object, Any>();

export function bodyOf(ctx: Ctx): Any[] {
  const me: Any = ctx.services.player?.character, out: Any[] = [];
  if (!me?.object) return out;
  const model = me.member?.model;
  const g: Any = (model?.levels?.length && typeof me.want === 'function' ? me.want(model, me.tier?.hero ?? 0) : null) ?? me.shown ?? me.bands?.[0];
  if (!g) return out;
  maskAhead(g);
  g.traverse((o: Any) => { if (drawable(o, ctx.camera) && !caster(o)) { under.set(o, me.holder ?? me.object); out.push(o); } });
  return out;
}

const ball = new THREE.Sphere(), eye = new THREE.Vector3();
function gap(m: Any) {
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
  ball.copy((m.isInstancedMesh && m.boundingSphere) || g.boundingSphere).applyMatrix4(m.matrixWorld);
  return Math.max(0, ball.center.distanceTo(eye) - ball.radius);
}

export function outsideOf(ctx: Ctx, e: Any): Any[] {
  const model: Any = e.lods?.[0]?.obj ?? e.model;
  if (!model) return [];
  const p = ctx.services.player?.position ?? ctx.camera.position;
  eye.set(p.x, p.y + 1.6, p.z);
  let best = Infinity;
  for (const q of e.entrances ?? []) {
    const d = Math.hypot(q.at[0] - p.x, q.at[1] - p.z);
    if (d < best) { best = d; eye.set(q.at[0], (q.y ?? p.y) + 1.6, q.at[1]); }
  }
  const floors = new Map<Any, boolean>(), leaves = new Set<Any>();
  for (const l of e.levels ?? []) floors.set(l.o, l.s === e.spec?.floors?.[0]);
  for (const l of e.leaves ?? []) leaves.add(l.o);
  model.updateWorldMatrix(true, true);
  const list: { m: Any; k: number }[] = [];
  const walk = (o: Any, inner: boolean) => {
    const floor = floors.get(o);
    if (floor === false || (floor === undefined && !o.visible && o !== model && !leaves.has(o))) return;
    inner ||= floor === true;
    if (drawable(o, ctx.camera) && !caster(o)) list.push({ m: o, k: gap(o) + (inner ? 20 : 0) });
    for (const c of o.children) walk(c, inner);
  };
  walk(model, false);
  return list.sort((a, b) => a.k - b.k).map((x) => x.m);
}

export function streetOf(ctx: Ctx, crowds: Any[]): { effects: Any[]; rest: Any[] } {
  const effects: Any[] = [], rest: Any[] = [], cam = ctx.camera;
  for (const root of ctx.scene.children as Any[]) {
    if (root.name === 'fx') { for (const m of root.children) if ((EFFECTS.has(m.name) || isFireMesh(m.name)) && drawable(m, cam)) effects.push(m); }
    else if (root.name === 'squirrels' || root.name === 'wildlife') {
      for (const m of root.children) if (drawable(m, cam) && !caster(m)) rest.push(m);
    }
  }
  for (const m of crowds.slice(0, CROWD)) if (drawable(m, cam) && !caster(m)) rest.push(m);
  return { effects, rest };
}

export function wanted(ctx: Ctx, o: { home: Any; fresh: boolean; lingers: boolean; crowds: Any[] }): Want[] {
  const out: Want[] = [];
  const add = (list: Any[], inside: boolean, rank: number) => { for (const m of list) out.push({ m, inside, rank }); };
  const body = o.fresh || o.lingers ? bodyOf(ctx) : [];
  const street = o.fresh || o.lingers ? streetOf(ctx, o.fresh ? o.crowds : []) : { effects: [], rest: [] };
  if (o.fresh) add(body, false, BODY);
  if (o.home) add(outsideOf(ctx, o.home), false, HOME);
  if (o.lingers) { add(body, true, LINGER); add(street.effects, true, LINGER); }
  if (o.fresh) { add(street.effects, false, STREET); add(street.rest, false, STREET); }
  return out;
}
