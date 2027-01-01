import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import { luminance } from '../../atmosphere.ts';
import type { Host } from '../../features.ts';
import { smooth } from '../../weather.ts';
import { U } from './light.ts';

const SIDES = 8, REACH = 30, EVERY = 0.4;
const RING = Array.from({ length: SIDES }, (_, i) => { const a = (i / SIDES) * Math.PI * 2; return { x: Math.cos(a), z: Math.sin(a) }; });

export class Survey {
  private h: Host;
  private at = new THREE.Vector3(1e9, 0, 0);
  private from = { x: 0, y: 0, z: 0 };
  private dir = { x: 0, y: 0, z: 0 };
  private fwd = new THREE.Vector3();
  private v = new THREE.Vector3();
  private wait = 0;
  private open = new THREE.Vector2();
  private lamp = new THREE.Vector3();
  private glow = new THREE.Color();
  private lit = 0;
  private clear = 1;
  private lean = new THREE.Vector2(1, 0);
  private view = new THREE.Matrix4();
  private idle = 0;
  private was = false;
  private led = false;
  private shown = new Float32Array(8);
  private goal = new Float32Array(8);
  private fresh = true;
  private clearNow = 1;

  constructor(h: Host) { this.h = h; }

  private ray(x: number, y: number, z: number, reach: number) {
    const d = this.dir; d.x = x; d.y = y; d.z = z;
    return this.h.ctx.physics?.raycast(this.from, d, reach, GROUP.static)?.dist ?? reach;
  }

  private cover(x: number, z: number) { return this.h.ctx.services.nature?.canopyAt?.(x, z) ?? 0; }

  private look(inside: boolean) {
    const { ctx } = this.h, p = this.at, L = this.h.state.keyDir;
    this.from.x = p.x; this.from.y = p.y; this.from.z = p.z;
    this.open.set(0, 0);
    this.clear = 1;
    if (!inside) {
      for (const r of RING) {
        const wall = this.ray(r.x * 0.94, 0.34, r.z * 0.94, REACH) / REACH;
        const free = Math.sqrt(wall) * (1 - 0.7 * this.cover(p.x + r.x * 7, p.z + r.z * 7));
        this.open.x += (r.x * free * 2) / SIDES; this.open.y += (r.z * free * 2) / SIDES;
      }
      if (this.open.length() > 1) this.open.setLength(1);
      if (L.y > 0) this.clear = this.ray(L.x, L.y, L.z, 120) < 120 ? 0 : 1 - this.cover(p.x + L.x * 6, p.z + L.z * 6);
    }
    this.lamp.set(0, 0, 0); this.glow.setRGB(0, 0, 0); this.lit = 0;
    const shared = this.h.shared.lamps;
    if (Array.isArray(shared?.pos) && typeof shared.count === 'function') {
      for (let i = 0, n = Math.min(shared.count(), shared.pos.length); i < n; i++) { const q = shared.pos[i], c = shared.col[i]; this.add(q.x, q.y, q.z, q.w, c.x, c.y, c.z, 1); }
    }
    if (this.h.state.lampLevel > 0 || inside) {
      for (const o of ctx.scene.children) if (o.name === 'env.lamp') { const l = o as THREE.PointLight; this.add(l.position.x, l.position.y, l.position.z, l.distance, l.color.r, l.color.g, l.color.b, l.intensity); }
    }
  }

  private add(x: number, y: number, z: number, range: number, r: number, g: number, b: number, k: number) {
    const p = this.at;
    const dx = x - p.x, dy = y - p.y, dz = z - p.z, d2 = dx * dx + dy * dy + dz * dz;
    if (k <= 0 || d2 > range * range || d2 < 0.01) return;
    const d = Math.sqrt(d2), w = (k / (d2 + 4)) * (1 - (d / range) ** 2), wt = w * (0.2126 * r + 0.7152 * g + 0.0722 * b);
    this.lamp.x += (dx / d) * wt; this.lamp.y += (dy / d) * wt; this.lamp.z += (dz / d) * wt; this.lit += wt;
    this.glow.r += r * w; this.glow.g += g * w; this.glow.b += b * w;
  }

  private put(u: typeof U.key, x: number, y: number, z: number, w: number) {
    const v = this.v.set(x, y, z).transformDirection(this.view);
    u.value.set(v.x, v.y, v.z, w);
  }

