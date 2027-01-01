import { originOn } from '../../../interiors/hillclimb/walkin-dh-seat2-hook.ts';
import * as THREE from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import { luminance } from '../../atmosphere.ts';
import { defineFeature, type Frame, type Graph, type Host } from '../../features.ts';
import { generatedFloor } from '../../interior.ts';
import { T, If, Loop, float, vec2, vec3, mix, max, min, clamp, smoothstep, saturate, dot, normalize, texture, uv, uf, u3, type N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { homeBake, layeredBake, shapedWithin, yieldsNow } from './bakes.ts';
import { CROSSFADE, Crossfade, Handover } from './fade.ts';
import { SunThrow } from './sun.ts';
import { findPanes, followsHour, readAuthored, readHome } from './sources.ts';
import { sliced } from '../../hillclimb/walkin-light-bounce.ts';
import { SIDE, Volume, type Clear, type Space, type Storey, type V3 } from './volume.ts';

const CELLS = SIDE * SIDE;
const STRAY = 9;
const TURNED = Math.cos((1.5 * Math.PI) / 180);
const BUDGET = 1.5;
const LAYING = 4;
const COLS = 4;
const v4 = (): N => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);
const unit = (c: ArrayLike<number>): V3 => { const l = Math.max(luminance(c), 1e-5); return [c[0] / l, c[1] / l, c[2] / l]; };

interface Place { key: string; storey: Storey; bare: boolean; building: string; rig?: () => unknown }

function rigOf(root: THREE.Object3D | null | undefined) {
  let rig: unknown = null;
  const look = (o: THREE.Object3D) => {
    rig = ((o as THREE.Mesh).material as N)?.look?.layers?.rig ?? null;
    for (let i = 0; !rig && i < o.children.length; i++) look(o.children[i]);
  };
  if (root) look(root);
  return rig;
}

export const SHAPE = {
  wall: 0.6, thing: 1.9,
  bias: 0.1,
  both: 1.1,
  behind: -0.2, withhold: 0.7,
  shy: 0.75, door: 0.7,
  ceiling: -0.45, under: -0.6,
  corner: -0.25, seam: -0.1,
  credit: 0.5, allow: 0.6,
  keep: 0.2,
  cool: 0.015, warm: 0.06,
  half: 0.06, hold: 1.2, thrown: 1.9,
  rise: 0.6, roof: 0.6, blush: 0.1,
};

function glazing(root: THREE.Object3D, lo: number, hi: number) {
  const out: number[] = [], v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh, mat = m.material as THREE.Material;
    if (!m.isMesh || !mat || Array.isArray(mat) || !mat.transparent || !/^glass/i.test(mat.name) || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const P = m.geometry.attributes.position, I = m.geometry.index, n = I ? I.count : P.count;
    if (!P?.array) return;
    for (let i = 0; i + 2 < n; i += 3) {
      const at = out.length;
      for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, I ? I.getX(i + j) : i + j).applyMatrix4(m.matrixWorld); out.push(v.x, v.y, v.z); }
      if (out[at + 1] < lo || out[at + 1] > hi) out.length = at;
    }
  });
  return out;
}

