import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { sharpenWays } from '../blur/texelfit-ways.ts';
import type { BuildOpts } from '../build.ts';
import type { Finish } from '../looks/stage.ts';
import { clearBoards } from '../fix/doorsigns-boards.ts';
import { clamp } from '../geom.ts';
import { spaceSigns } from '../fix/doorsigns-apart.ts';
import { LIGHT_RANGE, type Fixture } from '../lightmap.ts';
import { Mesher, shade, type Mat, type UV } from '../mesher.ts';
import type { Door } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { fittedWayfinding, hangsLow } from '../v2/fixtures.ts';
import { hush } from '../v2/tpl-shared-signs.ts';
import { faceOf, needsWayfinding, owns, storefront, wayfindingSteps, wayOpts, type Mount, type Wayfinding } from './wayfinding.ts';
import { Faces, directionKey, drawDirection, drawDirectory, drawMark, markKey } from './wayfinding-art.ts';

type N = any;
const T: N = TSL;

const DARK = 0x2e333a, SILVER = 0xa9adb2;

const shared = new WeakMap<Surfaces, { mat: THREE.MeshStandardNodeMaterial; tex: N }>(), sharedNear: typeof shared = new WeakMap();
function faceMaterial(surf: Surfaces, tex: THREE.Texture, of = shared) {
  let s = of.get(surf);
  if (!s) {
    const map: N = T.texture(tex), mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.5 });
    mat.name = 'wayfinding'; mat.userData.weather = false;
    const q = T.positionWorld.xz.add(T.normalWorld.xz.mul(0.35)).sub(surf.xf.xy);
    const loc = T.vec2(q.x.mul(surf.xf.z).sub(q.y.mul(surf.xf.w)), q.x.mul(surf.xf.w).add(q.y.mul(surf.xf.z)));
    const L = T.saturate(surf.light.sample(loc.sub(surf.ext.xy).mul(surf.ext.zw)).rgb.mul(LIGHT_RANGE));
    mat.colorNode = map.rgb.mul(0.3);
    mat.aoNode = L.g;
    mat.emissiveNode = map.rgb.mul(T.max(T.attribute('color', 'vec3').rrr, L.mul(0.55)));
    of.set(surf, (s = { mat, tex: map }));
  }
  s.tex.value = tex;
  return s.mat;
}

export const facesStandIn = (surf: Surfaces, tex: THREE.Texture) => shared.get(surf)?.mat ?? faceMaterial(surf, tex);

const dropped = (faces: Faces, tex: THREE.Texture) => () => faces.dispose(tex);

const mix = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return f(16) | f(8) | f(0);
};

export function wayfinder(o: BuildOpts) {
  const on = needsWayfinding(o.plan, o.layout), rooms = o.plan.rooms;
  return {
    owns: (d: Door | 'exit') => on && (d === 'exit' || (!storefront(o.plan, o.tenant, d) && owns(rooms[d.a], rooms[d.b]))),
    *dress(M: Mesher, group: THREE.Group, fin: Finish[], fixtures: Fixture[]): Generator<void, void> {
      if (!on) return;
      try { yield* dressing(o, M, group, fin, fixtures); } catch (e) { console.warn('[interiors] wayfinding failed', e); }
      M.place();
    },
  };
}

