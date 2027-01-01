import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Lens } from '../build-props.ts';
import type { Model } from '../model.ts';
import { Signals } from '../signals.ts';
import { LENS_R } from './civic-traffic.ts';

type N = any;
const T = TSL as N;
const MAX = 4096;

const SIZE: [number, number][] = [[LENS_R, LENS_R], [0.175, 0.175], [0.1, 0.06]];
const kindOf = (slot: number) => (slot === 3 ? 1 : slot === 4 ? 2 : 0);

function atlas() {
  const S = 256, cv = document.createElement('canvas'); cv.width = S * 4; cv.height = S;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, S * 4, S);
  const dots = (x0: number, pitch: number, r: number, ch = '255,255,0', alpha = 1) => {
    g.fillStyle = `rgba(${ch},${alpha})`;
    for (let y = 0, j = 0; y < S + pitch; y += pitch * 0.87, j++) for (let x = (j % 2) * pitch / 2; x < S + pitch; x += pitch) { g.beginPath(); g.arc(x0 + x, y, r, 0, 7); g.fill(); }
  };
  g.save(); g.beginPath(); g.rect(0, 0, S, S); g.clip();
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); gr.addColorStop(0, '#9a0a00'); gr.addColorStop(0.8, '#700a00'); gr.addColorStop(1, '#300a00');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter'; dots(0, 13, 4.2, '150,120,0');
  g.restore();
  const glyph = (i: number, draw: () => void) => {
    g.save(); g.beginPath(); g.rect(S * i, 0, S, S); g.clip(); g.translate(S * i, 0);
    g.fillStyle = g.strokeStyle = '#f00'; g.lineCap = g.lineJoin = 'round';
    draw();
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#888'; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter'; g.fillStyle = '#060'; g.fillRect(0, 0, S, S);
    g.restore();
  };
  const limb = (w: number, ...p: number[]) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  glyph(1, () => {
    limb(24, 96, 120, 94, 58); limb(24, 122, 115, 122, 42); limb(24, 148, 115, 150, 46); limb(22, 172, 125, 176, 72); limb(26, 92, 160, 62, 122);
    g.beginPath(); g.roundRect(82, 105, 104, 95, 30); g.fill(); g.fillRect(104, 180, 64, 42);
  });
  glyph(2, () => {
    g.beginPath(); g.arc(134, 42, 20, 0, 7); g.fill();
    limb(40, 132, 84, 124, 130); limb(26, 130, 130, 154, 176, 176, 222); limb(26, 118, 132, 106, 180, 80, 220);
    limb(20, 140, 84, 158, 116, 180, 134); limb(20, 122, 84, 98, 108, 88, 138);
  });
  g.save(); g.beginPath(); g.rect(S * 3, 0, S, S); g.clip(); g.fillStyle = '#600'; g.fillRect(S * 3, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = '#a0a000'; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) { g.beginPath(); g.ellipse(S * 3 + 28 + i * 40, 56 + j * 72, 15, 26, 0, 0, 7); g.fill(); }
  g.restore();
  const img = g.getImageData(0, 0, S * 4, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = S; x < S * 3; x++) { const o = (y * S * 4 + x) * 4, r = Math.hypot(((x % 8) - 4), ((y % 8) - 4)); d[o] = Math.min(255, d[o] * (r < 3.2 ? 2.2 : 1.0)); }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), S * 4, S);
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const ON = [[2.6, 0.0, 0.0], [2.8, 1.05, 0.0], [0.0, 2.4, 1.15]], OFF = [[0.05, 0.008, 0.006], [0.05, 0.03, 0.006], [0.006, 0.04, 0.03]];

export class CivicLenses {
  sets = new Set<Lens[]>();
  private mesh: THREE.InstancedMesh | undefined; private scene: THREE.Scene;
  list: Lens[] = [];
  dirty = true; timer = 0;
  keep?: (l: Lens[]) => Lens[];
  private M: Model;
  private state = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private hue = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  night: N = T.uniform(0);

