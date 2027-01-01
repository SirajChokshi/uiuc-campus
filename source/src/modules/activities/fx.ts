import { corners, cornerUvs, ring } from './slim/gather-tables.ts';
import * as THREE from 'three/webgpu';
import { hosted, quietMark } from './nmission/quietmark.ts';
import { abs, attribute, texture, float, fract, mix, select, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { GateFades, type ClearView } from './clearance/view.ts';
import { markerRange } from './nplay/fairmarker.ts';
import { ICONS, drawAtlas, type Icon } from './icons.ts';
import { iconSheet } from './hillclimb/mem-tlabel.ts';
import { SHOP_MARK_TINT, SHOP_MARK_UP, shopMarkSize } from './nplay/shopmark.ts';

const WALL = 0, RING = 1, BEAM = 2, ARROWS = 3, GLOW = 4, SOLID = 5;

class Batch {
  readonly mesh: THREE.Mesh;
  n = 0;
  private max: number;
  private pos: Float32Array;
  private uvs: Float32Array;
  private col: Float32Array;
  private ex: Float32Array;
  private geo = new THREE.BufferGeometry();
  r = 1; g = 1; b = 1; a = 1; mode = 0; fade = 1;

  constructor(max: number, mat: THREE.Material, order: number) {
    this.max = max;
    this.pos = new Float32Array(max * 12); this.uvs = new Float32Array(max * 8);
    this.col = new Float32Array(max * 16); this.ex = new Float32Array(max * 4);
    const dyn = (name: string, a: Float32Array, s: number) => this.geo.setAttribute(name, new THREE.BufferAttribute(a, s));
    dyn('position', this.pos, 3); dyn('uv', this.uvs, 2); dyn('tint', this.col, 4); dyn('fxs', this.ex, 1);
    const idx = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    this.geo.setIndex(new THREE.BufferAttribute(idx, 1));
    this.geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }
  style(c: THREE.Color, a: number, mode?: number) {
    if (mode === undefined && this.fade < 1) { this.r = c.r * 0.8; this.g = c.g * 0.8; this.b = c.b * 0.8; this.a = a * this.fade; this.mode = SOLID; return this; }
    this.r = c.r; this.g = c.g; this.b = c.b; this.a = a * this.fade; this.mode = mode ?? 0; return this;
  }
  quad(px: number, py: number, pz: number, ex: number, ey: number, ez: number, fx: number, fy: number, fz: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    if (this.n >= this.max) return;
    const i = this.n++;
    corners(this.pos, i * 12, px, py, pz, ex, ey, ez, fx, fy, fz);
    cornerUvs(this.uvs, i * 8, u0, v0, u1, v1);
    for (let k = 0; k < 4; k++) {
      this.col[i * 16 + k * 4] = this.r; this.col[i * 16 + k * 4 + 1] = this.g; this.col[i * 16 + k * 4 + 2] = this.b; this.col[i * 16 + k * 4 + 3] = this.a;
      this.ex[i * 4 + k] = this.mode;
    }
  }
  poly(p: number[], u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    if (this.n >= this.max) return;
    this.quad(0, 0, 0, 0, 0, 0, 0, 0, 0, u0, v0, u1, v1);
    this.pos.set(p, (this.n - 1) * 12);
  }
  flush() {
    this.geo.setDrawRange(0, this.n * 6);
    this.mesh.visible = this.n > 0;
    for (const k of ['position', 'uv', 'tint', 'fxs']) {
      const a = this.geo.attributes[k] as THREE.BufferAttribute;
      a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4 * a.itemSize); a.needsUpdate = true;
    }
  }
}

type Float = THREE.UniformNode<'float', number>;