  update(dt: number, jump: boolean) {
    const h = this.h, s = h.state, cam = h.ctx.camera, L = s.keyDir, room = h.room;
    const inside = s.indoors, dl = luminance(s.direct), amb = Math.max(s.ambient, 0.03);
    const sunny = inside && !s.shell ? 0 : smooth(0.02, 0.12, h.env.sunDirection.y) * smooth(1.5, 6, dl / amb) * smooth(0.3, 1.2, dl);

    cam.getWorldDirection(this.fwd);
    const who = h.ctx.services.player?.position, v = this.v;
    if (who && who.distanceToSquared(cam.position) < 144) v.set(who.x, who.y + 1.4, who.z); else v.copy(cam.position).addScaledVector(this.fwd, 3);
    const given = inside ? h.shared.roomspeople?.key?.() ?? null : null;
    const moved = v.distanceToSquared(this.at), snap = jump || h.capture || moved > 400 || inside !== this.was || (!!given && !this.led);
    this.was = inside; this.led = !!given;
    this.wait -= dt;
    if (snap || (this.wait <= 0 && (moved > 1 || --this.idle <= 0))) { this.at.copy(v); this.look(inside); this.wait = EVERY; this.idle = 5; }

    const hz = Math.hypot(L.x, L.z) || 1, sx = L.x / hz, sz = L.z / hz;
    let lampW = 0;
    const lx = this.lamp.x, lz = this.lamp.z, ll = this.lit > 0 ? 1 / this.lit : 0;
    const presence = smooth(0.01, 0.15, this.lit);
    let x: number, z: number, contrast: number, rim: number, tr: number, tg: number, tb: number, top: number, rise = 0.65;
    if (inside) {
      const D = room.day.value as THREE.Vector3, A = room.ambient.value as THREE.Vector3, dd = room.dayDir.value as THREE.Vector2;
      const day = s.shell ? 0.5 * (1 - s.night) : Math.min(1, ((D.x * 0.21 + D.y * 0.72 + D.z * 0.07) / Math.max(A.y, 0.05)) * 1.5);
      lampW = presence * (1 - 0.5 * day);
      x = 0.8 * 0.35 + dd.x * day * 1.2 + lx * ll * lampW; z = 0.6 * 0.35 + dd.y * day * 1.2 + lz * ll * lampW;
      contrast = 0.85 + 0.1 * day; rim = 0.5; top = 0.4 - 0.2 * day; rise = 0.85 - 0.2 * day;
      tr = 1.04 - 0.1 * day; tg = 1; tb = 0.95 + 0.14 * day;
    } else {
      const night = s.night, bright = (0.3 + 0.7 * sunny) * (1 - night);
      lampW = presence * night;
      const steady = 0.25 * (1 - 0.6 * sunny);
      x = sx * 0.55 * bright + this.open.x * 1.8 + 0.8 * steady + lx * ll * lampW * 1.5 + sx * 0.3 * night;
      z = sz * 0.55 * bright + this.open.y * 1.8 + 0.6 * steady + lz * ll * lampW * 1.5 + sz * 0.3 * night;
      contrast = 1 - 0.15 * s.deck; rim = 1 - 0.2 * night; top = s.deck * 0.35; rise += 0.15 * s.deck;
      tr = 1.02 - 0.06 * night; tg = 1; tb = 0.99 + 0.08 * night;
    }
    if (lampW > 0 && ll > 0) {
      const g = this.glow, m = 0.2126 * g.r + 0.7152 * g.g + 0.0722 * g.b || 1, k = 0.5 * lampW;
      tr += (g.r / m - tr) * k; tg += (g.g / m - tg) * k; tb += (g.b / m - tb) * k;
    }
    if (given) { ({ x, z, rise, contrast } = given); [tr, tg, tb] = given.tint ?? [1, 1, 1]; }
    const len = Math.hypot(x, z);
    if (len > 0.05) {
      x /= len; z /= len;
      if (snap || given) this.lean.set(x, z); else { const k = 1 - Math.exp(-dt * 0.8); this.lean.x += (x - this.lean.x) * k; this.lean.y += (z - this.lean.y) * k; if (this.lean.lengthSq() < 1e-3) this.lean.set(x, z); }
      this.lean.normalize();
    }
    this.clearNow = snap ? this.clear : this.clearNow + (this.clear - this.clearNow) * (1 - Math.exp(-dt * 4));

    this.view.copy(cam.matrixWorld).invert();
    this.put(U.key, L.x, L.y, L.z, sunny);
    const tl = 0.2126 * tr + 0.7152 * tg + 0.0722 * tb, G = this.goal, V = this.shown;
    G[0] = contrast; G[1] = rim; G[2] = top; G[3] = rise; G[4] = tr / tl; G[5] = tg / tl; G[6] = tb / tl; G[7] = inside ? 1 : 1.02 + 0.1 * s.night;
    const ease = snap || this.fresh ? 1 : 1 - Math.exp(-dt * 1.5);
    this.fresh = false;
    for (let i = 0; i < G.length; i++) V[i] += (G[i] - V[i]) * ease;
    this.put(U.fill, this.lean.x, V[3], this.lean.y, V[0]);
    this.put(U.up, 0, 1, 0, V[1]);
    U.sunC.value.set(s.direct[0], s.direct[1], s.direct[2], 0);
    U.sunward.value.set(L.x, L.y, L.z, this.clearNow * (inside ? 0 : 1));
    U.tint.value.set(V[4], V[5], V[6], V[7]);
    const g = Math.max(dl, 1e-3);
    U.bounce.value.set((s.direct[0] / g) * 1.04, s.direct[1] / g, (s.direct[2] / g) * 0.95, V[2]);
  }
}
