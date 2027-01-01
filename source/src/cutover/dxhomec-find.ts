import * as THREE from 'three/webgpu';
import { folkShade, ownBody } from '../core/dxhomec.ts';
import { rankOf } from '../core/prepare-ahead.ts';
import { maskAhead } from '../modules/player/steadyview/fade.ts';
import { castFor } from '../modules/characters/climb/player/thrift.ts';
import { shadeKind } from '../modules/characters/hillclimb/fzdrive-pipes.ts';
import { lighten } from '../modules/characters/thinner.ts';
import type { Any } from './api.ts';


const SPARED = /^(home:|env[.:]|(vehicles|transit|streetlife|weather)([.:]|$)|interior|squirrels$|wildlife$|peek|portal|propfx|glass-|fx$|activities$)/;
const PEOPLE = 25, LOOSE = 40, QUEST = 400;
const NEXT = 6;

export interface Wanted { m: Any; k: number; shade: boolean; view: boolean; pass?: boolean }

const usable = (m: Any) => !!m.isMesh && !m.isBatchedMesh && !!m.material && m.material.visible !== false && !!m.geometry?.attributes?.position &&
  m.geometry.attributes.position.count > 0 && !(m.isInstancedMesh && !m.count);
const shadeOnly = (m: Any) => m.count === 0 || (!!m.geometry.isInstancedBufferGeometry && m.geometry.instanceCount === 0 && m.onBeforeShadow !== THREE.Object3D.prototype.onBeforeShadow);
const idle = (m: Any) => !!m.geometry.isInstancedBufferGeometry && m.geometry.instanceCount === 0 && !shadeOnly(m);

export function wayIn(home: Any, x: number, y: number, z: number) {
  let way = -1, d = Infinity;
  home.entrances.forEach((q: Any, i: number) => {
    const gap = Math.hypot(q.at[0] - x, q.at[1] - z) + Math.max(0, Math.abs((q.doorY ?? y) - y) - 3);
    if (gap < d) { d = gap; way = i; }
  });
  if (way < 0) return null;
  const spec = home.spec, q = spec.entrances[way];
  const floor = [...spec.floors].reverse().find((f: Any) => q.p[1] > f.y - 0.5) ?? spec.floors[0];
  const fx = -Math.sin(q.yaw), fz = -Math.cos(q.yaw);
  const at = way ? home.W([q.p[0] - fx * 1.5, q.p[1], q.p[2] - fz * 1.5]) : home.W(spec.inside.p);
  const yaw = home.entrances[way].yaw;
  return { way, d, floor, eye: new THREE.Vector3(at.x, at.y + 1.6, at.z), look: new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)) };
}

export function wanted(ctx: Any, home: Any, at: NonNullable<ReturnType<typeof wayIn>>, whole = true): Wanted[] {
  const out: Wanted[] = [], me = ctx.services.player?.character?.object;
  const kinds = new Set<string>();
  let inside = true;
  const add = (m: Any, k: number, shade = false, view = true) => {
    if (!usable(m) || idle(m)) return;
    const only = shadeOnly(m) || !view;
    if (only && !shade) return;
    out.push({ m, k, shade, view: !only, pass: inside });
  };
  const person = (m: Any, k: number, view = true) => {
    if (!usable(m) || idle(m)) return;
    const mat = m.material;
    let shade = false;
    if (!Array.isArray(mat) && !mat.transparent) {
      const kind = `${shadeKind(mat, m.geometry)}|${m.userData.side ?? ''}|${!!m.geometry.isInstancedBufferGeometry}`;
      shade = !kinds.has(kind);
      kinds.add(kind);
    }
    if (shade && !shadeOnly(m)) lighten(m);
    add(m, k, shade, view);
  };
  const model = home.model;
  const levels = new Map<Any, Any>((home.levels ?? []).map((l: Any) => [l.o, l.s]));
  const leaves = new Set<Any>((home.leaves ?? []).map((l: Any) => l.o));
  const late: ReadonlySet<Any> | undefined = home.dressing?.lateCasters;
  if (model && whole) {
    model.updateWorldMatrix(true, true);
    const walk = (o: Any, more: number) => {
      const s = levels.get(o);
      if (s) {
        const off = Math.abs(s.level - at.floor.level);
        if (off > 1) return;
        more = off * NEXT;
      } else if (o !== model && !o.visible && !leaves.has(o)) return;
      add(o, more + (o.isMesh && usable(o) ? rankOf(o, at.eye, at.look) : 0), !!o.castShadow || !!late?.has(o));
      for (const c of o.children) walk(c, more);
    };
    walk(model, 0);
    const lods = new Set((home.lods ?? []).map((l: Any) => l.obj));
    for (const c of home.group.children) if (!lods.has(c) && c !== model && c.visible) c.traverseVisible((o: Any) => add(o, NEXT, !!o.castShadow));
  }
  inside = false;
  for (const root of ownBody.roots?.() ?? []) root.traverse((o: Any) => add(o, 4));
  const people = (root: Any, k: number) => root.traverse((o: Any) => {
    if (!usable(o)) return;
    if (!root.visible || !shown(o, root)) { if (shadeOnly(o)) person(o, k, false); return; }
    person(o, k);
  });
  if (me) {
    maskAhead(me);
    const holder = ctx.services.player.character.shown;
    if (holder) {
      const seen = new Set<Any>(holder.parent?.children.filter((o: Any) => o.visible));
      const c = castFor(holder);
      if (c) { c.visible = seen.has(c); person(c, 3, false); }
    }
    people(me, 3);
  }
  for (const root of ctx.scene.children as Any[]) {
    if (root === me || root.isLight || SPARED.test(root.name)) continue;
    if (root.name === 'character' || root.name.startsWith('crowd')) {
      if (!root.visible && root.name === 'character') continue;
      if (root.name === 'character' && Math.hypot(root.position.x - at.eye.x, root.position.z - at.eye.z) > PEOPLE) continue;
      people(root, 8);
      continue;
    }
    const quest = root.name.startsWith('quest:');
    if (!root.visible && !quest) continue;
    if (!root.name) continue;
    const loose = (o: Any) => {
      if (!usable(o)) return;
      const k = rankOf(o, at.eye, at.look);
      if (k > (quest ? QUEST : LOOSE)) return;
      add(o, (quest ? 1 : 15) + k * 0.01);
    };
    if (quest) root.traverse(loose); else root.traverseVisible(loose);
  }
  for (const o of folkShade.meshes ?? []) person(o, 6, false);
  return out.sort((a, b) => a.k - b.k);
}

const shown = (o: Any, top: Any) => { for (; o && o !== top; o = o.parent) if (!o.visible) return false; return true; };