function glowMaterial(time: Float, gain: Float) {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const tint = attribute<'vec4'>('tint', 'vec4'), mode = attribute<'float'>('fxs', 'float');
  const p = uv(), t = time;
  const is = (k: number) => abs(mode.sub(k)).lessThan(0.5);
  const x = p.x.sub(0.5).mul(2), y = p.y;
  const r = p.sub(0.5).mul(2).length();

  const wall = float(1).sub(y).max(0).pow(2.4).mul(0.7).add(smoothstep(0.07, 0.0, y).mul(0.7))
    .add(smoothstep(0.12, 0.0, abs(y.sub(fract(t.mul(0.4))))).mul(float(1).sub(y)).mul(0.18));
  const pulse = fract(t.mul(0.45));
  const ring = smoothstep(0.035, 0.015, abs(r.sub(0.95))).add(smoothstep(0.45, 0.95, r).pow(2).mul(0.28))
    .add(smoothstep(0.05, 0.0, abs(r.sub(pulse.mul(0.95)))).mul(float(1).sub(pulse)).mul(0.4)).min(float(1).sub(smoothstep(0.975, 1.0, r)));
  const core = float(1).sub(abs(x)).max(0);
  const beam = core.pow(2.5).mul(0.9).add(smoothstep(0.8, 1.0, core).mul(0.3)).mul(float(1).sub(y).pow(1.8)).mul(smoothstep(0.0, 0.12, y));
  const ch = fract(y.sub(t.mul(1.1)).add(abs(x).mul(0.5)));
  const arrows = smoothstep(0.0, 0.05, ch).mul(smoothstep(0.36, 0.28, ch)).mul(smoothstep(1.0, 0.85, abs(x)));
  const glow = float(1).sub(r).max(0).pow(2);

  const a = select(is(WALL), wall, select(is(RING), ring, select(is(BEAM), beam, select(is(ARROWS), arrows,
    select(is(GLOW), glow, float(1))))));
  m.colorNode = mix(tint.rgb, vec3(1, 1, 1), smoothstep(0.9, 1.5, a).mul(0.25)).mul(gain);
  m.opacityNode = a.clamp(0, 1).mul(tint.a);
  return m;
}

const cache = new Map<string, THREE.Color>();
const color = (c: string) => { let k = cache.get(c); if (!k) cache.set(c, (k = new THREE.Color(c))); return k; };
const WHITE = new THREE.Color(1, 1, 1), DARK = new THREE.Color('#161a22');
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export type Height = (x: number, z: number) => number;

export class Markers {
  readonly root = new THREE.Group();
  private time = uniform(0);
  private gain = uniform(1);
  private pos = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private shade = new THREE.Color();
  private t = 0;
  private glow: Batch;
  private solid: Batch;
  private icons: Batch;
  private gems: THREE.InstancedMesh;
  private gemCount = 0;
  private m4 = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private up = new THREE.Vector3(0, 1, 0);
  private cam = new THREE.Vector3();
  private right = new THREE.Vector3();
  private camUp = new THREE.Vector3();
  private bursts: { x: number; y: number; z: number; c: string; t: number }[] = [];
  private ground: Height;
  clear?: ClearView;
  private fades = new GateFades();