  constructor(M: Model, scene: THREE.Scene) {
    this.M = M; this.scene = scene;
  }
  private make() {
    const g = new THREE.PlaneGeometry(2, 2);
    g.rotateY(Math.PI);
    g.setAttribute('lens', this.state);
    g.setAttribute('hue', this.hue);
    const st = T.attribute('lens', 'vec3'), h = T.attribute('hue', 'vec3');
    const uv = T.uv(), tile = T.floor(st.x.add(0.5)), lit = st.y, round = T.step(st.z, 0.5), p = uv.sub(0.5).mul(2), r = T.length(p);
    const tex = T.texture(atlas(), T.vec2(uv.x.mul(0.98).add(0.01).add(tile).div(4), uv.y.oneMinus()));
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.12 });
    m.name = 'world.civic_lens'; m.userData.weather = false;
    m.maskNode = round.lessThan(0.5).or(r.lessThan(1));
    m.colorNode = T.vec3(0.012).add(h.mul(T.step(lit, 0.5)).mul(0.6)).mul(tex.g.add(0.5));
    m.roughnessNode = T.mix(T.float(0.3), T.float(0.1), round);
    m.normalNode = T.normalMap(T.vec3(p.mul(round).mul(0.35).mul(0.5).add(0.5), 1));
    const facing = T.mix(T.float(0.55), T.float(1), T.pow(T.max(T.dot(T.normalViewGeometry, T.positionViewDirection), 0), 1.5));
    const core = T.smoothstep(0.0, 0.9, r).oneMinus().mul(round).mul(0.5);
    m.emissiveNode = h.mul(tex.r.mul(1.1).add(core)).mul(lit).mul(facing).mul(T.mix(T.float(1.1), T.float(0.9), this.night));
    const mesh = new THREE.InstancedMesh(g, m, MAX);
    mesh.count = 0; mesh.frustumCulled = false; mesh.name = 'world.lenses';
    this.scene.add(mesh);
    return mesh;
  }
  add(l: Lens[]) { if (!l.length) return () => {}; this.sets.add(l); this.dirty = true; return () => { this.sets.delete(l); this.dirty = true; }; }
  update(dt: number, t: number) {
    this.timer -= dt;
    const S = this.state.array as Float32Array;
    if (!this.mesh && !this.sets.size) { this.dirty = false; return; }
    const mesh = (this.mesh ??= this.make());
    if (this.dirty) {
      this.list = (this.keep ?? ((l) => l))([...this.sets].flat()).slice(0, MAX);
      const m = new THREE.Matrix4(), s = new THREE.Matrix4();
      this.list.forEach((l, i) => { const k = kindOf(l.slot); m.makeRotationY(l.yaw).multiply(s.makeScale(SIZE[k][0], SIZE[k][1], 1)).setPosition(l.x, l.y, l.z); mesh.setMatrixAt(i, m); S[i * 3 + 2] = k; });
      mesh.count = this.list.length; mesh.instanceMatrix.needsUpdate = true;
      this.dirty = false; this.timer = 0;
    }
    if (this.timer > 0) return;
    this.timer = 0.2;
    const c = this.hue.array as Float32Array, blink = Math.floor(t * 1.5) % 2 === 0;
    this.list.forEach((l, i) => {
      const ctl = this.M.sig.list[l.c];
      let v: number[], on: boolean, tile = 0;
      if (l.slot === 4) { on = !!((Math.floor(t * 2) + l.phase) % 2); v = on ? ON[1] : OFF[1]; tile = 3; }
      else if (l.slot === 3) {
        const w = Signals.walk(ctl, l.phase, t);
        tile = w === 'walk' ? 2 : 1; on = !(w === 'flash' && !blink);
        v = w === 'walk' ? [2.6, 2.8, 3] : on ? [3, 0.75, 0.02] : [0.01, 0.01, 0.01];
      } else { const st = Signals.light(ctl, l.phase, t); on = (st === 'red' ? 0 : st === 'yellow' ? 1 : 2) === l.slot; v = on ? ON[l.slot] : OFF[l.slot]; }
      c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2];
      S[i * 3] = tile; S[i * 3 + 1] = on ? 1 : 0;
    });
    this.hue.needsUpdate = true; this.state.needsUpdate = true;
  }
}