export function dress(o: BuildOpts, M: Mesher, group: THREE.Group, fin: Finish[], fixtures: Fixture[]) { const g = dressing(o, M, group, fin, fixtures); while (!g.next().done); }
function* dressing(o: BuildOpts, M: Mesher, group: THREE.Group, fin: Finish[], fixtures: Fixture[]): Generator<void, void> {
  const low = o.ctx.config.quality === 'low', opts = wayOpts(o.plan, o.tenant, low, o.homes), { taken } = opts;
  const S = M.bufs.get('sign')?.pos ?? [];
  for (let i = 0; i + 11 < S.length; i += 12) taken.push({ at: [(S[i] + S[i + 6]) / 2, (S[i + 2] + S[i + 8]) / 2], r: Math.hypot(S[i + 6] - S[i], S[i + 8] - S[i + 2]) / 2, y0: S[i + 1], y1: S[i + 7] });
  const hanging = fixtures.filter((f) => hangsLow(o.plan, f.room) ?? (fin[f.room].lamp ? !/troffer|recessed|can|strip/.test(fin[f.room].lamp!) : fin[f.room].ceil === 'open')).map((f): XZ => [f.x, f.z]);
  const laid = fittedWayfinding(yield* wayfindingSteps(o.plan, o.layout, { ...opts, hanging }));
  yield;
  if (!laid) return;
  const wf = hush(laid);
  clearBoards(wf);

  yield;
  spaceSigns(wf, M);
  yield;
  const faces = new Faces(low, o.ctx.config.quality === 'ultra'), F = new Mesher(), pending: (() => void)[] = [];
  const face = (m: Mount, uv: UV, off: number, glow: number, back = false) => pending.push(() => {
    F.place(m.at[0], m.y, m.at[1], yawFromDir(m.n[0], m.n[1]));
    if (back) F.quad('sign', 0xffffff, [-m.w / 2, 0, off], [m.w, 0, 0], [0, m.h, 0], uv, glow);
    else F.quad('sign', 0xffffff, [m.w / 2, 0, -off], [-m.w, 0, 0], [0, m.h, 0], uv, glow);
  });
  const put = (m: Mount) => M.place(m.at[0], 0, m.at[1], yawFromDir(m.n[0], m.n[1]));
  const slab = (m: Mount, t: number, rim: number, col: number) => {
    put(m);
    M.box('metal', col, 0, m.y - rim, 0, m.w + rim * 2, m.h + rim * 2, t);
    if (m.ceil !== undefined && m.ceil > m.y + m.h + 0.05) for (const s of m.w > 0.8 ? [-0.36, 0.36] : [0]) {
      M.box('metal', SILVER, s * m.w, m.y + m.h, 0, 0.018, m.ceil - m.y - m.h, 0.018, 'tb');
      if (!low) M.cyl('metal', SILVER, s * m.w, m.ceil - 0.02, 0, 0.05, 0.02, 0.05, 8);
    }
  };
  const plate = (m: Mount, t: number, rim: number, col: number) => {
    put(m);
    M.box('metal', col, 0, m.y - rim, -t / 2, m.w + rim * 2, m.h + rim * 2, t);
    return t + 0.003;
  };
  const px = (m: number, per: number, cap: number) => Math.round(Math.min(cap, m * per));

  for (const d of wf.directions) {
    const W = px(d.w, 220, 576), H = Math.round((W * d.h) / d.w);
    const front = faces.add(directionKey(d, d.front), W, H, drawDirection(d, d.front));
    if (d.ceil !== undefined) {
      slab(d, 0.07, 0.025, DARK);
      face(d, front, 0.038, 0.62);
      face(d, faces.add(directionKey(d, d.back), W, H, drawDirection(d, d.back)), 0.038, 0.62, true);
    } else face(d, front, plate(d, 0.03, 0.02, DARK), 0.55);
  }
  const mats: { at: XZ; w: number; room: number }[] = [];
  for (const m of wf.marks) {
    const exit = m.kind === 'exit', H = m.blade ? (m.kind === 'room' ? 64 : 128) : exit ? 80 : m.kind === 'room' && m.h > 0.38 ? 112 : m.h > 0.5 ? 144 : 88;
    const uv = faces.add(markKey(m), Math.min(640, Math.round((H * m.w) / m.h)), H, drawMark(m));
    const glow = exit ? 0.9 : m.plain ? 0.25 : m.kind === 'room' ? 0.45 : 0.6;
    if (m.blade || m.ceil !== undefined) {
      slab(m, 0.06, 0.02, exit ? 0xe8e6e0 : DARK);
      if (m.ceil === undefined) for (const y of [0.2, 0.8]) M.box('metal', SILVER, m.w / 2 + 0.07, m.y + m.h * y, 0, 0.14, 0.025, 0.025);
      face(m, uv, 0.033, glow);
      if (m.blade) face(m, uv, 0.033, glow, true);
    } else if (m.plain) face(m, uv, plate(m, 0.015, 0.006, DARK), glow);
    else face(m, uv, plate(m, exit ? 0.1 : m.h < 0.38 || m.w > 1 ? 0.05 : 0.02, exit ? 0.025 : 0.012, exit ? 0xe4e2dc : SILVER), glow);
    if (m.frame) {
      const f = m.frame, r = o.plan.rooms[m.room], bar = 0.12, c = shade(mix(m.accent, 0xffffff, 0.1), 0.88);
      const up = Math.min(f.h + bar, m.ceil === undefined && m.y >= f.h ? m.y - 0.015 : f.h + bar);
      M.place(f.at[0], 0, f.at[1], yawFromDir(m.n[0], m.n[1]));
      if (f.wash) {
        const coat = fin[m.room], lo = coat.wainscot || coat.look?.rail !== undefined ? 1.04 : 0.16, [x0, x1] = f.wash;
        const lid = Math.max(f.h + 0.3, m.ceil === undefined ? m.y + m.h + 0.2 : 0), top = r.h - lid < 0.5 ? r.h : lid;
        flat(M, 'paint', c, x0, -f.w / 2, lo, f.h, 0.01); flat(M, 'paint', c, f.w / 2, x1, lo, f.h, 0.01); flat(M, 'paint', c, x0, x1, f.h, top, 0.01);
      }
      const rim = 0xe8e6e0;
      for (const s of f.posts) M.box('paint', rim, s * (f.w / 2 + bar / 2), 0, -0.02, bar, up, 0.06, 'b');
      if (up > f.h + 0.02) M.box('paint', rim, 0, f.h, -0.02, f.w, up - f.h, 0.06);
      for (const s of [-1, 1]) M.box('paint', c, s * (f.w / 2 - 0.006), 0, 0.08, 0.016, f.h, 0.18, 'tb');
      if (!mats.some((q) => q.room === m.room && Math.hypot(q.at[0] - f.at[0], q.at[1] - f.at[1]) < (q.w + f.w) / 2 + 0.6)) {
        mats.push({ at: f.at, w: f.w, room: m.room });
        floorQuad(M, floorMat(M, fin[m.room].floor), shade(mix(m.accent, 0x6a6660, 0.5), 0.8), -f.w / 2, f.w / 2, 0.1, 0.7, 0.015);
      }
    }
  }
  const dir = wf.directory;
  if (dir) {
    const W = dir.w > 1.5 ? 1024 : 640, uv = faces.add('directory', W, Math.round((W * dir.h) / dir.w), drawDirectory(wf, dir));
    if (dir.ceil !== undefined) { slab(dir, 0.08, 0.04, DARK); face(dir, uv, 0.043, 0.65); }
    else face(dir, uv, plate(dir, 0.06, 0.04, DARK), 0.65);
  }
  M.place();
  yield;
  dressWings(wf, M, fin);

  const tex = yield* faces.finishing();
  yield;
  for (const p of pending) p();
  const b = F.bufs.get('sign');
  if (!b) { faces.dispose(tex); return; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.idx);
  g.computeBoundingSphere();
  g.addEventListener('dispose', dropped(faces, tex));
  const mesh = new THREE.Mesh(g, faceMaterial(o.surf, tex));
  mesh.name = 'wayfinding'; mesh.matrixAutoUpdate = false; mesh.castShadow = false;
  mesh.userData.wayfinding = wf;
  group.add(mesh);
  sharpenWays(o.ctx, group, mesh, faces.list(), tex, (t) => faceMaterial(o.surf, t, sharedNear));
}