  constructor(colors: Record<string, string>, ground: Height) {
    this.ground = ground;
    this.root.name = 'activities';
    this.glow = new Batch(3000, glowMaterial(this.time, this.gain), 10);
    const sm = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, toneMapped: false });
    sm.colorNode = attribute<'vec4'>('tint', 'vec4').rgb.mul(this.gain.mul(0.8));
    this.solid = new Batch(600, sm, 0);
    const tex = iconSheet(drawAtlas(colors), ICONS.length);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const im = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, alphaTest: 0.05 });
    const tx = texture(tex, uv());
    im.colorNode = tx.rgb.mul(1.15);
    im.opacityNode = tx.a;
    this.icons = new Batch(128, im, 12);
    this.gems = makeGems(24);
    this.root.add(this.solid.mesh, this.gems, this.glow.mesh, this.icons.mesh);
  }

  begin(dt: number, cam: THREE.Camera, night: number) {
    this.gain.value = 0.95 - night * 0.35;
    this.time.value += dt;
    this.t += dt;
    this.fades.begin(dt);
    for (const b of this.bursts) b.t += dt;
    this.bursts = this.bursts.filter((b) => b.t < 0.9);
    cam.updateMatrixWorld();
    this.cam.setFromMatrixPosition(cam.matrixWorld);
    this.right.setFromMatrixColumn(cam.matrixWorld, 0);
    this.camUp.setFromMatrixColumn(cam.matrixWorld, 1);
    this.glow.n = this.solid.n = this.icons.n = this.gemCount = 0;
  }

  end() {
    if (this.fades.list.length && this.fades.gone(this.linger)) this.clear?.rest();
    for (const b of this.bursts) {
      const k = b.t / 0.9, c = color(b.c), fade = 1 - k;
      this.disc(b.x, b.y + 0.12, b.z, 1 + (1 - fade * fade) * 4, c, fade * 0.8, RING);
      for (let i = 0; i < 18; i++) {
        const a = i * 2.4, s = 3 + (i % 5) * 1.3, h = (4 + (i % 4) * 1.5) * b.t - 6 * b.t * b.t;
        this.billboard(this.glow.style(i % 3 ? c : WHITE, fade, GLOW), b.x + Math.cos(a) * s * b.t, b.y + 1 + h, b.z + Math.sin(a) * s * b.t, 0.22);
      }
    }
    this.glow.flush(); this.solid.flush(); this.icons.flush();
    this.gems.count = this.gemCount;
    this.gems.visible = this.gemCount > 0;
    if (this.gemCount) this.gems.instanceMatrix.needsUpdate = true;
  }

  private linger = (g: GateFades['list'][number], k: number) => this.faded(g.x, g.z, g.yaw, g.width, g.col, g.kind, g.turn, k);

  burst(x: number, y: number, z: number, c: string) { this.bursts.push({ x, y, z, c, t: 0 }); }

  private distTo(x: number, z: number) { return Math.hypot(x - this.cam.x, z - this.cam.z); }

  private billboard(b: Batch, x: number, y: number, z: number, h: number, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    const r = this.right, u = this.camUp;
    b.quad(x - (r.x + u.x) * h, y - (r.y + u.y) * h, z - (r.z + u.z) * h, r.x * 2 * h, r.y * 2 * h, r.z * 2 * h, u.x * 2 * h, u.y * 2 * h, u.z * 2 * h, u0, v0, u1, v1);
  }
  private column(x: number, y: number, z: number, w: number, h: number) {
    let dx = this.cam.x - x, dz = this.cam.z - z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    this.glow.quad(x - dz * w, y, z + dx * w, dz * 2 * w, 0, -dx * 2 * w, 0, h, 0);
  }
  private disc(x: number, y: number, z: number, r: number, c: THREE.Color, a: number, mode: number) {
    this.glow.style(c, a, mode).quad(x - r, y, z - r, 2 * r, 0, 0, 0, 0, 2 * r);
  }
  private wall(x: number, y: number, z: number, r: number, h: number, c: THREE.Color, a: number, seg = 32) {
    this.glow.style(c, a, WALL);
    const cs = ring(seg);
    for (let i = 0; i < seg; i++) {
      const x0 = x + cs[i * 2] * r, z0 = z + cs[i * 2 + 1] * r, x1 = x + cs[i * 2 + 2] * r, z1 = z + cs[i * 2 + 3] * r;
      this.glow.quad(x0, y, z0, x1 - x0, 0, z1 - z0, 0, h, 0, i / seg, 0, (i + 1) / seg, 1);
    }
  }

  icon(name: Icon, x: number, y: number, z: number, size: number) {
    const i = ICONS.indexOf(name), u = (i % 8) / 8, v = 1 - (Math.floor(i / 8) + 1) / 8;
    this.billboard(this.icons, x, y, z, size, u, v, u + 0.125, v + 0.125);
  }

  beacon(x: number, z: number, r: number, col: string, icon: Icon, thread = true) {
    const d = this.distTo(x, z), y = this.ground(x, z), c = color(col);
    if (d < 300) {
      const fade = clamp(d / (r + 4), 0.4, 1);
      this.disc(x, y + 0.15, z, r, c, 0.9, RING);
      this.wall(x, y - 0.05, z, r * 0.95, Math.min(1.6, 0.7 + r * 0.2), c, 0.5 * fade, r > 4 ? 40 : 28);
    }
    const far = !thread ? 0 : clamp((d - 45) / 50, 0, 1) * clamp((400 - d) / 100, 0, 1);
    if (far > 0) { this.glow.style(c, 0.45 * far, BEAM); this.column(x, y, z, clamp(d * 0.005, 0.3, 1.6), 14 + d * 0.05); }
    const near = clamp(((thread ? 40 : 70) - d) / 12, 0, 1);
    if (near > 0) this.icon(icon, x, y + 2.9 + Math.sin(this.t * 2) * 0.1, z, clamp(d * 0.012, 0.4, 0.7) * near);
  }

  cue(x: number, z: number, col: string, icon: Icon) {
    const d = this.distTo(x, z), y = this.ground(x, z);
    this.disc(x, y + 0.12, z, 1.1, color(col), 0.8 * clamp(1 - (d - 25) / 30, 0, 1), RING);
    const s = clamp(d * 0.012, 0.3, 0.8) * clamp((90 - d) / 20, 0, 1);
    if (s > 0.02) this.icon(icon, x, y + 2.55 + s + Math.sin(this.t * 2.2) * 0.08, z, s);
  }

  marker(x: number, z: number, col: string, icon: Icon, done: boolean, range: number) {
    range = markerRange(x, z, range);
    const d = this.distTo(x, z), k = clamp((range - d) / (range * 0.3), 0, 1);
    if (k <= 0) return;
    const who = hosted.at?.(x, z);
    if (who) {
      const q = quietMark(d, done, k);
      const gap = Math.hypot(who.x - x, who.z - z), f = gap > 1.8 ? 1.8 / gap : 1;
      this.disc(x + (who.x - x) * f, who.y + 0.12, z + (who.z - z) * f, q.ring, color(col), q.alpha, RING);
      if (q.size > 0.02) this.icon(done ? 'check' : icon, who.x, who.y + q.lift + q.size, who.z, q.size);
      return;
    }
    const y = this.ground(x, z), c = color(col), a = (done ? 0.5 : 1) * k;
    this.disc(x, y + 0.15, z, 1.5, c, 0.9 * a, RING);
    this.wall(x, y - 0.05, z, 1.42, 0.9, c, 0.5 * a, 24);
    const s = clamp(d * 0.012, 0.4, 1.1) * k;
    this.icon(done ? 'check' : icon, x, y + 2.3 + s + Math.sin(this.t * 2 + x) * 0.08, z, s);
  }

  shopIcon(x: number, y: number, z: number, icon: Icon, a: number) {
    const s = shopMarkSize(this.distTo(x, z), a);
    if (s <= 0.02) return;
    this.disc(x, y + 0.12, z, 0.7, color(SHOP_MARK_TINT), 0.6 * clamp(a, 0, 1), RING);
    this.icon(icon, x, y + SHOP_MARK_UP, z, s);
  }

  gate(x: number, z: number, yaw: number, width: number, col: string, kind: 'next' | 'after' | 'finish', turn: number) {
    if (this.clear) {
      const f = this.clear.gate(x, z, yaw, width, kind);
      if (!f) return;
      x = f.x; z = f.z; yaw = f.yaw; width = f.width;
    }
    this.faded(x, z, yaw, width, col, kind, turn, this.fades.show(x, z, yaw, width, col, kind, turn));
  }
  private faded(x: number, z: number, yaw: number, width: number, col: string, kind: 'next' | 'after' | 'finish', turn: number, k: number) {
    if (k <= 0.01) return;
    if (k >= 1) { this.frameOf(x, z, yaw, width, col, kind, turn); return; }
    const solid = this.solid;
    this.glow.fade = k; this.solid = this.glow;
    this.frameOf(x, z, yaw, width, col, kind, turn);
    this.glow.fade = 1; this.solid = solid;
  }
  private frameOf(x: number, z: number, yaw: number, width: number, col: string, kind: 'next' | 'after' | 'finish', turn: number) {
    const y = this.ground(x, z), c = color(kind === 'finish' ? '#ffffff' : col);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const half = width / 2, H = width > 7.5 ? 6.2 : 4, P = width > 7.5 ? 0.9 : 0.45, B = width > 7.5 ? 1.9 : 1.1;
    const d = this.distTo(x, z);
    if (kind === 'after') {
      for (const s of [-1, 1]) {
        this.glow.style(c, 0.6, BEAM); this.column(x + rx * half * s, y, z + rz * half * s, clamp(d * 0.007, 0.5, 2.2), H * 2.5);
      }
      this.glow.style(c, 0.3, WALL).quad(x - rx * half, y, z - rz * half, rx * width, 0, rz * width, 0, H, 0);
      return;
    }
    for (const s of [-1, 1]) {
      const px = x + rx * half * s, pz = z + rz * half * s, py = this.ground(px, pz) - 0.3;
      this.pillar(px, py, pz, rx, rz, P, y + H + B - py, kind === 'finish' ? DARK : c);
      const fx = -rz, fz = rx;
      this.glow.style(WHITE, 0.8, ARROWS).quad(px - rx * P * 0.4 + fx * P * 0.52, y + 0.4, pz - rz * P * 0.4 + fz * P * 0.52, rx * P * 0.8, 0, rz * P * 0.8, 0, H - 0.6, 0, 0, 0, 1, H * 1.2);
    }
    const lx = x - rx * half, lz = z - rz * half;
    if (kind === 'finish') {
      const n = Math.round(width / (B / 2)), cw = width / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++)
        this.solid.style((i + j) % 2 ? DARK : WHITE, 1).quad(lx + rx * cw * i, y + H + (j * B) / 2, lz + rz * cw * i, rx * cw, 0, rz * cw, 0, B / 2, 0);
    } else {
      this.solid.style(DARK, 1).quad(lx, y + H, lz, rx * width, 0, rz * width, 0, B, 0);
      for (const o of [0, B - 0.18]) for (const f of [-0.04, 0.04]) this.solid.style(c, 1).quad(lx + rz * f, y + H + o, lz - rx * f, rx * width, 0, rz * width, 0, 0.18, 0);
      this.glow.style(c, 1, ARROWS);
      const dir = turn > 0 ? -1 : 1, span = width * 0.7, hh = B - 0.5, oy = y + H + 0.25;
      for (const f of [-0.05, 0.05]) {
        const sx = x - rx * (span / 2) * dir + rz * f, sz = z - rz * (span / 2) * dir - rx * f;
        if (Math.abs(turn) > 0.35) this.glow.quad(sx, oy, sz, 0, hh, 0, rx * span * dir, 0, rz * span * dir, 0, 0, 1, span / hh);
        else for (const o of [-0.3, 0, 0.3]) this.glow.quad(x + rx * (o * width - hh * 0.8) + rz * f, oy, z + rz * (o * width - hh * 0.8) - rx * f, rx * hh * 1.6, 0, rz * hh * 1.6, 0, hh, 0, 0, 0, 1, 1.6);
      }
    }
    this.glow.style(c, 0.28 * clamp(d / 20, 0.2, 1), WALL).quad(lx, y - 0.1, lz, rx * width, 0, rz * width, 0, H, 0);
    this.glow.style(c, 0.8, SOLID).quad(lx + rz * 0.5, y + 0.2, lz - rx * 0.5, rx * width, 0, rz * width, -rz, 0, rx);
    if (d > 60) { this.glow.style(c, 0.5 * clamp((d - 60) / 40, 0, 1), BEAM); this.column(x, y + H, z, clamp(d * 0.007, 0.6, 3), 40); }
  }
  private pillar(x: number, y: number, z: number, rx: number, rz: number, w: number, h: number, c: THREE.Color) {
    const k = w / 2, cx = [1, 1, -1, -1], cz = [1, -1, -1, 1];
    const pt = (i: number): [number, number] => [x + (rx * cx[i] + rz * cz[i]) * k, z + (rz * cx[i] - rx * cz[i]) * k];
    for (let i = 0; i < 4; i++) {
      const [ax, az] = pt(i), [bx, bz] = pt((i + 1) % 4);
      this.solid.style(this.shade.copy(c).multiplyScalar(i % 2 ? 0.6 : 0.85), 1).quad(ax, y, az, bx - ax, 0, bz - az, 0, h, 0);
    }
  }

  guide(pts: [number, number][], col: string, w: number, from = 0) {
    if (this.clear) pts = this.clear.bend(pts, from);
    this.glow.style(color(col), 0.7, ARROWS);
    let s = from;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 0.01) continue;
      const nx = (-(bz - az) / l) * w * 0.5, nz = ((bx - ax) / l) * w * 0.5, ay = this.ground(ax, az) + 0.14, by = this.ground(bx, bz) + 0.14;
      this.glow.a = 0.65 * Math.min(1, 0.35 + i * 0.25) * (1 - i / pts.length);
      this.glow.poly([ax - nx, ay, az - nz, ax + nx, ay, az + nz, bx + nx, by, bz + nz, bx - nx, by, bz - nz], 0, s / (w * 1.6), 1, (s + l) / (w * 1.6));
      s += l;
    }
  }

  trail(pts: [number, number][], col: string, w: number, from: number, alpha: number, lift?: Height) {
    this.glow.style(color(col), 1, ARROWS);
    let total = 0, s = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 0.01) continue;
      const nx = (-(bz - az) / l) * w * 0.5, nz = ((bx - ax) / l) * w * 0.5, y = (lift ? lift(ax, az) : this.ground(ax, az) + 0.14), y2 = lift ? lift(bx, bz) : y;
      this.glow.a = alpha * clamp(1.3 - (1.2 * (s + l / 2)) / total, 0.15, 1);
      this.glow.poly([ax - nx, y, az - nz, ax + nx, y, az + nz, bx + nx, y2, bz + nz, bx - nx, y2, bz - nz], 0, (from + s) / (w * 1.4), 1, (from + s + l) / (w * 1.4));
      s += l;
    }
  }

  ghost(x: number, z: number, yaw: number, bike: boolean) {
    const r = bike ? 0.6 : 1.2, y = this.ground(x, z), c = color('#55c8ff'), fx = -Math.sin(yaw), fz = -Math.cos(yaw), fade = clamp((this.distTo(x, z) - 3) / 10, 0.2, 1);
    this.disc(x, y + 0.15, z, r * 1.4, c, 0.85 * fade, RING);
    for (let i = 7; i >= 0; i--) this.billboard(this.glow.style(c, (0.8 - i * 0.1) * fade, GLOW), x - fx * i * r * 0.6, y + r * 1.4, z - fz * i * r * 0.6, r * (1.2 - i * 0.12));
    this.billboard(this.glow.style(WHITE, fade, GLOW), x, y + r * 1.4, z, r * 0.5);
  }

  token(x: number, z: number, col: string, phase: number, age: number, range: number) {
    const d = this.distTo(x, z), grow = clamp((range - d) / 20, 0, 1), k = Math.max(0, age) / 0.3;
    if (!grow) return;
    const y = this.ground(x, z) + 1.1 + Math.sin(this.t * 3 + phase * 0.4) * 0.1 + k, r = 0.42 * grow * (1 - k);
    for (const [turn, c] of [[0, '#ffc531'], [Math.PI / 2, '#d98a0c']] as const) {
      if (r < 0.02) break;
      const a = this.t * 2.6 + phase * 0.25 + turn, ex = Math.cos(a) * r * 0.75, ez = Math.sin(a) * r * 0.75;
      this.solid.style(color(c), 1).poly([x, y - r, z, x + ex, y, z + ez, x, y + r, z, x - ex, y, z - ez]);
    }
    this.billboard(this.glow.style(color(col), 0.45 * grow * (1 - k * 0.8), GLOW), x, y, z, 1 + k);
  }

  gem(x: number, y: number, z: number, glint: boolean) {
    if (this.gemCount >= 24) return;
    const d = this.distTo(x, z), yy = y + 1.1 + Math.sin(this.t * 2.2 + x) * 0.12, c = color('#ff8a1f');
    this.q.setFromAxisAngle(this.up, this.t * 1.8 + x);
    this.m4.compose(this.pos.set(x, yy, z), this.q, this.one);
    this.gems.setMatrixAt(this.gemCount++, this.m4);
    this.billboard(this.glow.style(c, glint ? 0.55 : 0.4, GLOW), x, yy, z, clamp(d * 0.03, 0.9, glint ? 2.5 : 1.8));
    this.disc(x, y + 0.2, z, 0.8, c, 0.45, GLOW);
    const tw = Math.max(0, Math.sin(this.t * 1.7 + x * 3)) ** 12;
    if (tw > 0.02 || glint) this.billboard(this.glow.style(WHITE, glint ? 0.5 : tw, GLOW), x, yy + 0.4, z, clamp(d * 0.012, 0.3, 2.5));
  }

  frame(x: number, y: number, z: number, r: number, col: string, locked: boolean) {
    const c = color(locked ? '#5dffa0' : col), d = this.distTo(x, z);
    const pull = 0.75;
    const cx = x + (this.cam.x - x) * pull, cy = y + (this.cam.y - y) * pull, cz = z + (this.cam.z - z) * pull;
    const R = Math.min(r, d * 0.2) * (1 - pull) * (locked ? 0.85 : 1), L = R * 0.4, T = d * (1 - pull) * 0.005;
    const rt = this.right, up = this.camUp;
    this.glow.style(c, locked ? 0.95 : 0.6, SOLID);
    const seg = (ax: number, ay: number, len: number, horiz: boolean) => {
      const w = horiz ? len : T, h = horiz ? T : len, ox = horiz ? Math.min(ax, ax + len) : ax - T / 2, oy = horiz ? ay - T / 2 : Math.min(ay, ay + len);
      const W = Math.abs(w), Hh = Math.abs(h);
      this.glow.quad(cx + rt.x * ox + up.x * oy, cy + rt.y * ox + up.y * oy, cz + rt.z * ox + up.z * oy, rt.x * W, rt.y * W, rt.z * W, up.x * Hh, up.y * Hh, up.z * Hh);
    };
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) { seg(sx * R * 1.3, sy * R, -sx * L, true); seg(sx * R * 1.3, sy * R, -sy * L, false); }
  }
}

