import * as THREE from 'three/webgpu';
import { pacingOf } from '../core/pipelines.ts';
import { isFireMesh } from '../modules/fx/fire/warm/names.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { outdoorMover, TRAFFIC, type Around } from './doorlight-movers.ts';
import { isFloor } from './doorprep.ts';
import { isOwnCaster } from './doorprep-people.ts';
import { empty, usable } from './dxhitchb-build.ts';
import type { Seen } from './dxhitchb-view.ts';
import { bodyOf, under } from './exitwarm-find.ts';
import { isWildlife } from './wildlife-street.ts';


export const MOVERS = 0, THRESHOLD = 1, STREET = 2, FADES = 3;
export interface Want { m: Any; inside: boolean; rank: number; fade?: boolean; host?: Any }

const PEOPLE = /^(character|crowd)([.:]|$)/;
const EFFECTS = new Set(['fx:sprites', 'fx:decals', 'fx:chips']);
const INSIDE = /^(authored:|interior:|walkin|world:under|crowd:inside|firstperson)/;
const CLOSE = 25;
const FAR = 150;

const ball = new THREE.Sphere(), eye = new THREE.Vector3();
function gap(m: Any) {
  if (!m.frustumCulled || m.geometry.isInstancedBufferGeometry || empty(m)) return 0;
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
  ball.copy((m.isInstancedMesh && m.boundingSphere) || g.boundingSphere).applyMatrix4(m.matrixWorld);
  return Math.max(0, ball.center.distanceTo(eye) - ball.radius);
}

export function wanted(ctx: Ctx, seen: Seen, way: { x: number; y: number; z: number } | null): Want[] {
  const list: Want[] = [], cam = ctx.camera, pace = pacingOf(ctx.renderer), scene = ctx.scene;
  const body = (ctx.services.player as Any)?.character?.object;
  const env: Any = ctx.services.env, hidden: Set<string> | undefined = env.movers?.outside?.hidden;
  const animals = !!cut.notes.wildlifeStreet?.on;
  const p = way ?? ctx.services.player?.position ?? cam.position;
  eye.set(p.x, p.y + 1.6, p.z);
  const add = (m: Any, inside: boolean, rank: number, more?: Partial<Want>) => { list.push({ m, inside, rank, ...more }); };
  const street: { m: Any; k: number }[] = [], people: Any[] = [], close: Any[] = [];

  seen.sides((side, door, roots) => {
    const A: Around = { spec: door?.spec ?? {}, body, holds: door?.holds ?? door?.spec?.holds, side: (o) => side(o) as Any, interior: (o) => roots.includes(o) };
    for (const root of scene.children as Any[]) {
      const name: string = root.name ?? '', u = root.userData ?? {};
      if (root.isLight || root === body || roots.includes(root) || INSIDE.test(name) || isFloor(root) || u.walkinInside || u.walkinLeaf || hidden?.has(name)) continue;
      const k = side(root);
      if (k === 'inside' || k === 'none') continue;
      const markers = name === 'activities', fx = name === 'fx', animal = isWildlife(root), quest = name.startsWith('quest');
      const crowd = /^crowd([.:]|$)/.test(name) && !isOwnCaster(root);
      const mover = TRAFFIC.test(name) || crowd || (animals && animal) || outdoorMover(root, A);
      const idle = markers || fx || animal;
      if (!root.visible && !idle && !mover && !quest) continue;
      const walk = (o: Any, shown: boolean) => {
        shown = shown && o.visible;
        if (usable(o, cam) && (!fx || EFFECTS.has(o.name) || isFireMesh(o.name) || (shown && !empty(o)))) {
          const out = seen.drawn.get(o) === o.material, housed = seen.housed.get(o) === o.material, drew = out || housed || !!pace?.drew(o);
          const live = shown && !empty(o);
          if (live || idle || (crowd && (!o.castShadow || o.receiveShadow || drew)) || (drew && (PEOPLE.test(name) || quest))) {
            if (mover) {
              if (PEOPLE.test(name)) {
                if (!out) people.push(o);
                if (live && name === 'character' && gap(o) < CLOSE) close.push(o);
              } else if (!out) add(o, false, MOVERS);
            } else {
              const d = gap(o);
              if (d <= FAR || quest || idle) {
                if (!housed && (idle || quest || out)) add(o, true, THRESHOLD);
                if (!out) street.push({ m: o, k: d - (housed ? 1000 : 0) - (quest || idle ? 500 : 0) });
              }
            }
          }
        }
        for (const c of o.children) walk(c, shown);
      };
      walk(root, true);
    }
  });

  people.sort((a, b) => gap(a) - gap(b));
  for (const m of people) add(m, false, MOVERS);
  for (const m of bodyOf(ctx)) add(m, false, STREET, { host: under.get(m) });
  street.sort((a, b) => a.k - b.k);
  for (const { m } of street) add(m, false, STREET);
  close.sort((a, b) => gap(a) - gap(b));
  for (const m of close) add(m, false, FADES, { fade: true });
  return list;
}
