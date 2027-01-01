
import * as THREE from 'three/webgpu';
import { yawForward } from '../../../../../core/geo.ts';
import { markRows } from '../../../../../core/gpu-upload.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { HomeSkyApi } from '../../../../render/features/homesun-sky/index.ts';
import { baseTint, lum, shade, sunOn, through, type SkyNow } from '../../../../render/features/homesun-sky/model.ts';
import type { EstateSpec } from '../../../estate.ts';
import type { FieldWindow, FloorField, Grid } from '../../../hifi-field.ts';
import { shared, T, type N } from '../../../hifi-reflect.ts';
import type { HifiWindow } from '../../../hifi-spec.ts';
import { SkyFloor, STRIDE, type Opening, type RGB } from './field.ts';

interface Host { A: THREE.DataTexture; tA: N; sky: HomeSky | null }
interface Layer { floor: SkyFloor; now: Float32Array; lit: number[] | null; moving: boolean; age: number; sky: SkyNow | null; tint: RGB; depth: number }

const TURN = Math.cos((0.5 * Math.PI) / 180);
const ONE = THREE.DataUtils.toHalfFloat(1);

export class HomeSky {
  private ctx: Ctx; private api: HomeSkyApi; private es: EstateSpec; private G: Grid;
  private fields: FloorField[]; private openings: Opening[][];
  private layers: (Layer | undefined)[];
  private tex: THREE.DataTexture; private data: Uint16Array; private node: N;
  private U = shared(new THREE.Vector3());
  private seenAt = -9; private last = 0; private wait = 0;
  private f = [1, 1, 1]; private c = [1, 1, 1];
  private blank = false;

  static attach(light: object, ctx: Ctx, es: EstateSpec, fields: FloorField[], wins: FieldWindow[][], listed: HifiWindow[], blank = false) {
    const env = ctx.services.env as { host?: { shared?: Record<string, N> }; daylight?: unknown } | undefined;
    const api = env?.host?.shared?.homesunSky as HomeSkyApi | undefined;
    if (!api || !env?.daylight || !fields.length || !(listed.length || wins.some((w) => w.length))) return;
    const L = light as Host, s = (L.sky = new HomeSky(L, ctx, api, es, fields, wins, listed));
    if (blank) { s.blank = true; return; }
    for (const o of api.homes) if ((o as HomeSky).es === es) api.homes.delete(o);
    api.homes.add(s);
  }

  private constructor(L: Host, ctx: Ctx, api: HomeSkyApi, es: EstateSpec, fields: FloorField[], wins: FieldWindow[][], listed: HifiWindow[]) {
    this.ctx = ctx; this.api = api; this.es = es; this.fields = fields; this.G = fields[0].G; this.layers = fields.map(() => undefined);
    this.openings = es.floors.map((f, i) => {
      if (!listed.length) return (wins[i] ?? []).map((w) => ({ ...w, y: Math.min(f.clear - w.h / 2, Math.max(w.h / 2, 1.4)) }));
      return listed.filter((w) => w.level === f.level).map((w) => { const [nx, nz] = yawForward(w.yaw); return { x: w.p[0], y: w.p[1] - f.y, z: w.p[2], nx, nz, w: w.w, h: w.h }; });
    });
    const img = L.A.image as unknown as { data: Uint16Array; width: number; height: number }, half = img.data.length;
    const data = (this.data = new Uint16Array(half * 3));
    data.set(img.data);
    for (let o = half; o < half * 2; o += 4) data[o] = data[o + 1] = data[o + 2] = ONE;
    L.A.dispose();
    const t = (this.tex = L.A = new THREE.DataTexture(data, img.width, img.height * 3, THREE.RGBAFormat, THREE.HalfFloatType));
    t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
    this.node = L.tA = T.texture(t);
  }

  dispose() { this.api.homes.delete(this); this.blank = true; this.data = new Uint16Array(0); this.layers = []; }

  top(st: N): N { return T.vec2(st.x, st.y.div(3)); }