function makeGems(max: number) {
  const shape = (k: number) => {
    const w = 0.3 + k, s = 0.13 + k, h = 0.42 + k, b = 0.25 - k;
    const pts: [number, number][] = [[-w, -h], [w, -h], [w, -b], [s, -b + 0.06], [s, b - 0.06], [w, b], [w, h], [-w, h], [-w, b], [-s, b - 0.06], [-s, -b + 0.06], [-w, -b]];
    return new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  };
  const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const rim = paint(new THREE.ExtrudeGeometry(shape(0.07), { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), new THREE.Color('#13294b'));
  const face = paint(new THREE.ExtrudeGeometry(shape(0), { depth: 0.16, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.03, bevelSegments: 1 }).translate(0, 0, -0.08), new THREE.Color('#ff6a13'));
  const geo = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) {
    const A = rim.attributes[k].array as Float32Array, B = face.attributes[k].array as Float32Array, C = new Float32Array(A.length + B.length);
    C.set(A); C.set(B, A.length);
    geo.setAttribute(k, new THREE.BufferAttribute(C, 3));
  }
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.3 });
  mat.emissiveNode = attribute<'vec3'>('color', 'vec3').mul(0.7);
  const m = new THREE.InstancedMesh(geo, mat, max);
  m.frustumCulled = false; m.count = 0;
  return m;
}
