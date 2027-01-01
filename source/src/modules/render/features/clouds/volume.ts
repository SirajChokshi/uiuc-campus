import * as THREE from 'three/webgpu';
import { T, Fn, If, Loop, float, vec2, vec3, vec4, mix, max, min, smoothstep, saturate, dot, exp, pow, normalize, texture, uv, fract, floor, abs, uf, u2, u3, type N } from '../../tsl.ts';

export const BASE = 1.5, TILE = 22;
const THICK = 2.6, EARTH = 800, REACH = 42, GUARD = 1.08;

const { sqrt, log2, select, luminance } = T;

function makeJitter() {
  const S = 64, n = S * S, a = new Float32Array(n);
  let s = 12345;
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; a[i] = (s >>> 8) / 16777216; }
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  let cur = a;
  for (let it = 0; it < 6; it++) {
    const nx = new Float32Array(n);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      let sum = 0;
      for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) sum += cur[((y + b) & 63) * S + ((x + c) & 63)];
      nx[i] = cur[i] - (sum / 9) * 0.9;
    }
    order.sort((p, q) => nx[p] - nx[q]);
    cur = new Float32Array(n);
    for (let i = 0; i < n; i++) cur[order[i]] = (i + 0.5) / n;
  }
  const data = Uint8Array.from(cur, (v) => v * 256);
  const tex = new THREE.DataTexture(data, S, S, THREE.RedFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

const quad = (name: string, node: N) => {
  const m = new THREE.NodeMaterial();
  m.name = name;
  m.depthTest = m.depthWrite = false;
  m.blending = THREE.NoBlending;
  m.fragmentNode = Fn(node)();
  return new THREE.QuadMesh(m);
};
const target = () => new THREE.RenderTarget(2, 2, { type: THREE.HalfFloatType, depthBuffer: false });

const ORDER = [0, 3, 1, 2];

interface SkyInputs { cloudLightDir: N; flash: N; flashDir: N; pixelAngle: N; }

export class CloudVolume {
  readonly u = {
    amount: T.uniform(0.3),
    deck: T.uniform(0),
    gloom: T.uniform(0),
    storm: T.uniform(0),
    rain: T.uniform(0),
    night: T.uniform(0),
    tall: T.uniform(1.2),
    base: T.uniform(BASE),
    sun: T.uniform(new THREE.Vector3(1, 1, 1)),
    sky: T.uniform(new THREE.Vector3(0.2, 0.25, 0.35)),
    bounce: T.uniform(new THREE.Vector3(0.1, 0.1, 0.1)),
    haze: T.uniform(0.03),
    dusk: T.uniform(0),
    glowDir: T.uniform(new THREE.Vector2(1, 0)),
    cirrus: uf(0.5),
    deckGlow: uf(1),
    cirrusSun: u3(1, 1, 1),
    cirrusAmb: u3(0.2, 0.2, 0.3),
    cirrusOff: u2(),
    cirrusDir: u3(0, 1, 0),
  };
  private full = target();
  private part = target();
  private hist = [target(), target()];
  private rays = T.uniform(new THREE.Matrix4());
  private prevRays = T.uniform(new THREE.Matrix4());
  private viewProj = T.uniform(new THREE.Matrix4()).setGroup(T.renderGroup);
  private dims = T.uniform(new THREE.Vector4());
  private cell = T.uniform(new THREE.Vector4(1, 0, 0, 0));
  private blendU = T.uniform(new THREE.Vector4());
  private drift = T.uniform(new THREE.Vector2());
  private budget = T.uniform(1);
  readonly wind = new THREE.Vector2();
  private origin = T.uniform(new THREE.Vector2());
  private spin = T.uniform(0);
  private cirrusTex: N;
  private trace: N = texture(this.full.texture);
  private history: N = texture(this.hist[0].texture);
  readonly buffer: N = texture(this.hist[1].texture);
  private march: THREE.QuadMesh;
  private resolve: THREE.QuadMesh;
  private n = 0;
  private scale: number;
  private widest: number;
  private steps: number;
  private size = new THREE.Vector2();
  private m = new THREE.Matrix4();
  private rot = new THREE.Matrix4();
  private last = new THREE.Vector2();
  private valid = false;
  private seen = new THREE.Vector2();
  private inp: SkyInputs;

  constructor(inp: SkyInputs, air: (d: N) => N, mapTex: THREE.Texture, volTex: THREE.Texture, cirrusTex: THREE.Texture, ultra: boolean) {
    this.cirrusTex = texture(cirrusTex);
    this.inp = inp;
    this.scale = ultra ? 0.75 : 0.6;
    this.widest = ultra ? 1440 : 1080;
    this.steps = ultra ? 72 : 56;
    const u = this.u, map = texture(mapTex), vol = T.texture3D(volTex), jit = texture(makeJitter());
    const taps = ultra ? [0.05, 0.1, 0.2, 0.4, 0.9] : [0.06, 0.14, 0.32, 0.85];

    this.march = quad('env.clouds.march', () => {
      const px = floor(uv().mul(this.dims.zw).div(this.cell.x)).toVar();
      const st = px.mul(this.cell.x).add(this.cell.yz).add(0.5).mul(this.dims.xy);
      const d = normalize(this.rays.mul(vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), 0.5, 1)).xyz).toVar();
      const out = vec4(0).toVar();
      If(d.y.greaterThan(0.003), () => {
        const shell = (k: N): N => k.mul(2).div(sqrt(d.y.mul(d.y).add(k.mul(2 / EARTH))).add(d.y));
        const alt = (t: N): N => t.mul(d.y.add(t.div(2 * EARTH))).sub(u.base);
        const deck = u.deck, heavy = smoothstep(0.4, 0.75, u.amount).toVar();
        const t0 = shell(u.base).toVar(), tTop = shell(u.base.add(mix(u.tall, 0.9, deck))).toVar();
        const t1 = min(tTop, max(t0.add(4), min(t0.add(16), REACH))).toVar();
        const o3 = vec3(this.origin.x, 0, this.origin.y).toVar();
        const place = (t: N, h: N): N => vec3(d.x.mul(t), h, d.z.mul(t)).add(o3);

        const L = vec3(inp.cloudLightDir.x, max(inp.cloudLightDir.y, 0.02), inp.cloudLightDir.z).normalize().toVar();
        const c = dot(d, inp.cloudLightDir).toVar();
        const hg = (g: number): N => float(1 - g * g).div(pow(float(1 + g * g).sub(c.mul(2 * g)), 1.5));
        const ph1 = min(mix(hg(-0.3), hg(0.75), 0.55), 5).toVar();
        const ph2 = min(mix(hg(-0.15), hg(0.4), 0.55), 2.2).toVar();
        const ph3 = mix(hg(-0.08), hg(0.2), 0.55).toVar();
        const lining = min(hg(0.92), 30).toVar();
        const away = saturate(float(1).sub(c.mul(1.2).add(0.35))).toVar();

        const jitter = fract(jit.sample(px.add(0.5).div(64)).level(0).r.add(this.cell.w)).toVar();
        const sigma = mix(mix(55, 70, u.gloom), 45, deck).toVar();

        const steep = mix(3.2, 3.6, heavy).toVar();
        const column = (p: N, lod: N): N => {
          const m = map.sample(p.xz.mul(1 / TILE)).level(lod).toVar();
          const core = saturate(m.r.sub(u.amount.oneMinus()).mul(steep)).toVar();
          const H = u.tall.mul(mix(mix(0.4, 1, m.g), mix(0.38, 0.55, m.g).add(smoothstep(0.6, 1, m.r).mul(smoothstep(0.3, 0.9, m.g)).mul(0.5)), heavy)).min(u.tall);
          return vec3(core, H, m.a);
        };
        const spin = this.spin;
        const coarse = (p: N): N => vol.sample(p.add(vec3(p.y.mul(0.25), 0, p.y.mul(0.15))).mul(vec3(0.48, 0.55, 0.48)).add(vec3(0, spin.negate(), 0))).level(0).rg;
        const roll = (p: N): N => vol.sample(p.mul(vec3(0.42, 0.6, 0.5)).add(vec3(0.5, spin, 0.2))).level(0).rg;
        const scuddy = saturate(u.rain.mul(0.8).add(u.storm)).toVar(), drizzle = u.rain.mul(u.storm.oneMinus()).toVar();
        const deckBase = (col: N, n: N): N => col.z.oneMinus().mul(mix(0.2, 0.3, u.storm)).add(n.oneMinus().mul(mix(0.1, 0.22, u.gloom))).add(scuddy.mul(0.14));
        const deckShape = (p: N, col: N, n: N, g: N): N => {
          const low = deckBase(col, n).toVar();
          const v = saturate(p.y.sub(low).mul(mix(8, 6, u.rain))).mul(saturate(float(0.9).sub(p.y).mul(6)));
          const main = saturate(v.mul(1.5).sub(n.oneMinus().mul(0.5)).mul(1.5));
          const scud = saturate(n.add(g.mul(0.3)).add(col.z.mul(0.2)).sub(1.02).mul(3.5)).mul(scuddy).mul(smoothstep(0.0, 0.08, p.y)).mul(saturate(low.sub(p.y).mul(5).oneMinus()));
          return max(main, scud.mul(0.5).mul(saturate(float(0.6).sub(p.y).mul(5))));
        };
        const body = (p: N, col: N, n: N): N => {
          const y = p.y.max(0).div(col.y).toVar(), r = col.x.oneMinus().toVar(), yy = max(y.sub(0.15), 0).div(0.85).toVar();
          const prof = saturate(sqrt(r.mul(r).add(yy.mul(yy))).oneMinus().mul(1.6));
          return saturate(prof.sub(n.oneMinus().mul(mix(0.75, 1.08, smoothstep(0.02, 0.4, y)))));
        };

        const len = t1.sub(t0).toVar();
        const clipped = saturate(tTop.sub(t1).mul(0.5)).mul(deck.oneMinus()).toVar();
        const unit = len.div(this.steps * 0.5).mul(this.budget).toVar();
        const t = t0.add(max(unit.mul(0.6), t0.mul(0.006)).mul(jitter.mul(2))).toVar();
        const trans = float(1).toVar(), acc = vec3(0).toVar(), depth = float(0).toVar(), miss = float(9).toVar();
        const lod0 = max(log2(t0.mul(0.25)), 0).toVar();
        Loop(this.steps + 16, () => {
          If(t.greaterThan(t1), () => { T.Break(); });
          const h = alt(t).toVar();
          const p = place(t, h).toVar();
          const far = smoothstep(6, 30, t).toVar();
          const along = saturate(t.sub(t0).div(len)).toVar();
          const fine = max(unit.mul(mix(0.45, 1.2, along)), mix(0.035, 0.12, far)).toVar();
          const ds = fine.mul(2.6).toVar();
          const col = column(p, lod0).toVar();
          If(col.x.greaterThan(0.002).and(h.lessThan(col.y)).or(deck.greaterThan(0.001)), () => {
            const nn = coarse(p).toVar();
            const b0 = body(p, col, nn.r).toVar();
            const gain = mix(5, 3, far).toVar();
            const cut = saturate(h.mul(30)).mul(deck.oneMinus().max(0.3)).toVar();
            const dens = saturate(b0.mul(gain).mul(1.2)).mul(cut).toVar();
            const dk = float(0).toVar(), dn = vec2(0).toVar();
            If(deck.greaterThan(0.001), () => { dn.assign(roll(p)); dk.assign(deckShape(p, col, dn.r, dn.g.oneMinus())); dens.assign(max(dens, dk.mul(deck))); });
            If(dens.greaterThan(0.003), () => {
              If(miss.greaterThan(3).and(deck.lessThan(0.5)), () => {
                t.assign(max(t.sub(ds.mul(0.75)), t0));
                ds.assign(0);
                miss.assign(0);
              }).Else(() => {
                miss.assign(0);
                ds.assign(fine.mul(trans.oneMinus().mul(1.2).add(0.7)));
                const e = mix(0.42, 0, far).toVar();
                If(far.lessThan(1), () => {
                  const f = vol.sample(p.mul(1.35).add(vec3(0.31, spin.mul(-2), 0.77))).level(0).g.toVar();
                  const ero = mix(f, f.oneMinus(), saturate(h.mul(5)).mul(deck.oneMinus()).max(u.storm.mul(0.6))).mul(e).toVar();
                  const lift = saturate(h.mul(3)).toVar();
                  const sharp = saturate(b0.mul(mix(2, 2.4, lift)).sub(ero).mul(gain.mul(mix(0.5, 0.7, lift))));
                  const soft = saturate(dk.sub(ero.mul(0.6).mul(saturate(dk.mul(1.3)).oneMinus().add(0.3))));
                  dens.assign(max(sharp.mul(cut), soft.mul(deck)));
                });
                dens.mulAssign(mix(1, smoothstep(0.55, 1, along).oneMinus(), clipped));
                If(dens.greaterThan(0.003), () => {
                  const tau = dens.mul(0.6).toVar();
                  let at = 0.02;
                  const reach = jitter.mul(0.3).add(0.85).toVar();
                  for (let i = 0; i < taps.length; i++) {
                    const w = taps[i], mid = at + w / 2; at += w;
                    const o = i > 1 ? reach.mul(mid) : float(mid);
                    const q = p.add(L.mul(o)).toVar();
                    const cq = i < 2 ? col : column(q, lod0.add(i)).toVar();
                    let s: N;
                    if (i < 3) {
                      const nq = coarse(q).r.toVar();
                      s = max(saturate(body(q, cq, nq).mul(i < 2 ? 5 : 2.5)), i === 0 ? deck.mul(nq).mul(0.8) : saturate(q.y.mul(4)).mul(deck.mul(0.6)));
                    } else s = cq.x.mul(saturate(cq.y.sub(q.y).mul(2))).mul(0.7);
                    tau.addAssign(s.mul(w * 28).mul(mix(1, i < 2 ? 0.8 : 0.4, u.dusk)));
                  }
                  const up = saturate(h.div(col.y)).toVar();
                  const powder = mix(1, mix(0.45, 1.25, exp(tau.mul(-1.2)).oneMinus()), away);
                  const deep = mix(0.14, mix(0.36, 0.16, up).mul(mix(1.2, 0.6, col.x)), u.dusk).div(tau.mul(mix(0.12, 0.09, u.dusk)).add(1));
                  const direct = exp(tau.negate()).mul(ph1.mul(powder).add(lining.mul(0.12).mul(exp(tau.mul(-1.0))))).mul(0.8)
                    .add(exp(tau.mul(-0.45)).mul(ph2).mul(mix(1, powder, 0.5)).mul(0.55))
                    .add(exp(tau.mul(-0.2)).mul(ph3).mul(0.32))
                    .add(deep);
                  const above = coarse(p.add(vec3(0, 0.16, 0))).r;
                  const mass = saturate(col.y.mul(sqrt(col.x)).sub(h).mul(1.1)).mul(col.x.mul(0.8).add(0.2)).mul(above.mul(0.8).add(0.5));
                  const vis = exp(mass.mul(-1.8)).mul(mix(0.65, 1.15, nn.r.oneMinus().mul(0.6).add(up.mul(0.4)))).toVar();
                  const lit = u.sky.mul(vis.add(0.17)).mul(mix(1, 0.85, u.dusk)).add(u.bounce.mul(vis.oneMinus()).mul(0.2))
                    .add(u.sun.mul(direct).mul(0.8)).toVar();
                  If(deck.greaterThan(0.001), () => {
                    const relief = roll(p.add(vec3(L.x, 0.8, L.z).mul(0.12))).r.sub(dn.r).mul(far.oneMinus());
                    const big = map.sample(p.xz.mul(1 / (TILE * 2.3)).add(0.3)).level(0).a;
                    const turned = vec2(p.x.mul(0.8).sub(p.z.mul(0.6)), p.z.mul(0.8).add(p.x.mul(0.6)));
                    const cells = map.sample(turned.mul(vec2(2.2, 2.6).div(TILE))).level(lod0.add(1.5).add(drizzle)).a;
                    const tex = dn.r.mul(0.7).add(dn.g.mul(0.3)).sub(0.5);
                    const into = h.sub(deckBase(col, dn.r)).toVar();
                    const raw = col.z.mul(0.5).add(cells.mul(0.32)).add(big.sub(0.5).mul(0.8)).add(0.09).add(tex.mul(mix(0.6, 0.3, far))).add(saturate(into.mul(-8)).mul(0.25)).sub(saturate(into.mul(5)).mul(0.12));
                    const thick = smoothstep(mix(0.18, 0.1, drizzle), mix(0.82, 0.9, drizzle), raw).toVar();
                    const contrast = mix(1, 0.8, u.rain).add(u.storm.mul(0.55)).mul(u.night.mul(-0.4).add(1));
                    const glow = mix(1.12, mix(mix(1.75, 2.3, u.gloom), mix(0.67, 0.37, u.gloom), thick), contrast).mul(relief.mul(-1.1).add(1)).mul(mix(0.85, 1, deck));
                    const tint = mix(vec3(1.03, 1.0, 0.97), mix(mix(vec3(0.93, 0.98, 1.06), vec3(0.9, 0.97, 1.08), u.gloom), vec3(0.88, 1.0, 1.02), u.storm), thick);
                    lit.assign(mix(lit, u.sky.mul(glow).mul(tint).add(u.sun.mul(exp(tau.mul(-0.5)).mul(ph3).mul(thick.oneMinus()))), deck));
                  });
                  const a = exp(dens.mul(ds).mul(sigma).negate()).oneMinus().mul(trans).toVar();
                  acc.addAssign(lit.mul(a));
                  depth.addAssign(t.mul(a));
                  trans.subAssign(a);
                  If(trans.lessThan(0.02), () => { T.Break(); });
                }).Else(() => { ds.assign(fine); });
              });
            }).Else(() => { miss.addAssign(1); ds.assign(select(miss.lessThan(4), fine.mul(1.2), ds)); });
          }).Else(() => { miss.addAssign(2); });
          t.addAssign(ds);
        });
        const cover = trans.oneMinus().toVar();
        const dist = depth.div(max(cover, 1e-3)).toVar();
        const alpha = saturate(cover.div(0.98)).toVar();
        acc.mulAssign(alpha.div(max(cover, 1e-4)));
        const dist2 = mix(t0, dist, saturate(cover.mul(4))).toVar();
        const fill = alpha.oneMinus().mul(smoothstep(0.3, 0.9, deck)).toVar();
        acc.addAssign(u.sky.mul(fill).mul(1.3));
        alpha.addAssign(fill);
        const side = dot(d.xz, u.glowDir).mul(0.5).add(0.5);
        acc.mulAssign(mix(1, mix(0.7, 1.15, side), u.dusk.mul(deck.oneMinus()).mul(saturate(float(1).sub(inp.cloudLightDir.y.mul(8))))));
        const sky = air(d).toVar();
        const ext = exp(vec3(0.75, 1.0, 1.35).mul(dist2.mul(u.haze)).negate()).toVar();
        const edge = smoothstep(0.003, 0.035, d.y).min(smoothstep(REACH * 0.65, REACH, dist2).oneMinus());
        out.assign(vec4(acc.mul(ext).add(sky.mul(alpha).mul(ext.oneMinus())), alpha).mul(max(edge, deck.mul(smoothstep(0.003, 0.04, d.y)))));
      });
      return out;
    });

    this.resolve = quad('env.clouds.resolve', () => {
      const st = uv();
      const px = floor(st.mul(this.dims.zw)).toVar();
      const stride = this.cell.x, tsize = this.dims.zw.div(stride).toVar();
      const cc = floor(px.div(stride)).toVar();
      const texel = cc.add(0.5).div(tsize).toVar(), dt = vec2(1).div(tsize).toVar();
      const at = (x: number, y: number) => this.trace.sample(texel.add(dt.mul(vec2(x, y)))).level(0);
      const gc = px.sub(this.cell.yz).div(stride).add(0.5).div(tsize).toVar();
      const centre = at(0, 0).toVar();
      const sum = centre.mul(4).toVar(), m1 = centre.toVar(), m2 = centre.mul(centre).toVar();
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const s = at(x, y).toVar();
        sum.addAssign(s.mul(x && y ? 1 : 2)); m1.addAssign(s); m2.addAssign(s.mul(s));
      }
      const soft = sum.div(12).toVar(), mean = m1.div(9).toVar(), dev = sqrt(max(m2.div(9).sub(mean.mul(mean)), vec4(0))).toVar();
      const own = float(1).sub(saturate(abs(px.sub(cc.mul(stride)).sub(this.cell.yz)).dot(vec2(1)))).toVar();
      const interp = this.trace.sample(gc).level(0).toVar();
      const fresh = mix(centre, soft, this.blendU.z).toVar();
      const nearby = mix(interp, soft, max(this.blendU.z, 0.35)).toVar();

      const d = normalize(this.rays.mul(vec4(st.x.mul(2).sub(1), st.y.mul(-2).add(1), 0.5, 1)).xyz).toVar();
      const dy = max(d.y, 0.03).toVar();
      const dist = this.u.base.mul(2).div(sqrt(dy.mul(dy).add(this.u.base.mul(2 / EARTH))).add(dy));
      const q = this.prevRays.mul(vec4(d.mul(dist).sub(vec3(this.drift.x, 0, this.drift.y)), 1)).toVar();
      const prev = q.xy.div(max(q.w, 1e-4)).mul(vec2(0.5, -0.5)).add(0.5).toVar();
      const ok = q.w.greaterThan(0).and(prev.x.greaterThan(0)).and(prev.x.lessThan(1)).and(prev.y.greaterThan(0)).and(prev.y.lessThan(1)).and(this.blendU.w.greaterThan(0.5));
      const out = select(stride.lessThan(1.5), fresh, nearby).toVar();
      If(ok, () => {
        const pos = prev.mul(this.dims.zw).toVar(), c1 = floor(pos.sub(0.5)).add(0.5).toVar(), f = pos.sub(c1).toVar();
        const w0 = f.mul(f.mul(f.mul(-0.5).add(1)).sub(0.5)), w1 = f.mul(f).mul(f.mul(1.5).sub(2.5)).add(1);
        const w2 = f.mul(f.mul(f.mul(-1.5).add(2)).add(0.5)), w3 = f.mul(f).mul(f.mul(0.5).sub(0.5));
        const w12 = w1.add(w2).toVar(), o12 = w2.div(w12);
        const p0 = c1.sub(1).mul(this.dims.xy).toVar(), p3 = c1.add(2).mul(this.dims.xy).toVar(), p12 = c1.add(o12).mul(this.dims.xy).toVar();
        const H = (x: N, y: N) => this.history.sample(vec2(x, y)).level(0);
        const ka = w12.x.mul(w0.y), kb = w0.x.mul(w12.y), kc = w12.x.mul(w12.y), kd = w3.x.mul(w12.y), ke = w12.x.mul(w3.y);
        const hist = max(H(p12.x, p0.y).mul(ka).add(H(p0.x, p12.y).mul(kb)).add(H(p12.x, p12.y).mul(kc)).add(H(p3.x, p12.y).mul(kd)).add(H(p12.x, p3.y).mul(ke)).div(ka.add(kb).add(kc).add(kd).add(ke)), vec4(0)).toVar();
        const g = dev.mul(this.blendU.y).toVar();
        const clamped = select(this.blendU.y.greaterThan(20), hist, hist.clamp(mean.sub(g), mean.add(g)));
        const w = this.blendU.x;
        out.assign(mix(clamped, mix(nearby, fresh, own), mix(w.mul(0.12), w, own)));
      });
      return vec4(min(out.rgb, vec3(60)), saturate(out.a));
    });
  }

  composite(d: N, col: N): N {
    const u = this.u, inp = this.inp, ci = this.cirrusTex;
    const c = col.toVar();
    If(u.cirrus.greaterThan(0.01), () => {
      const y = max(d.y, 0.01).toVar(), K = 9;
      const t = float(2 * K).div(sqrt(y.mul(y).add((2 * K) / 3000)).add(y)).toVar();
      const p = d.xz.mul(t).add(u.cirrusOff).toVar();
      const r = vec2(p.x.mul(0.83).add(p.y.mul(0.56)), p.y.mul(0.83).sub(p.x.mul(0.56))).toVar();
      const lod = max(log2(t.mul(inp.pixelAngle).mul(512 / 40).div(sqrt(max(y, 0.05))).mul(0.5)), 0).toVar();
      const broad = ci.sample(r.mul(1 / 110).add(0.21)).level(0).toVar();
      const wv = r.add(vec2(T.sin(r.y.mul(0.045)).mul(5), T.sin(r.x.mul(0.035).add(1)).mul(9))).toVar();
      const s1 = ci.sample(wv.mul(1 / 36)).level(lod).toVar();
      const s2 = ci.sample(vec2(wv.x.mul(0.993).sub(wv.y.mul(0.12)), wv.y.mul(0.993).add(wv.x.mul(0.12))).mul(vec2(1 / 16, 1 / 22)).add(0.4)).level(lod.add(1)).toVar();
      const field = smoothstep(0.55, 1.0, broad.b.mul(0.6).add(s1.a.mul(0.45))).mul(u.cirrus);
      const streak = smoothstep(0.4, 1.0, s1.g.mul(0.8).add(s2.g.mul(0.25)));
      const fib = streak.mul(smoothstep(0.2, 0.95, s1.r.mul(0.55).add(s2.r.mul(0.45))).mul(0.65).add(0.35));
      const a = saturate(field.mul(fib).mul(1.2)).mul(smoothstep(0.05, 0.32, d.y));
      const cs = dot(d, u.cirrusDir);
      const phase = float(0.51).div(pow(float(1.49).sub(cs.mul(1.4)), 1.5)).min(4).mul(0.45).add(0.6);
      c.assign(mix(c, u.cirrusAmb.add(u.cirrusSun.mul(phase)), a.mul(0.6)));
    });
    const q = this.viewProj.mul(vec4(d, 0)).toVar();
    const at = q.xy.div(max(q.w, 1e-4)).mul(vec2(0.5, -0.5)).add(0.5).toVar();
    const off = abs(at.sub(0.5));
    const seen = T.step(0, q.w).mul(smoothstep(0.5, 0.6, max(off.x, off.y)).oneMinus());
    const cl = this.buffer.sample(at).level(0).mul(seen).toVar();
    const bolt = inp.flash.mul(pow(saturate(dot(d, inp.flashDir)), 8).mul(3).add(0.25)).mul(cl.a).mul(saturate(luminance(cl.rgb).mul(u.deckGlow)).mul(1.2).add(0.4));
    return c.mul(cl.a.oneMinus()).add(cl.rgb).add(bolt);
  }

  render(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, snap: boolean, samples: number, blend: number) {
    renderer.getDrawingBufferSize(this.size);
    const k = Math.min(this.scale, this.widest / Math.max(1, this.size.x));
    const w = Math.max(2, 2 * Math.round((this.size.x * k) / 2)), h = Math.max(2, 2 * Math.round((this.size.y * k) / 2));
    if (!this.valid || w !== this.full.width || h !== this.full.height) {
      for (const t of [this.full, ...this.hist]) t.setSize(w, h);
      this.part.setSize(w / 2, h / 2);
      this.dims.value.set(1 / w, 1 / h, w, h);
      snap = true;
      this.valid = true;
    }
    const o = (this.origin.value as THREE.Vector2).set(this.wind.x + camera.matrixWorld.elements[12] / 1000, this.wind.y + camera.matrixWorld.elements[14] / 1000);
    this.spin.value = this.wind.x * 0.04;
    this.rot.extractRotation(camera.matrixWorld);
    this.m.makeScale(GUARD, GUARD, 1).premultiply(camera.projectionMatrixInverse);
    this.rays.value.multiplyMatrices(this.rot, this.m);
    this.drift.value.set(this.last.x - o.x, this.last.y - o.y);
    if (this.drift.value.lengthSq() > 0.25) this.drift.value.set(0, 0);
    this.last.set(o.x, o.y);
    const U: N = this.u, lit = U.sun.value.y + U.sky.value.y, cover = U.amount.value + U.deck.value;
    const moved = Math.max(Math.abs(cover - this.seen.x) / 0.004, Math.abs(lit - this.seen.y) / (Math.max(lit, 0.05) * 0.01));
    this.seen.set(cover, lit);
    blend = Math.max(blend, Math.min(0.35, 0.12 + moved * 0.1));
    const prev = renderer.getRenderTarget();
    const vp = this.m.makeScale(1 / GUARD, 1 / GUARD, 1).multiply(camera.projectionMatrix).multiply(this.rot.invert());
    const passes = snap ? Math.max(1, samples) : 1;
    for (let i = 0; i < passes; i++) {
      const n = this.n++;
      if (snap) {
        this.cell.value.set(1, 0, 0, (n * 0.618034) % 1);
        this.budget.value = samples >= 3 ? 1 : 1.8;
        const first = i === 0;
        this.blendU.value.set(1 / (i + 1), 100, first ? (samples > 2 ? 0.5 : 0.8) : 0.25, first ? 0 : 1);
      } else {
        const j = ORDER[n & 3];
        this.cell.value.set(2, j & 1, j >> 1, ((n >> 2) * 0.618034) % 1);
        this.budget.value = 1;
        this.blendU.value.set(Math.min(1, blend * 2.5), blend > 0.25 ? 1.5 : 2.5, 0.1, 1);
      }
      const rt = snap ? this.full : this.part;
      renderer.setRenderTarget(rt);
      this.march.render(renderer);
      this.trace.value = rt.texture;
      this.history.value = this.hist[0].texture;
      renderer.setRenderTarget(this.hist[1]);
      this.resolve.render(renderer);
      this.buffer.value = this.hist[1].texture;
      this.hist.reverse();
      this.prevRays.value.copy(vp);
      this.drift.value.set(0, 0);
    }
    this.viewProj.value.copy(vp);
    renderer.setRenderTarget(prev);
  }
}