  light(D: N, day: N, f: N): N {
    const G = this.G, F = this.es.floors, q = f.q, U = this.U, out = D.mul(day).toVar();
    T.If(U.x.greaterThan(0), () => {
      let row: N = T.float(0);
      for (let i = 1; i < F.length; i++) row = row.add(T.step(F[i].y - 0.12, q.y));
      const u = q.x.sub(G.x0).div(G.nx * G.cell).clamp(0.5 / G.nx, 1 - 0.5 / G.nx), v = q.z.sub(G.z0).div(G.nz * G.cell).clamp(0.5 / G.nz, 1 - 0.5 / G.nz);
      const st = T.vec2(u, v.add(row).div(F.length * 3).add(1 / 3)).toVar();
      const s = this.node.sample(st).level(0).xyz.toVar(), d = this.node.sample(st.add(T.vec2(0, 1 / 3))).level(0).xyz.toVar();
      const co = Math.cos(this.es.yaw), si = Math.sin(this.es.yaw), n = T.normalWorld;
      const toward = n.x.mul(d.x.mul(co).add(d.y.mul(si))).add(n.z.mul(d.y.mul(co).sub(d.x.mul(si)))).mul(U.z).toVar();
      const L = T.max(T.luminance(s), 1e-3).toVar(), near = T.smoothstep(0.4, 1.6, T.luminance(f.day).div(T.max(d.z, 0.02)));
      const kept = T.mix(L, L.sub(1).mul(T.mix(0.45, 1.35, near)).add(1), T.step(1, L));
      const gain = s.mul(kept.div(L)).mul(toward.add(1));
      out.assign(T.mix(out, T.mix(D, T.vec3(T.luminance(D)), U.y).mul(gain).mul(day), U.x));
    });
    return out;
  }

  private layer(i: number): Layer {
    let L = this.layers[i];
    if (L) return L;
    const f = this.fields[i], rooms = this.es.rooms.filter((r) => r.level === this.es.floors[i].level), ids = new Map(rooms.map((r, k) => [r.id, k]));
    const space = rooms.map((r, k) => ids.get(f.together(r.id)[0]?.id ?? r.id) ?? k);
    const floor = new SkyFloor({ G: f.G, open: f.open, room: f.room, day: f.day, space }, this.openings[i]);
    return (this.layers[i] = { floor, sky: null, tint: [1, 1, 1], depth: 0, now: new Float32Array(floor.out.length), lit: null, moving: false, age: 0 });
  }

  private relight(i: number, F: SkyFloor, s: SkyNow) {
    const c = Math.cos(this.es.yaw), sn = Math.sin(this.es.yaw), o = this.es.origin, y0 = o[1] + this.es.floors[i].y;
    const wx = (x: number, z: number) => x * c + z * sn, wz = (x: number, z: number) => -x * sn + z * c;
    const to: RGB = [s.to[0] * c - s.to[2] * sn, s.to[1], s.to[0] * sn + s.to[2] * c];
    const sunny: number[] = [];
    const sky = F.panes.map((p) => {
      let open = 1;
      if (s.sun > 0.01 && to[0] * p.nx + to[2] * p.nz < 0) {
        const x = p.x - p.nx * 3, z = p.z - p.nz * 3;
        open = Math.min(this.api.open(o[0] + wx(x, z), y0 + p.y + 0.5, o[2] + wz(x, z)), this.wing(i, p, to));
      }
      const nx = wx(p.nx, p.nz), nz = wz(p.nx, p.nz);
      sunny.push(sunOn(s, nx, nz, open));
      return through(s, nx, nz, open);
    });
    F.relight(sky, sunny, through(s, 0, 0));
  }

  private wing(i: number, p: Opening, to: RGB) {
    const y = this.es.floors[i].y + p.y;
    for (let t = 4; t < 30; t += 1.5) {
      const k = this.G.at(p.x + to[0] * t, p.z + to[2] * t), h = y + to[1] * t;
      if (k < 0) break;
      if (this.fields.some((f, j) => f.room[k] >= 0 && this.es.floors[j].y + this.es.floors[j].h > h)) return 0;
    }
    return 1;
  }

  ahead(i: number) {
    if (this.blank) return false;
    for (const k of [i, i + 1, i - 1]) if (this.fields[k] && !this.layers[k]) { this.layer(k); return true; }
    return false;
  }