export default defineFeature({
  name: 'roomsbounce',
  order: 94,
  needs: ['normal', 'albedo', 'indirect'],
  create(h: Host) {
    const { ctx } = h;
    const tiles = new Crossfade(CELLS * 8 * COLS), data = tiles.next;
    const both = new Uint16Array(tiles.out.length * 2), tex = new THREE.DataTexture(both, SIDE * COLS, SIDE * 4, THREE.RGBAFormat, THREE.HalfFloatType);
    const upload = () => { both.set(tiles.out); tex.needsUpdate = true; };
    tex.name = 'roomsbounce.volume'; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
    const frame = v4();
    const U = v4();
    const V = v4();
    const bare = uf(0);
    const W = v4();
    const left = [v4(), v4(), v4(), v4()], now = [frame, U, V, W], over = uf(1), handover = new Handover();
    let leftVol: Volume | null = null, crossing = false;
    const thrownTint = u3(1, 1, 1);
    let thrown: SunThrow | null = null, sunOf: Volume | null = null, glowNow = 0, glowWas = 0, litSun = 0;
    const tintAim = new THREE.Vector3(1, 1, 1);
    const skyNow = () => { const D = h.env.daylight; return D ? luminance([D.color.r, D.color.g, D.color.b]) : 1 - h.state.night; };
    const K = (k: keyof typeof SHAPE): N => float(SHAPE[k]);

    let place: Place | null = null, vol: Volume | null = null, shownVol: Volume | null = null, shown = false, seen = '', fade = 0, jumped = 10;
    let job: Generator<void> | null = null, age = 0, cx = 0, cz = 0;
    let leaving = false, ready = false;
    let lit = { x: 0, y: -9, z: 0, day: -1, sun: -1, lamps: true, within: false, yields: 0 };
    ctx.events.on('player:teleport', () => { jumped = 10; });

    const clear: Clear = (ax, y, az, bx, bz) => {
      const d = Math.hypot(bx - ax, bz - az);
      if (h.shared.walkinAhead?.clear) return h.shared.walkinAhead.clear(ax, y, az, bx, bz);
      return !ctx.physics.raycast({ x: ax, y, z: az }, { x: (bx - ax) / d, y: 0, z: (bz - az) / d }, d, GROUP.static);
    };

    function keyNow() {
      const I = ctx.services.interiors, s = I?.inside, f = I?.floor;
      if (!h.state.indoors || !s || !f) return '';
      const g = I.heroGrade;
      return `${s.building.id}|${f.level}|${f.group?.uuid}|${g?.id ?? ''}|${g?.sealed ?? ''}`;
    }

    function find(key: string): Place | null {
      const I = ctx.services.interiors, s = I.inside!, f = I.floor!;
      if (f.survey || generatedFloor(ctx.scene)) return null;
      const A = I.authoredSurvey;
      if (A?.inside) {
        const info = I.heroInteriors?.find((q) => q.id === A.id), spec = (ctx.assets.get(A.id)?.extra as N)?.interior;
        const g = I.heroGrade;
        if (!info || !spec || !followsHour(spec)) return null;
        const rooms: Space[] = A.rooms.filter((r) => r.level === f.level && r.room.polygon?.[0]?.length > 2).map((r) => ({ id: r.room.id, poly: r.room.polygon, y: r.y, h: r.height }));
        if (!rooms.length) return null;
        const L = A.levels.find((l) => l.level === f.level), y = L?.y ?? f.floorY, ht = L?.height ?? f.height;
        const r = readAuthored(spec, originOn(info.origin, f.level), f.level, y, ht, !!g?.sealed);
        let rig: unknown = null, again = 0;
        const bake = () => layeredBake((rig ??= rigOf(info.object ?? f.group)), y, skyNow());
        const find = () => {
          if (!rig && again-- <= 0) { rig = rigOf(info.object ?? f.group); again = 30; }
          return rig;
        };
        return { key, building: s.building.id, bare: false, rig: find, storey: { floor: y, height: ht, rooms, panes: r.panes, bulbs: r.bulbs, authored: true, bake, reshape: r.reshape * (1 - 0.5 * smooth(0.3, 1, -(g?.bias ?? 0))) } };
      }
      if (f.rooms.length) return null;
      for (const c of ctx.scene.children) {
        if (!c.name.startsWith('home:')) continue;
        const e = ctx.assets.get(c.name.slice(5)), x = e?.extra as N;
        if (!x || x.buildingId !== s.building.id) continue;
        if (x.hifi !== true) return null;
        const fl = s.interior.floors.find((q) => q.level === f.level);
        const rooms: Space[] = (fl?.rooms ?? []).filter((r) => r.polygon?.[0]?.length > 2).map((r) => ({ id: r.id, poly: r.polygon, y: f.floorY, h: f.height }));
        if (!rooms.length) return null;
        const r = readHome(x, f.level);
        if (!r.listed) {
          const model = c.children.find((q) => q.visible);
          if (!model) return null;
          r.panes = findPanes(glazing(model, f.floorY - 0.2, f.floorY + f.height + 0.3), rooms);
        }
        const [mx, mz] = rooms[0].poly[0][0];
        return { key, building: s.building.id, bare: x.hifi !== true, storey: { floor: f.floorY, height: f.height, rooms, panes: r.panes, bulbs: r.bulbs, reshape: r.reshape, bare: x.hifi !== true, bake: () => homeBake(mx, f.floorY, mz, skyNow()) } };
      }
      return null;
    }

    const open = (to: V3) => (x: number, y: number, z: number) => {
      for (let t = 2; t < 90; t *= 1.45) {
        const b = ctx.geo.buildingAt(x + to[0] * t, z + to[2] * t);
        if (b && b.id !== place?.building && b.baseY + b.height > y + to[1] * t) return 0;
      }
      return 1;
    };

    const dayNow = () => h.env.daylight?.level ?? 1 - h.state.night;
    const sunNow = () => smooth(0, 0.12, h.env.sunDirection.y) * smooth(0.2, 0.7, h.state.weather.sun);
    const lampsNow = () => ctx.services.homes?.lampsOn !== false;
    const withinNow = (p: Place) => {
      const a = h.shared.homesunHalls;
      return !!p.rig && a?.shape === true && shapedWithin(a, p.rig());
    };

    function* relight(v: Volume, p: Place): Generator<void> {
      const s = h.state, D = h.env.daylight, day = dayNow(), sun = sunNow(), lamps = lampsNow();
      const to: V3 = [s.keyDir.x, s.keyDir.y, s.keyDir.z], k = h.shared.doorLight?.in?.sun ?? [1, 1, 1], st = unit([s.direct[0] * k[0], s.direct[1] * k[1], s.direct[2] * k[2]]);
      const within = withinNow(p);
      lit = { x: to[0], y: to[1], z: to[2], day, sun, lamps, within, yields: yieldsNow() };
      age = 0;
      const measured = !!thrown && !p.bare && h.state.shell;
      yield* v.relighting({
        day, to, sun, lamps, burns: p.storey.authored ? undefined : p.storey.bake?.()?.burns, open: open(to), measured, within,
        tint: D && day > 0.01 ? unit([D.color.r, D.color.g, D.color.b]) : [1, 1, 1],
        sunTint: st.map((c) => 1 + (c - 1) * 0.5) as V3,
      });
      for (let l = 0; l < 2; l++) for (let j = 0; j < SIDE; j++) {
        const o = (l * SIDE + j) * SIDE * 4 * COLS, i0 = j * SIDE * 4;
        for (let i = 0; i < SIDE * 4; i++) { data[o + i] = v.gain[l][i0 + i]; data[o + SIDE * 4 + i] = v.lean[l][i0 + i]; if (!l) { data[o + SIDE * 8 + i] = v.shape[i0 + i]; data[o + SIDE * 12 + i] = v.walls[i0 + i]; } else data[o + SIDE * 8 + i] = v.paneside[i0 + i]; }
        if ((j & 31) === 31) yield;
      }
      const was = shown ? shownVol : null;
      const same = !!was && was.cell === v.cell && was.storey.floor === v.storey.floor;
      if (leaving && fade > 0 && !h.capture && jumped <= 0) { ready = true; yield; }
      while (crossing && glowNow > 0.02 && !h.capture && jumped <= 0) { ready = true; yield; }
      leaving = ready = false;
      const cut = h.capture || jumped > 0 || !same || fade <= 0;
      if (cut) {
        if (crossing && was && fade > 0 && !h.capture && jumped <= 0) {
          const back = handover.on && leftVol?.storey.floor === v.storey.floor;
          both.set(tiles.out, tiles.out.length);
          now.forEach((u, i) => left[i].value.copy(u.value));
          leftVol = was; handover.begin(back);
        } else { handover.end(); leftVol = null; }
        crossing = false;
      }
      if (!cut && was !== v) tiles.shift(Math.round((v.x0 - was!.x0) / v.cell), Math.round((v.z0 - was!.z0) / v.cell), SIDE, COLS);
      tiles.commit(cut);
      upload(); thrown?.touch();
      frame.value.set(v.x0, v.z0, 1 / (v.cell * SIDE), Math.max(0.45, v.cell * 1.2));
      U.value.x = v.lo - 0.4; U.value.y = v.hi + 0.4;
      U.value.w = p.bare ? 0.5 : 0.45;
      V.value.set(v.storey.floor + v.layerAt(0), 1 / (v.layerAt(1) - v.layerAt(0)), v.storey.reshape, 0.01);
      bare.value = p.bare ? 1 : 0;
      W.value.x = v.storey.floor; W.value.y = 1 / Math.max(2, v.storey.height);
      shownVol = v; litSun = sun;
      if (thrown && v.sunny) {
        const fresh = sunOf !== v || cut;
        thrown.load(v.beam, v.x0, v.z0, v.cell, v.lo, fresh, to);
        sunOf = v;
        const c = unit([st[0] * 1.14, st[1] * 0.98, st[2] * 0.84]);
        tintAim.set(c[0], c[1], c[2]);
        if (fresh) thrownTint.value.copy(tintAim);
      }
      shown = true;
    }

    const drop = () => { handover.end(); leftVol = null; crossing = false; place = vol = shownVol = sunOf = job = null; shown = leaving = ready = false; fade = 0; glowNow = 0; };
    const build = (p: Place) => { const c = ctx.camera.position; cx = c.x; cz = c.z; vol = new Volume(p.storey, cx, cz, clear, true); job = h.capture ? relight(vol, p) : sliced(vol, relight(vol, p)); };
    const api = (h.shared.roomsbounce = { enabled: true, active: () => U.value.z > 0, volume: () => vol, handed: () => ({ shown: shownVol, share: handover.share }) });

    return {
      expose(px: N, _src: N, g: Graph) {
        const S = g.S, NB = g.buf.normal, AB = g.buf.albedo, IB = g.buf.indirect;
        if (!NB || !AB || !IB) return;
        const vis = h.shared.sunVis;
        if (typeof vis === 'function' && !thrown) thrown = new SunThrow(vis, g.raw?.passNode);
        if (thrown) thrown.scene = g.raw?.passNode;
        const atlas: N = thrown ? thrown.pack(tex, COLS, 2) : texture(tex);
        If(U.z.greaterThan(0), () => {
          const st = S.snap(uv()).toVar(), d = S.dist(st).toVar();
          If(d.lessThan(70), () => {
            const p = S.pos(st, d).toVar(), w = S.world(p).toVar(), moved = vec3(0).toVar();
            Loop({ start: 0, end: T.int(over.lessThan(1).select(2, 1)), type: 'int', name: 'storey' }, ({ storey }: N) => {
            const second = storey.greaterThan(0).toVar(), pick = (i: number): N => second.select(left[i], now[i]).toVar();
            const frame = pick(0), U = pick(1), V = pick(2), W = pick(3);
            const weight = second.select(over.oneMinus(), over).mul(now[1].z).toVar(), below = second.select(float(0.5), float(0)).toVar();
            const tap = (tile: number, row: number, st: N): N => atlas.sample(vec2(st.x.add(tile).div(COLS), st.y.mul(0.25).add(row * 0.25).add(below))).level(0);
            If(w.y.greaterThan(U.x).and(w.y.lessThan(U.y)), () => {
              const I = IB.sample(st).toVar(), known = T.step(0.25, I.a).toVar();
              If(known.add(bare).greaterThan(0.5), () => {
                const NR = NB.sample(st).toVar(), nv = vec3(NR.xyz).toVar();
                If(known.lessThan(0.5), () => { nv.assign(S.normal(st, p)); });
                const n = normalize(S.dir(nv).add(vec3(0, 1e-5, 0))).toVar();
                const q = w.xz.add(n.xz.mul(frame.w)).sub(frame.xy).mul(frame.z).toVar();
                const e = min(q, q.oneMinus()), rim = smoothstep(0, V.w, min(e.x, e.y)).toVar();
                const c = clamp(q, vec2(0.5 / SIDE), vec2(1 - 0.5 / SIDE)).toVar();
                const G = tap(0, 0, c).toVar();
                If(G.a.mul(rim).greaterThan(0.01), () => {
                  const up = saturate(w.y.sub(V.x).mul(V.y)).toVar();
                  const mean = vec3(mix(G.rgb, tap(0, 1, c).rgb, up)).toVar(), B4 = mix(tap(1, 0, c), tap(1, 1, c), up).toVar(), B = B4.xyz;
                  const X = tap(2, 0, c).toVar();
                  const faced = dot(n, B).sub(T.length(B).mul(0.25)).mul(mix(1, 0.5, saturate(n.y.negate())));
                  const gain = max(mean.mul(faced.add(1)), 0.3).toVar();
                  gain.mulAssign(mix(vec3(1), vec3(1.03, 1.0, 0.96), saturate(n.y.negate()).mul(V.z)));

                  const col = max(px, 0).toVar();
                  const part = vec3(col).toVar(), share = float(1).toVar(), more = vec3(0).toVar();
                  If(known.greaterThan(0.5), () => {
                    const ind = max(I.rgb, 0).mul(g.u.exposure).toVar(), a = AB.sample(st).toVar();
                    part.assign(min(ind, col));
                    const irr = T.luminance(ind).div(max(T.luminance(a.rgb), 0.08)).toVar();
                    const hold = mix(smoothstep(0.08, 0.3, irr), smoothstep(1.2, 2.6, irr).oneMinus(), T.step(1, T.luminance(gain)));
                    gain.assign(mix(vec3(1), gain, mix(0.35, 1, hold).mul(mix(1, 0.5, a.a))));
                    share.assign(mix(1, U.w, T.step(0.75, I.a)));

                    const Q = tap(2, 1, c).toVar();
                    If(max(X.x, Q.z.negate()).greaterThan(0.005), () => {
                      const s = X.x, ref = X.z.mul(W.z).mul(g.u.exposure).toVar();
                      const hgt = w.y.sub(W.x).toVar(), rel = saturate(hgt.mul(W.y)).toVar();
                      const down = saturate(n.y.negate()).toVar(), over = saturate(n.y).toVar(), side = saturate(over.add(down).oneMinus()).toVar();
                      const roof = smoothstep(0.62, 0.85, rel).toVar();
                      const shown0 = T.luminance(ind).toVar(), alb = T.luminance(a.rgb).toVar();
                      const face = dot(n.xz, B.xz).toVar(), pull = T.length(B.xz).toVar();

                      const at = clamp(w.xz.add(n.xz.mul(0.1)).sub(frame.xy).mul(frame.z), vec2(0.5 / SIDE), vec2(1 - 0.5 / SIDE)).toVar();
                      const off = tap(2, 0, at).w.toVar(), inw = tap(3, 0, at).xy.toVar();
                      const flat = n.xz.div(max(T.length(n.xz), 0.05)).toVar();
                      const across = smoothstep(0.5, 0.85, T.abs(dot(flat, inw.div(max(T.length(inw), 0.05))))).oneMinus().mul(smoothstep(0.3, 0.6, T.length(inw)));
                      const free = smoothstep(mix(float(0.45), float(0.2), across), mix(float(0.8), float(0.45), across), off).toVar();
                      const high = smoothstep(0.8, 0.93, rel).mul(free);
                      const c1 = face.div(max(pull, 0.05)).toVar(), bent = c1.mul(float(1.5).sub(c1.mul(c1).mul(0.5))).mul(pull).toVar();
                      const wallK = K('wall').mul(mix(float(1), float(0.4), smoothstep(-0.08, 0.08, bent)));
                      const axis = tap(3, 0, c).zw.toVar();
                      const twin = dot(axis, vec2(flat.x.mul(flat.x).sub(flat.y.mul(flat.y)), flat.x.mul(flat.y).mul(2))).sub(T.length(axis).mul(0.4)).mul(side);
                      const turn = bent.sub(K('bias').mul(pull).mul(side).mul(free)).mul(mix(wallK, K('thing'), free)).add(twin.mul(K('both')).mul(mix(0.3, 1, free))).mul(high.mul(0.8).oneMinus()).toVar();
                      const level = mix(K('under'), K('ceiling').mul(B4.w), roof).mul(down);
                      const deep = smoothstep(0.6, 1.0, T.luminance(mean)).mul(0.5).oneMinus();
                      const nook = K('corner').mul(X.y).mul(deep);
                      const seam = K('seam').mul(max(smoothstep(0, 0.7, hgt).oneMinus(), smoothstep(0.75, 1, rel))).mul(side);
                      const spared = Q.w.mul(K('door')).oneMinus().toVar();
                      const behind = saturate(dot(flat, Q.xy)).mul(side).mul(free.oneMinus()).mul(spared).toVar();
                      const stops = turn.add(level).add(nook).add(seam).add(K('behind').mul(behind)).toVar();
                      const known2 = T.step(0.01, ref).toVar();
                      const sure = known2.mul(smoothstep(0.3, 0.6, NR.w)).mul(smoothstep(0.06, 0.15, alb)).toVar();
                      const has = clamp(T.log2(max(irr, 0.01).div(max(ref, 0.01))), -2.5, 2.5).mul(sure).toVar();
                      const dir = T.sign(stops).toVar();
                      const given = clamp(has.mul(dir).sub(K('allow').add(down)), 0, 2).mul(K('credit'));
                      stops.subAssign(min(given, T.abs(stops).mul(0.7)).mul(dir));
                      const k = s.mul(mix(1, 0.5, a.a)).toVar();
                      const cool = saturate(bent).mul(K('cool')).mul(k), warm = saturate(bent.negate().mul(0.8).add(down.mul(0.5)).add(rel.oneMinus().mul(side).mul(0.3))).mul(K('warm')).mul(k).toVar();
                      const hue = vec3(float(1).sub(cool).add(warm), 1, float(1).add(cool.mul(1.4)).sub(warm.mul(1.3))).toVar();
                      hue.divAssign(T.luminance(hue));
                      const base = T.log2(max(T.luminance(mean), 0.05)).toVar();
                      const total = base.sub(max(base, 0).mul(behind).mul(K('withhold'))).add(stops.mul(k)).toVar();
                      const spare = mix(smoothstep(0.015, K('keep'), shown0).mul(0.5).add(0.5), smoothstep(0.6, 1.6, shown0).mul(0.5).oneMinus(), T.step(0, total));
                      const lit = mean.div(max(T.luminance(mean), 0.05)).mul(T.exp2(max(total.mul(spare), -2.6))).mul(hue);
                      gain.assign(mix(gain, max(lit, 0.15), smoothstep(0, 0.3, s)));
                      share.assign(mix(share, max(share, 0.8), s));

                      if (thrown) If(W.w.greaterThan(0.01).and(second.not()), () => {
                        const E = tap(COLS - 1, 1, c).toVar();
                        If(E.x.greaterThan(0.01), () => {
                          const to = E.yz.div(max(E.x, 1e-3)).toVar();
                          const L = normalize(vec3(to.x.mul(1.8), min(max(hgt.sub(0.4), 0), 3).mul(0.6).negate().sub(0.25), to.y.mul(1.8))).toVar();

                          const back = smoothstep(0.2, 0.8, dot(flat, thrown!.along.xz.div(max(T.length(thrown!.along.xz), 0.05)))).mul(side).mul(free.mul(0.7).oneMinus());
                          const sees = max(saturate(dot(n, L).mul(0.7).add(0.55)), over.mul(0.1)).mul(back.mul(K('shy')).mul(spared).oneMinus());

                          const e = max(E.x.sub(0.01), 0).toVar(), glow = e.mul(1.5).div(e.add(K('half')).add(E.w.mul(K('hold'))));
                          const fadeUp = mix(T.exp(max(hgt.sub(0.8), 0).mul(K('rise')).negate()), K('roof'), down.mul(roof));
                          const sunlit = smoothstep(0.3, 1.2, T.luminance(col).sub(shown0).div(shown0.add(0.05)));
                          const near = saturate(glow).mul(sees).mul(fadeUp).mul(W.w).mul(mix(1, 0.4, a.a)).mul(sunlit.mul(0.7).oneMinus()).mul(saturate(max(Q.z, Q.z.negate().sub(0.01))).oneMinus()).toVar();
                          const amt = near.mul(K('thrown')).toVar();
                          const fill = a.rgb.mul(mix(irr, ref, known2.mul(0.4)));
                          const add = min(fill, a.rgb.mul(2.5)).mul(thrownTint).mul(amt).toVar();
                          const room0 = shown0.mul(T.luminance(gain)).add(0.05);
                          more.assign(add.div(T.luminance(add).div(room0.mul(1.5)).add(room0.mul(0.5)).add(1)));
                          const blush = near.mul(K('blush')).toVar();
                          gain.mulAssign(vec3(blush.add(1), blush.mul(0.15).oneMinus(), blush.mul(1.6).oneMinus()));
                        });
                      });
                    });
                  }).Else(() => {
                    share.assign(smoothstep(1.3, 2.6, T.luminance(col)).oneMinus());
                  });
                  const k = G.a.mul(rim).mul(weight).mul(share).mul(smoothstep(45, 70, d).oneMinus()).toVar();
                  moved.addAssign(part.mul(gain.sub(1)).add(more).mul(k));
                });
              });
            });
            });
            px.assign(max(max(px, 0).add(moved), 0).add(min(px, 0)));
          });
        });
      },

      preRender(f: Frame) {
        const key = keyNow(), cam = ctx.camera.position, cut = h.capture || jumped > 0;
        if (jumped > 0 && f.dt > 0) jumped--;
        if (key !== seen && key && place && h.shared.walkinAhead?.same(seen, key)) place.key = seen = key;
        if (key !== seen) {
          seen = key;
          if (key) {
            const next = find(key);
            if (!next || cut || next.building !== place?.building) drop();
            place = next; ready = false;
            const other = shown && !!next && shownVol!.storey.floor !== next.storey.floor;
            leaving = other && !next!.storey.authored;
            crossing = other && !!next!.storey.authored;
            if (place) build(place);
          } else if (cut || !shown) drop();
          else job = null;
        }
        if (place && vol && key) {
          age += f.dt;
          if (!vol.whole && Math.hypot(cam.x - cx, cam.z - cz) > STRAY) build(place);
          else if (!job || cut) {
            const K = h.state.keyDir, day = dayNow(), lamps = lampsNow();
            const turned = K.x * lit.x + K.y * lit.y + K.z * lit.z < TURNED && (day > 0.01 || lit.day > 0.01);
            const moved = turned || Math.abs(day - lit.day) > 0.04 || Math.abs(sunNow() - lit.sun) > 0.08;
            const handed = withinNow(place) !== lit.within || (!place.storey.authored && yieldsNow() !== lit.yields && (cut || age > 0.25));
            if (lamps !== lit.lamps || handed || (moved && (cut || age > 1))) { job = sliced(vol, relight(vol, place)); if (crossing) ready = false; }
          }
          if (job && !(ready && fade > 0 && !cut)) {
            const end = performance.now() + (vol.pending ? LAYING : BUDGET);
            do { if (job.next().done) { job = null; break; } } while (h.capture || (!ready && performance.now() < end));
          }
        }
        if (cut ? tiles.finish() : tiles.step(f.dt)) { upload(); thrown?.touch(); }
        if (handover.on) { if (cut) handover.end(); else handover.step(f.dt); if (!handover.on) leftVol = null; }
        over.value = handover.share;
        const want = key && shown && !leaving && !h.shared.walkinAhead?.quiet ? 1 : 0;
        if (cut && want) fade = 1;
        else { const m = Math.max(0, f.dt) / 0.6; fade += Math.max(-m, Math.min(m, want - fade)); }
        if (!key && fade <= 0) drop();
        U.value.z = shown && api.enabled ? fade : 0;
        W.value.z = shownVol?.seen?.() ?? 1;
        if (thrown) {
          const own = h.shared.homeSun?.gain, open = typeof own === 'number' ? Math.min(1, own) : Math.min(1, h.room.sunLeak.value);
          const through = h.state.shell ? Math.max(0, open) * sunNow() : 0;
          const held = U.value.z > 0 && !!shownVol && shownVol === sunOf;
          const sun = cut || !held ? through : h.state.shell ? Math.max(0, open) * litSun : 0;
          const live = held && !crossing && shownVol!.sunny && sun > 0.01;
          const m = Math.max(0, f.dt) / CROSSFADE;
          if (live) {
            const goal = sun * (shownVol!.storey.authored ? Math.min(1, shownVol!.storey.reshape / 0.7) * 0.8 : 1);
            glowWas = cut || glowNow <= 0 ? goal : glowWas + Math.max(-m, Math.min(m, goal - glowWas));
          }
          glowNow = !held ? 0 : cut ? +live : Math.min(1, Math.max(0, glowNow + (live ? m : -m)));
          thrownTint.value.lerp(tintAim, cut ? 1 : 1 - Math.exp(-Math.max(0, f.dt) * 4));
          W.value.w = thrown.step(glowNow > 0, cam, f.dt, cut, !live) ? glowWas * glowNow : 0;
        }
      },
    };
  },
});
