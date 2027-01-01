import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import { MATERIAL_KEYS, type MaterialLookup, type MaterialOpts } from './api.ts';
import { SURFACES } from './surface.ts';

function environment() {
  const w = 256, h = 128, d = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = 1 - (y / h) * 2, u = x / w, o = (y * w + x) * 4;
    const sky = v > 0, k = sky ? 0.5 + 0.5 * (1 - v) : 0.18;
    const band = sky && v < 0.25 && Math.sin(u * 40) + Math.sin(u * 17) > 0.6 ? 0.35 : 1;
    d[o] = (sky ? 0.55 + 0.4 * (1 - v) : 0.9) * k * band; d[o + 1] = (sky ? 0.7 + 0.25 * (1 - v) : 0.85) * k * band; d[o + 2] = (sky ? 1 : 0.8) * k * band; d[o + 3] = 1;
  }
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.LinearSRGBColorSpace; t.needsUpdate = true;
  return t;
}

let gameRender: (() => void) | undefined;

function stage(ctx: Ctx) {
  gameRender ??= ctx.render;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1c1e22);
  scene.environment = environment();
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xfff1e0, 3.2);
  scene.add(sun);
  ctx.ui.replaceChildren();
  return { scene, sun };
}

function plane(w: number, h: number, ox = 0, oy = 0) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w + ox, uv.getY(i) * h + oy);
  return g;
}

function label(ctx: Ctx, text: string, x: number, y: number) {
  const d = document.createElement('div');
  d.textContent = text;
  d.style.cssText = `position:absolute;left:${x}px;top:${y}px;font:600 12px system-ui;color:#fff;background:#000a;padding:1px 5px;border-radius:3px`;
  ctx.ui.append(d);
}

export interface Cell { key: string; opts?: MaterialOpts; label?: string; span?: number; from?: MaterialLookup }

export function sheet(ctx: Ctx, cells: Cell[] = MATERIAL_KEYS.map((key) => ({ key })), cols = 8) {
  const { scene, sun } = stage(ctx);
  const W = innerWidth, H = innerHeight, rows = Math.ceil(cells.length / cols), cw = W / cols, ch = H / rows;
  const items = cells.map((c, i) => {
    const lib = c.from ?? ctx.services.materials;
    const span = c.span ?? Math.min(2.4, Math.max(0.5, lib.info(c.key).tileSize[0] * 0.8));
    const mat = lib.get(c.key, c.opts);
    const g = plane(span * 1.6, span * 1.6, i * 3.1, i * 1.7);
    if (c.opts?.vertexColors) {
      const cols4 = [1, 0.3, 0.2, 0.2, 0.5, 1, 1, 1, 1, 0.3, 0.9, 0.3];
      g.setAttribute('color', new THREE.Float32BufferAttribute(cols4, 3));
    }
    const flat = SURFACES[lib.info(c.key).key].space === 'ground';
    const group = new THREE.Group(), mesh = new THREE.Mesh(g, mat);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(span * 0.16, 32, 16), mat);
    const buv = ball.geometry.attributes.uv;
    for (let j = 0; j < buv.count; j++) buv.setXY(j, buv.getX(j) * span, buv.getY(j) * span * 0.5);
    if (c.opts?.vertexColors) ball.visible = false;
    ball.position.set(span * 0.3, -span * 0.22, span * 0.16);
    group.add(mesh, ball);
    if (flat) group.rotation.x = -Math.PI / 2;
    const cam = new THREE.PerspectiveCamera(35, cw / ch, 0.01, 100);
    cam.position.set(0, -span * 0.45, span * 1.45);
    cam.lookAt(0, 0, 0);
    group.add(cam);
    const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
    label(ctx, c.label ?? c.key, x + 4, y + 4);
    return { group, cam, x, y };
  });
  ctx.render = () => {
    const r = ctx.renderer;
    r.setScissorTest(true);
    for (const it of items) {
      scene.add(it.group);
      sun.position.set(-1, 0.55, 0.5).applyEuler(it.group.rotation);
      r.setViewport(it.x, it.y, cw - 2, ch - 2); r.setScissor(it.x, it.y, cw - 2, ch - 2);
      r.render(scene, it.cam);
      scene.remove(it.group);
    }
    r.setScissorTest(false); r.setViewport(0, 0, W, H);
  };
}

