import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import type { Anim, Appearance, Character } from './api.ts';
import { Wardrobe } from './authored.ts';
import { HandItems } from './held.ts';
import { Rig } from './rig.ts';

type Loose = any;

export function stage(ctx: Ctx) {
  const s = ctx.services;
  s.hud.setVisible(false);
  s.player.setLocked(true);
  s.player.character.object.visible = false;
  if (s.pedestrians) s.pedestrians.density = 0;
  const O = new THREE.Vector3(s.player.position.x, 600, s.player.position.z);
  const root = new THREE.Group(); root.position.copy(O); ctx.scene.add(root);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(400, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: 0x77736c, roughness: 0.95 }));
  floor.receiveShadow = true; root.add(floor);
  const sun = s.env?.sunDirection ?? new THREE.Vector3(0.5, 0.7, 0.4);
  root.rotation.y = Math.atan2(-sun.x, -sun.z) + 0.6; root.updateMatrixWorld(true);
  if (!s.env) { const l = new THREE.DirectionalLight(0xffffff, 2); l.position.copy(sun); ctx.scene.add(l); }
  const T: Loose = ((window as Loose).T = { stage: root, items: [], crowd: null });
  const aim = () => { ctx.camera.position.copy(root.localToWorld(new THREE.Vector3(...T.from))); ctx.camera.up.set(0, 1, 0); ctx.camera.lookAt(root.localToWorld(new THREE.Vector3(...T.to))); ctx.camera.fov = T.fov; ctx.camera.updateProjectionMatrix(); ctx.camera.updateMatrixWorld(); };
  const render = ctx.render;
  ctx.render = () => { aim(); render(); };
  T.clear = () => { T.items.forEach((c: Character) => c.dispose()); T.items = []; T.crowd?.dispose(); T.crowd = null; };
  T.add = (app: Appearance, x: number, z: number, yaw = 0, anim: Anim = 'idle', speed?: number) => {
    const c = s.characters.create(app); c.object.position.set(x, 0, z); c.object.rotation.y = yaw; c.play(anim, speed); root.add(c.object); T.items.push(c); return c;
  };
  T.view = (x: number, y: number, z: number, tx: number, ty: number, tz: number, fov = 40) => { T.from = [x, y, z]; T.to = [tx, ty, tz]; T.fov = fov; aim(); };
  T.view(0, 1, -5, 0, 1, 0);
}

export async function synthetic(ctx: Ctx, host: Loose) {
  const A = ctx.assets, src = A.find('characters').filter((e) => e.extra?.role === 'student' && (e.extra?.season ?? 'any') === 'any')[0];
  if (!src || !host?.R?.wardrobe.models.length) return null;
  const R = host.R, e = { ...src, id: 'synthetic_tint', maps: { tint_mask: 'synthetic_mask' },
    extra: { ...src.extra, season: 'any', tint: { material: 'body', channels: { r: { slot: 'top', base_color: '#7a5a50' }, g: { slot: 'bottom', base_color: '#505868' } }, palette: { top: ['#228833'] } } } };
  const px = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) { px[i * 4 + (i < 2048 ? 0 : 1)] = 255; px[i * 4 + 3] = 255; }
  const tex = new THREE.DataTexture(px, 64, 64); tex.needsUpdate = true;
  const mug = new THREE.Scene(); mug.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.16), new THREE.MeshStandardMaterial({ color: 0xd04020 })));
  const item = { id: 'synthetic_mug', name: 'mug', category: 'props', path: 'mug.glb', extra: { held_item: 'cup' } };
  const fake: Loose = { entries: new Map([[item.id, item]]), get: (id: string) => (id === item.id ? item : undefined), find: () => [e], texture: async () => tex, gltf: (id: string, l: number) => (id === item.id ? Promise.resolve({ scene: mug }) : A.gltf(src.id, l)) };
  const w = new Wardrobe(), rig = new Rig(R.joints);
  await w.init(fake, rig, 1, 1);
  const m = w.models[0]; if (!m) return null;
  m.common = false; R.wardrobe.models.push(m);
  R.items = new HandItems(); await R.items.init(fake, ['cup']);
  for (const k of [...R.cache.keys()]) if (/^.h:/.test(k)) R.cache.delete(k);
  return m.id;
}

export function hold(c: Loose) {
  const a = c.m.anim;
  a.enliven = () => {}; a.fidget = null; a.endShot(); a.time = 0; a.fade = 1;
  if (c.live) c.posed = false;
}
