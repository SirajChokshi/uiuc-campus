import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { cellKey, hash2, rng } from '../../util.ts';
import type { Host, PartView } from '../view.ts';
import { layouts } from './layout.ts';

type N = any;
const T = TSL as N;

function chainlink() {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, roughness: 0.5, metalness: 0.5 });
  m.name = 'world.infra.industry.mesh';
  const uv = T.uv().mul(12), q = T.vec2(uv.x.add(uv.y), uv.x.sub(uv.y)), w = T.fwidth(q), fw = T.max(w.x, w.y);
  const d = T.abs(T.fract(q).sub(0.5)), line = T.float(0.5).sub(T.max(d.x, d.y));
  const thick = T.float(0.045), near = T.smoothstep(thick.add(fw), thick.sub(fw), line);
  const attr = T.attribute('wcol', 'vec4');
  m.colorNode = attr.rgb.mul(255 / 128).mul(0.8);
  m.opacityNode = T.mix(near.mul(0.92), T.float(0.24), T.smoothstep(0.12, 0.5, fw));
  return m;
}

function puffTexture() {
  const n = 128, data = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, s: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash2(i, j, s) * (1 - a) + hash2(i + 1, j, s) * a) * (1 - b) + (hash2(i, j + 1, s) * (1 - a) + hash2(i + 1, j + 1, s) * a) * b; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x / n) * 2 - 1, v = (y / n) * 2 - 1, f = vn(x / 24, y / 24, 1) * 0.55 + vn(x / 11, y / 11, 2) * 0.3 + vn(x / 5, y / 5, 3) * 0.15;
    const r = Math.hypot(u, v), a = Math.max(0, 1 - r) ** 1.5 * (0.35 + f * 1.1);
    const o = (y * n + x) * 4;
    data[o] = data[o + 1] = data[o + 2] = 200 + f * 55; data[o + 3] = Math.min(255, a * 255);
  }
  const t = new THREE.DataTexture(data, n, n);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

function plumes(h: Host) {
  const list = layouts.get(h.plan)?.plumes ?? [];
  if (!list.length || h.ctx.config.quality === 'low') return;
  const per = h.ctx.config.quality === 'medium' ? 7 : 12, R = rng(11), pos: number[] = [], uv: number[] = [], seed: number[] = [], idx: number[] = [];
  for (const p of list) for (let i = 0; i < per; i++) {
    const b = pos.length / 3, s = [i / per + R() * 0.05, p.r, R()];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(p.x, p.y, p.z); uv.push(u, v); seed.push(...s); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const time = T.uniform(0), night = T.uniform(0);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  const s = T.attribute('seed', 'vec3'), base = T.positionGeometry, t = T.fract(s.x.add(time.mul(0.07)));
  const r = s.y, a = s.z.mul(40);
  const reach = T.smoothstep(620, 480, T.distance(base, T.cameraPosition));
  const centre = base.add(T.vec3(t.mul(t).mul(r).mul(7).add(T.sin(a).mul(r).mul(0.5)), t.mul(r).mul(5).add(r.mul(0.2)), t.mul(t).mul(r).mul(3).add(T.cos(a).mul(r).mul(0.5))));
  const size = r.mul(t.mul(2.2).add(0.9)).mul(reach.greaterThan(0).select(1, 0));
  const c = T.uv().sub(0.5), ang = a.add(t.mul(1.2)), cs = T.cos(ang), sn = T.sin(ang);
  const off = T.vec2(c.x.mul(cs).sub(c.y.mul(sn)), c.x.mul(sn).add(c.y.mul(cs))).mul(size.mul(2));
  const view = T.cameraViewMatrix.mul(T.vec4(centre, 1));
  m.vertexNode = T.cameraProjectionMatrix.mul(view.add(T.vec4(off, 0, 0)));
  const fade = T.varying(T.smoothstep(0, 0.12, t).mul(T.smoothstep(1, 0.35, t)).mul(reach).mul(0.32));
  const tex = T.texture(puffTexture());
  m.colorNode = tex.rgb.mul(T.mix(T.vec3(1.25, 1.25, 1.27), T.vec3(0.1, 0.11, 0.13), night));
  m.opacityNode = tex.a.mul(fade);
  m.name = 'world.infra.industry.plume';
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'world.infra.industry.plume'; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = 10;
  h.scene.add(mesh);
  h.onView((eye) => {
    mesh.visible = list.some((p) => Math.abs(p.x - eye.x) < 620 && Math.abs(p.z - eye.z) < 620);
    time.value = h.ctx.time; night.value = h.night.value;
  });
}

function cover(h: Host) {
  const list = layouts.get(h.plan)?.covered ?? [];
  if (!list.length) return;
  const live = new Map<string, number>();
  const count = (id: string, d: number) => { const n = (live.get(id) ?? 0) + d; live.set(id, n); h.ctx.services.buildings?.setCovered?.(id, n > 0); };
  h.onChunk((ch) => {
    if (ch.lod > 1) return;
    for (const c of list) if (h.plan.key(c.x, c.z) === cellKey(ch.i, ch.j)) { count(c.id, 1); ch.onDispose(() => count(c.id, -1)); }
  });
}

export const view: PartView = (h) => {
  h.material('industry.mesh', chainlink());
  cover(h);
  plumes(h);
};