let set: THREE.Group | undefined;
export function corner(ctx: Ctx, view: 'near' | 'far' = 'near') {
  gameRender ??= ctx.render;
  ctx.ui.replaceChildren();
  set?.removeFromParent();
  const scene = (set = new THREE.Group()), M = ctx.services.materials, P = ctx.services.player.position;
  scene.position.set(P.x, P.y + 150, P.z);
  const sd = ctx.services.env.sunDirection;
  scene.rotation.y = Math.atan2(sd.x, sd.z) + 0.8;
  ctx.scene.add(scene);
  const add = (key: string, w: number, h: number, x: number, y: number, z: number, flat = false, ry = 0, opts?: MaterialOpts) => {
    const m = new THREE.Mesh(plane(w, h), M.get(key, opts));
    m.position.set(x, y, z);
    if (flat) m.rotation.x = -Math.PI / 2; else m.rotation.y = ry;
    m.castShadow = !flat; m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  add('asphalt', 200, 12, 0, 0, 10, true);
  add('sidewalk', 200, 3.05, 0, 0.01, 2.5, true);
  add('grass', 200, 200, 0, -0.01, 0, true);
  add('pavers', 3, 8, -2, 0.012, -3, true);
  add('brick_red', 30, 12, 10, 6, -8);
  add('limestone', 30, 1.2, 10, 0.6, -7.95);
  add('limestone', 30, 0.5, 10, 11.5, -7.95);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) add('glass_dark', 1.3, 2.2, -2 + i * 3.5, 3 + j * 3.2, -7.97);
  const roof = add('roof_slate', 30, 6, 10, 14, -10.2); roof.rotation.x = -0.85;
  add('limestone', 14, 10, -16, 5, -10);
  add('siding', 10, 7, 34, 3.5, -8, false, 0, { color: '#7d8f99' });
  add('mulch', 20, 1.5, 12, 0.012, -7.2, true);
  scene.updateMatrixWorld(true);
  const eye = scene.localToWorld(view === 'near' ? new THREE.Vector3(-6, 1.7, 6) : new THREE.Vector3(-30, 22, 40));
  const at = scene.localToWorld(view === 'near' ? new THREE.Vector3(2, 2.2, -8) : new THREE.Vector3(5, 2, -4));
  ctx.render = () => { ctx.camera.position.copy(eye); ctx.camera.lookAt(at); ctx.camera.updateMatrixWorld(); gameRender!(); };
}

let held: { release(): void }[] = [];
export async function relief(ctx: Ctx, wall = 'brick_red', ground = 'pavers', mode: 'none' | 'parallax' | 'displace' = 'parallax', dist = 1.6) {
  gameRender ??= ctx.render;
  ctx.ui.replaceChildren();
  set?.removeFromParent();
  const scene = (set = new THREE.Group()), M = ctx.services.materials, P = ctx.services.player.position;
  scene.position.set(P.x, P.y + 150, P.z);
  const sd = ctx.services.env.sunDirection;
  scene.rotation.y = Math.atan2(sd.x, sd.z) + 1.1;
  ctx.scene.add(scene);
  const segs = mode === 'displace' ? 400 : 2;
  const add = async (key: string, flat: boolean) => {
    const s = M.surface(key), g = new THREE.PlaneGeometry(6, 4, segs * 1.5, segs), a = g.attributes.uv;
    for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * 6, a.getY(i) * 4);
    const m = new THREE.Mesh(g, s.material({ relief: mode, spacing: 0.01 }));
    m.receiveShadow = true;
    if (flat) m.rotation.x = -Math.PI / 2; else m.position.set(0, 2, -2);
    scene.add(m);
    held.push(s);
    await s.load();
  };
  const old = held; held = [];
  await Promise.all([add(wall, false), add(ground, true)]);
  for (const h of old) h.release();
  scene.updateMatrixWorld(true);
  const eye = scene.localToWorld(new THREE.Vector3(-dist * 0.8, dist * 0.7, -2 + dist)), at = scene.localToWorld(new THREE.Vector3(0.3, 0.35, -2));
  ctx.render = () => { ctx.camera.position.copy(eye); ctx.camera.lookAt(at); ctx.camera.updateMatrixWorld(); gameRender!(); };
}

export function probe(ctx: Ctx, key: string) {
  const m = new THREE.Mesh(plane(2, 2), ctx.services.materials.get(key, { raw: true, variant: key }));
  ctx.scene.add(m);
  return m;
}