const floorMat = (M: Mesher, m: Mat): Mat => (M.bufs.has(m) && (!m.startsWith('lib:') || m.endsWith(':tint')) && !m.startsWith('weave:') ? m : 'paint');

function flat(M: Mesher, m: Mat, c: number, x0: number, x1: number, y0: number, y1: number, out: number) {
  if (x1 - x0 > 0.01 && y1 - y0 > 0.01) M.quad(m, c, [x1, y0, -out], [x0 - x1, 0, 0], [0, y1 - y0, 0]);
}

function floorQuad(M: Mesher, m: Mat, c: number, x0: number, x1: number, d0: number, d1: number, y = 0.006) {
  M.quad(m, c, [x0, y, -d0], [x1 - x0, 0, 0], [0, 0, d0 - d1]);
}

function dressWings(wf: Wayfinding, M: Mesher, fin: Finish[]) {
  const { plan, wings, net } = wf;
  if (wings.list.length < 2) return;
  const heads = plan.doors.filter((d) => d.kind === 'door' && d.b >= 0).map((d) => d.h).sort((p, q) => p - q);
  const base = Math.max(2.3, Math.min((heads[heads.length >> 1] ?? 2.2) + 0.12, plan.height - 0.3));
  for (const r of plan.rooms) {
    if (!wf.dressed(r) || r.kind !== 'corridor') continue;
    const sp = r.src.space, f = fin[r.i], L = f.look ?? {};
    if (sp?.surfaces?.wall || sp?.accents?.length || (sp?.features?.length && !r.src.spaceOf) || L.classic || L.bays || L.accent !== undefined) continue;
    const given = (L.wall || r.src.wallMaterial || wf.layout.finishes?.[r.src.finish ?? '']?.wall || 'paint').toLowerCase();
    if (f.wall !== 'wall_paint' && !(f.wall.startsWith('lib:') && /paint|drywall|gypsum|plaster/.test(given))) continue;
    const wm: Mat = f.wall === 'wall_paint' ? 'wall_paint' : 'paint', y0 = Math.min(base, r.h - 0.3), y1 = Math.min(r.h, y0 + clamp(r.h * 0.08, 0.24, 0.4));
    const B = r.box, whole = [0, 0.33, 0.66, 1].every((i) => [0, 0.5, 1].every((j) => wings.at(B.x0 + (B.x1 - B.x0) * i, B.z0 + (B.z1 - B.z0) * j, r.i) === wings.of[r.i]));
    for (const w of r.walls) {
      if (w.cuts.some((c) => c.kind === 'open' && c.t1 - c.t0 > w.len - 0.05 && c.y1 >= y1 - 0.05)) continue;
      const { n, at } = faceOf(plan, w, r.i), o = at(0), yaw = yawFromDir(n[0], n[1]), along = w.dx * Math.cos(yaw) - w.dz * Math.sin(yaw) > 0 ? 1 : -1;
      M.place(o[0], 0, o[1], yaw);
      const stripe = (k: number, a: number, b: number, lo: number) => {
        if (k < 0) return;
        const [p, q] = along > 0 ? [a, b] : [-b, -a];
        flat(M, wm, tone(wings.list[k].color, 0.92), p, q, lo, y1, 0.006);
      };
      const wingAt = (t: number) => wings.at(...at(t, 0.4), r.i);
      const run = (a: number, b: number, lo: number) => {
        if (b - a < 0.02) return;
        if (whole) { stripe(wings.of[r.i], a, b, lo); return; }
        for (let s = a; s < b - 0.01;) {
          const k = wingAt(Math.min(b, s + 0.05));
          let e = Math.min(b, s + 1);
          while (e < b && wingAt(e) === k) e = Math.min(b, e + 1);
          if (wingAt(e) !== k) { let l = Math.max(s, e - 1); for (let i = 0; i < 6; i++) { const m = (l + e) / 2; if (wingAt(m) === k) l = m; else e = m; } e = Math.max(l, s + 0.05); }
          stripe(k, s, Math.min(b, e), lo);
          s = e;
        }
      };
      let t = 0;
      for (const c of w.cuts.filter((q) => q.y1 > y0 && q.y0 < y1).sort((p, q) => p.t0 - q.t0)) {
        run(t, c.t0, y0);
        if (c.y1 < y1 - 0.08) run(Math.max(t, c.t0), c.t1, c.y1);
        t = Math.max(t, c.t1);
      }
      run(t, w.len, y0);
    }
  }
  M.place();

  const g = net.g, used: XZ[] = [];
  const bandable = (i: number) => { const r = plan.rooms[i]; return wf.dressed(r) && !r.look?.weave && !r.src.space?.accents?.some((q) => q.on === 'floor'); };
  const seams = plan.walls.filter((w) => w.left >= 0 && w.right >= 0 && w.cuts.some((c) => c.kind !== 'window'));
  for (let c = g.w; c < g.n - g.w; c++) {
    if (!net.hall[c]) continue;
    const room = net.room[c], [x, z] = net.pt(c), a = wings.at(x, z, room);
    if (a < 0) continue;
    for (const s of [1, g.w]) {
      if (!net.hall[c + s]) continue;
      const next = net.room[c + s], d: XZ = s === 1 ? [1, 0] : [0, 1], b = wings.at(x + d[0] * g.cell, z + d[1] * g.cell, next);
      if (b === a || b < 0 || !bandable(room) || !bandable(next) || used.some((q) => Math.hypot(q[0] - x, q[1] - z) < 9)) continue;
      let p: XZ = [x + (d[0] * g.cell) / 2, z + (d[1] * g.cell) / 2], half = 0;
      if (next !== room) {
        const ax = s === 1 ? 0 : 1, w = seams.find((q) => ((q.left === room && q.right === next) || (q.left === next && q.right === room)) && Math.abs(ax ? q.dx : q.dz) > 0.99 && Math.abs(q.a[ax] - p[ax]) < g.cell && p[1 - ax] > Math.min(q.a[1 - ax], q.b[1 - ax]) && p[1 - ax] < Math.max(q.a[1 - ax], q.b[1 - ax]));
        const t = w ? Math.abs(p[1 - ax] - w.a[1 - ax]) : 0, cut = w?.cuts.find((q) => q.kind !== 'window' && q.t0 <= t && q.t1 >= t);
        if (!w || !cut || cut.t1 - cut.t0 > 7 || cut.t1 - cut.t0 < 1.4) continue;
        p = [w.a[0] + (w.dx * (cut.t0 + cut.t1)) / 2, w.a[1] + (w.dz * (cut.t0 + cut.t1)) / 2];
        half = (cut.t1 - cut.t0) / 2;
      } else {
        const side: XZ = [d[1], d[0]], l1 = net.ray([x, z], side, 6), l0 = net.ray([x, z], [-side[0], -side[1]], 6);
        if (l1 + l0 > 7 || l1 + l0 < 1) { used.push([x, z]); continue; }
        p = [p[0] + (side[0] * (l1 - l0)) / 2, p[1] + (side[1] * (l1 - l0)) / 2];
        half = clamp((l1 + l0) / 2 + 0.3, 0.6, 4);
      }
      used.push(p);
      const fm = floorMat(M, fin[room].floor);
      M.place(p[0], 0, p[1], yawFromDir(d[0], d[1]));
      floorQuad(M, fm, tone(wings.list[b].color, 0.85), -half, half, 0.05, 0.45, 0.012);
      floorQuad(M, fm, tone(wings.list[a].color, 0.85), -half, half, -0.45, -0.05, 0.012);
      break;
    }
  }
  M.place();
}

const tone = (c: number, k: number) => shade(mix(c, 0xd8d4cc, 0.28), k);

export function showFaces(surf: Surfaces, faces: (THREE.Texture | undefined)[]) {
  [shared, sharedNear].forEach((of, i) => { const s = of.get(surf), t = faces[i]; if (s && t) s.tex.value = t; });
}
export const facesShown = (surf: Surfaces) => [shared, sharedNear].map((of) => of.get(surf)?.tex.value as THREE.Texture | undefined);