  update(dt: number, at: number) {
    if (this.blank) return;
    const t = this.ctx.time, cut = this.ctx.config.capture || t - this.seenAt > 1, U = this.U.value as THREE.Vector3;
    this.seenAt = t; dt = Math.max(0, dt);
    const s = at >= 0 || U.x > 0 ? this.api.now() : null;
    const on = !!s && this.api.enabled && s.level > 1e-4, goal = on && at >= 0 ? 1 : 0;
    const was = U.x;
    U.x = cut || !on ? goal : THREE.MathUtils.clamp(U.x + (goal ? 1.5 : -1.5) * dt, 0, 1);
    if (!s || U.x <= 0) { for (const L of this.layers) if (L) L.lit = null; return; }
    if (at >= 0) this.last = at;

    this.wait += dt;
    const snap = cut || was <= 0, due = snap || this.wait >= 1 / 15;
    const ease = snap ? 1 : 1 - Math.exp(-this.wait * (this.api.fast() ? 6 : 1.8));
    if (due) { this.wait = 0; U.y += (s.bleach - U.y) * ease; U.z += (s.lean - U.z) * ease; }

    const key = [s.to[0], s.to[1], s.to[2], s.level, s.sun, s.grey, s.heavy, s.keep, s.handed];
    for (let i = 0; i < this.fields.length; i++) {
      if (Math.abs(i - this.last) > 1) { const L = this.layers[i]; if (L) L.lit = null; continue; }
      const L = this.layer(i), K = L.lit;
      L.age += dt;
      const moved = !K || K[0] * key[0] + K[1] * key[1] + K[2] * key[2] < TURN || key.some((v, j) => j > 2 && Math.abs(v - K[j]) > (cut ? 1e-4 : 0.005));
      if (moved && (snap || !K || L.age > 0.25)) { this.relight(i, L.floor, s); if (L.sky?.handed === s.handed && !L.moving) L.depth = s.depth;
        L.sky = s; L.tint = baseTint(s); L.lit = key; L.age = 0; L.moving = true; }
      if (L.moving && (due || !K)) this.blend(i, L, K ? ease : 1);
    }
    if (at >= 0) this.tell(at);
  }

  private blend(i: number, L: Layer, e: number) {
    const F = L.floor, now = L.now, to = F.out;
    let far = 0;
    for (let o = 0; o < now.length; o++) { const d = to[o] - now[o]; now[o] += d * e; far = Math.max(far, Math.abs(d)); }
    const h = THREE.DataUtils.toHalfFloat, f = this.f, c = this.c, sky = L.sky!;
    far = Math.max(far, Math.abs(sky.depth - L.depth)); L.depth += (sky.depth - L.depth) * e;
    if (far < 0.003) { now.set(to); L.depth = sky.depth; L.moving = false; }
    const shown = L.depth === sky.depth ? sky : { ...sky, depth: L.depth };
    const G = this.G, D = this.data, N = this.fields.length, base = (N + i) * G.n * 4, lean = (2 * N + i) * G.n * 4;
    for (let k = 0; k < G.n; k++) {
      const z = F.zone[k];
      if (z < 0) continue;
      const w = F.blend[k], q = w > 0 ? F.other[k] : z, a = z * STRIDE, b = q * STRIDE, o = base + k * 4, l = lean + k * 4;
      for (let j = 0; j < 3; j++) f[j] = now[a + j] + (now[b + j] - now[a + j]) * w;
      shade(shown, L.tint, f, F.depth[k], now[a + 5] + (now[b + 5] - now[a + 5]) * w, c);
      D[o] = h(c[0]); D[o + 1] = h(c[1]); D[o + 2] = h(c[2]);
      D[l] = h(now[a + 3] + (now[b + 3] - now[a + 3]) * w); D[l + 1] = h(now[a + 4] + (now[b + 4] - now[a + 4]) * w);
      D[l + 2] = h(F.day[z] + (F.day[q] - F.day[z]) * w);
    }
    markRows(this.tex, (N + i) * G.nz, (N + i + 1) * G.nz);
    markRows(this.tex, (2 * N + i) * G.nz, (2 * N + i + 1) * G.nz);
  }

  private tell(i: number) {
    const L = this.layers[i];
    if (!L) return;
    const p = this.ctx.services.player.position, o = this.es.origin;
    const c = Math.cos(this.es.yaw), sn = Math.sin(this.es.yaw), dx = p.x - o[0], dz = p.z - o[2];
    const k = this.G.at(dx * c - dz * sn, dx * sn + dz * c), q = k < 0 ? -1 : L.floor.zone[k];
    if (q >= 0) this.api.tell(lum(L.now.subarray(q * STRIDE, q * STRIDE + 3)));
  }
}
