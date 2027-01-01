import * as THREE from 'three/webgpu';
import { outlook } from '../../core/outlook.ts';
import type { Ctx } from '../../core/types.ts';
import { Beams, SHORT, surroundOf } from './beams.ts';
import { Batch, INSTANCE, InstanceTable } from './batch.ts';
import { sharpenLivery } from './blur/props-livery.ts';
import { walledOff } from './drive-garages/sight.ts';
import type { Displays, Lender } from './display.ts';
import { beginFrame, seatFinder, seeThrough } from './cabinfit/cabin.ts';
import { BusRiders } from './bugseat/busriders.ts';
import { Guest } from './cabinfit/guest.ts';
import { turnHelm } from './cabinfit/helm.ts';
import { serviceLamps } from './nincam/lamps.ts';
import { aimHeadlamps, carContact, carLamps } from './carlights.ts';
import { loadSheets } from './damage-sheets.ts';
import { restFeet, throttled } from './climb/research/throttle.ts';
import { DentBook, type Dents } from './dents.ts';
import { drawDoors, readyDoors, releaseCarved } from './dooranim/draw.ts';
import { glazed, glazeVariants } from './wipeout/pane.ts';
import { narrowVertices, tendVertices } from './hillclimb/mem-veh-gpu.ts';
import { Glows } from './glow.ts';
import { IdleLight } from './idle-light.ts';
import { beamShare, paintBeam } from './lightfade.ts';
import { LooseParts } from './loose-parts.ts';
import { BIT, LEAN_PIVOT, nightU, VehicleMaterials, wetU, type Skin } from './material.ts';
import { Surroundings } from './mirror.ts';
import { awaitingDriver } from './nsound/ignition.ts';
import type { Model, Part } from './model.ts';
import { turnCranks } from './nride/cranks.ts';
import { leanFrame } from '../characters/move-popin/lean.ts';
import { offscreenBeam } from './ngarage/offscreen.ts';
import { bodyFor, heroOf, noteDriver, seatedDriver } from './occupant.ts';
import { fitPanes } from './panes.ts';
import { ArrivingVehicles } from './popin/spawns-arrive.ts';
import { EASED, strobeGlow } from './rendering/emergency.ts';
import { DitheredSwaps } from './popin/cars-dither.ts';
import { rideLamps, rideMask } from './njam/bikelamps.ts';
import { WarmLamps } from './rendering/lightpop/warm.ts';
import { RideShadow } from './rideshadow.ts';
import { riderShare } from './nbike/farride.ts';
import { riderSeen } from '../characters/move-popin/arms.ts';
import { manned } from './bugseat/shaken.ts';
import { VehicleShadows } from './shadow.ts';
import { UnseenCast } from './rendering/unseen-cast.ts';
import { SkinPixels } from './skin-pixels.ts';
import { Inside } from './shell/inside.ts';
import { shownSpin } from './nheavy/burnout.ts';
import { OwnLevel } from './popin/gaps-own.ts';
import { signMesh, type RouteNames } from './signs.ts';
import { beaconOut, haloMask } from './wreck/lamps/lamps.ts';
import type { Car } from './vehicle.ts';
import { cloaked } from './climb/parade/cloak.ts';
import { Wrecks } from './wreck/index.ts';

const rearM = new THREE.Matrix4(), mid = new THREE.Matrix4();
const base = new THREE.Matrix4(), bodyM = new THREE.Matrix4(), t = new THREE.Matrix4();
const e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), f = new THREE.Vector3(), toCam = new THREE.Vector3();
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere();
const D = new Float32Array(INSTANCE);

export const QUALITY = {
  low: { variants: 2, detailMB: 70, maxTex: 512, lod: [22, 60, 180], parked: 45, bikes: 10, radius: 110, riders: 2, shade: [40, 12000] },
  medium: { variants: 2, detailMB: 130, maxTex: 1024, lod: [32, 90, 260], parked: 80, bikes: 14, radius: 140, riders: 4, shade: [55, 20000] },
  high: { variants: 3, detailMB: 220, maxTex: 1024, lod: [45, 120, 350], parked: 130, bikes: 20, radius: 170, riders: 6, shade: [75, 28000] },
  ultra: { variants: 4, detailMB: 600, maxTex: 2048, lod: [65, 160, 450], parked: 200, bikes: 28, radius: 210, riders: 10, shade: [120, 60000] },
};

export function lightMask(v: Car, time: number) {
  let k = 0;
  if (v.flooded) return 0;
  const on = v.driver !== 'none' && v.health > 0 && !awaitingDriver(v);
  if (on) k |= BIT.on;
  if (v.lights && v.health > 0) k |= BIT.head | BIT.tail;
  if (on && v.braking) k |= v.spec.two ? rideMask(v.model, BIT.brake) : BIT.brake;
  if (on && v.reversing) k |= BIT.reverse;
  if (v.indicator && (time * 1.5) % 1 < 0.5) k |= v.indicator === 'left' ? BIT.left : v.indicator === 'right' ? BIT.right : BIT.left | BIT.right;
  if (v.siren && v.spec.emergency) {
    const ph = (time * 1.6 + v.id * 0.37) % 1, strobe = (ph * 8) % 1 < 0.65;
    if (strobe) k |= ph < 0.5 ? BIT.emA : BIT.emB;
  } else if (on && v.model.work) {
    const ph = (time * (v.model.work.color === 'white' ? 1.4 : 1.1) + v.id * 0.37) % 1, half = (ph * 2) % 1;
    if (half < 0.22 || (half > 0.34 && half < 0.56)) k |= ph < 0.5 ? BIT.emA : BIT.emB;
  }
  return k;
}

export class VehicleView {
  readonly root = new THREE.Group();
  readonly pixels: SkinPixels | null;
  private sets = new Map<Part[], Batch[]>();
  private guest?: Guest;
  private aboard?: BusRiders;
  private drawn: Car[] = []; private finding = false;
  private offsets = new Map<string, THREE.Vector3>();
  private skins = new Map<Skin, THREE.MeshStandardNodeMaterial>();
  private all: Batch[] = [];
  private table = new InstanceTable();
  private make = new VehicleMaterials(this.table.nodes);
  private near: THREE.Material; private far: THREE.Material; private glass = this.make.glass();
  private glows: Glows;
  private beams: Beams;
  private dents: DentBook;
  private loose: LooseParts;
  private own: OwnLevel<Part[], Batch, Car> | null;
  private wrecks: Wrecks;
  private around: Surroundings | null;
  private rides: RideShadow;
  private shadows: VehicleShadows | null = null;
  private unseen: UnseenCast | null = null;
  private head: THREE.SpotLight;
  private idle: IdleLight;
  private warm?: WarmLamps;
  private ctx: Ctx;
  private q: (typeof QUALITY)['high'];
  private env: THREE.Texture | null = null;
  private routes: RouteNames = new Map();
  private arriving: ArrivingVehicles;
  private easing: DitheredSwaps<Part[]> | null;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    narrowVertices(ctx.renderer);
    this.pixels = SkinPixels.open(ctx.renderer, !ctx.config.capture);
    for (const r of ctx.data.transit?.routes ?? []) if (r.shortName && /^[a-z]{3,12}$/i.test(r.name ?? '') && !this.routes.has(r.shortName)) this.routes.set(r.shortName, r.name);
    const ql = ctx.config.quality;
    this.q = QUALITY[ql] ?? QUALITY.high;
    void loadSheets(ctx);
    this.make.glossy = ql !== 'low';
    this.near = this.make.solid(ql !== 'low');
    this.far = this.make.solid(false);
    this.root.name = 'vehicles';
    ctx.scene.add(this.root);
    this.arriving = new ArrivingVehicles(ctx, this.root);
    this.easing = DitheredSwaps.open<Part[]>(ctx, (p, k) => this.set(p, k));
    this.glows = new Glows(this.root);
    this.beams = new Beams(this.root, surroundOf(ctx));
    this.dents = new DentBook(ctx.events, ctx.physics);
    const lent = { pick: (m: Model, l: number) => this.pixels?.pick(m, l) ?? l, batches: (p: Part[], l: number) => this.set(p, l), drop: this.dropDoor, shadow: (m: THREE.Matrix4, w: number, l: number) => this.glows.shadow(m, w, l, 0.45) };
    this.wrecks = new Wrecks(ctx, this.dents, this.table.extra, this.root, lent);
    this.loose = new LooseParts(ctx, this.dents, this.near, this.root, lent);
    this.all.push(...this.loose.batches);
    this.around = ql === 'low' ? null : new Surroundings(ctx);
    this.rides = new RideShadow(ctx);
    if (ql !== 'low') this.shadows = new VehicleShadows(this.root, this.q.shade[0], this.q.shade[1], LEAN_PIVOT, !ctx.config.capture);
    if (this.shadows) this.unseen = new UnseenCast(ctx, this.q.lod[1]);
    this.head = new THREE.SpotLight(0xfff1dc, 0, 70, 0.55, 0.6, 1.2);
    if (ql !== 'low') this.root.add(this.head, this.head.target);
    this.idle = new IdleLight(ctx.renderer, ctx.scene, this.head);
    this.own = OwnLevel.through(this.pixels, () => new OwnLevel<Part[], Batch, Car>(ctx.renderer, this.sets, (p, k, b) => this.set(p, k, b), glazed));
  }

  private ensureEnv() {
    if (this.ctx.scene.environment || this.env) return;
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const g = c.getContext('2d', { willReadFrequently: true })!, gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, '#5d86b8'); gr.addColorStop(0.42, '#b9cfe2'); gr.addColorStop(0.5, '#e6e2d8'); gr.addColorStop(0.53, '#55524c'); gr.addColorStop(1, '#2a2926');
    g.fillStyle = gr; g.fillRect(0, 0, 256, 128);
    g.fillStyle = 'rgba(60,60,60,0.5)';
    for (let i = 0; i < 24; i++) g.fillRect((i * 97) % 256, 52 + ((i * 7) % 8), 6 + (i % 5) * 3, 16);
    const tex = new THREE.CanvasTexture(c); tex.mapping = THREE.EquirectangularReflectionMapping; tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.PMREMGenerator(this.ctx.renderer);
    this.env = pm.fromEquirectangular(tex).texture;
    pm.dispose(); tex.dispose();
    for (const mt of this.materials()) { mt.envMap = this.env; mt.needsUpdate = true; }
  }

  private materials() { return [this.near, this.far, this.glass, ...Object.values(this.bendMat ?? {}), ...this.skins.values()] as THREE.MeshStandardNodeMaterial[]; }

  private bendMat: { solid: THREE.Material; near: THREE.Material; glass: THREE.Material } | null = null;

  displays: Displays | null = null;
  lender(): Lender { this.ensureEnv(); return { table: this.table, batches: (p, l) => this.set(p, l), pixels: this.pixels }; }

  release(parts: Part[]) {
    for (const g of glazeVariants(parts)) this.release(g);
    releaseCarved(parts);
    this.loose.release(parts);
    this.wrecks.release(parts);
    this.shadows?.release(parts);
    this.arriving.release(parts);
    const set = this.sets.get(parts);
    if (!set) return;
    this.displays?.release(parts);
    this.sets.delete(parts);
    set.forEach((b, i) => {
      const skin = parts[i].skin, mat = skin && this.skins.get(skin);
      if (skin && mat) { mat.dispose(); this.skins.delete(skin); }
      b.dispose(); this.all.splice(this.all.indexOf(b), 1);
    });
  }

  private doorLevel = 0;
  private readonly putDoor = (parts: Part[], m: THREE.Matrix4, d: Float32Array) => { for (const b of this.set(parts, this.doorLevel)) b.add(m, d); };
  private readonly dropDoor = (parts: Part[]) => {
    const set = this.sets.get(parts);
    if (!set) return;
    for (const b of set) { b.dispose(); this.all.splice(this.all.indexOf(b), 1); }
    this.sets.delete(parts);
  };

  private inside = new Inside({ root: this.root, all: this.all, make: this.make, solid: (bend) => (bend ? this.bendMat?.solid ?? this.far : this.far) });

  private set(parts: Part[], l: number, bending = false) {
    let out = this.sets.get(parts);
    if (out) return this.inside?.on && l === 0 ? this.inside.swap(parts, out, base, D) : out;
    const fancy = l === 0 && this.ctx.config.quality !== 'low';
    out = parts.flatMap((q) => {
      let mat: THREE.Material = q.glass ? this.glass : l === 0 ? this.near : this.far;
      if (bending) {
        const m = (this.bendMat ??= { solid: this.make.solid(false, null, true), near: this.make.solid(true, null, true), glass: this.make.glass(true) });
        for (const k of [m.solid, m.near, m.glass] as THREE.MeshStandardNodeMaterial[]) k.envMap = this.env;
        mat = q.glass ? m.glass : fancy ? m.near : m.solid;
      }
      if (q.skin) {
        let k = this.skins.get(q.skin);
        if (!k) { sharpenLivery(q.skin, l, this.ctx.config.quality); this.skins.set(q.skin, (k = this.make.solid(fancy, q.skin, bending))); k.envMap = this.env; }
        mat = k;
      }
      if (q.glass && !bending) fitPanes(q.geo);
      const b = new Batch(q.geo, mat, this.root);
      this.all.push(b);
      return b;
    });
    this.sets.set(parts, out);
    this.pixels?.send(parts);
    return out;
  }

  draw(cars: Car[], mine: Car | null, dt: number) {
    (this.guest ??= new Guest(this.ctx)).update(dt);
    this.drawn = cars; beginFrame(mine ?? (this.ctx.services.player?.vehicle as Car | null) ?? null, cars, this.ctx);
    if (!this.finding && this.ctx.services.characters?.findSeats) { this.finding = true; this.ctx.services.characters.findSeats(seatFinder(() => this.drawn, this.offset('drive').y)); }
    const { camera, time, services } = this.ctx, env = services.env;
    this.ensureEnv();
    const night = env?.night ?? 0;
    nightU.value = night; wetU.value = env?.wetness ?? 0;
    if (this.env) for (const mt of this.materials()) mt.envMapIntensity = 0.8 - night * 0.7;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const [d0, d1, d2] = this.q.lod;
    let riders = this.aboard?.count ?? 0;
    this.head.intensity = 0;
    let focus = mine, closest = 30;
    this.rides.begin();
    this.wrecks?.begin(dt, cars);
    this.beams.begin(cars, camera.position);
    const riding = mine ?? (services.player?.vehicle as Car | null | undefined) ?? null, driving = !!riding && Math.abs(riding.speed) > 2;
    this.pixels?.steady.begin(riding, frustum, dt, d0);

    for (const v of cars) {
      const o = v.object, s = v.spec, dist = o.position.distanceTo(camera.position), scale = (s.two ? 0.45 : s.l > 7 ? 1.5 : 1) * v.model.detail;
      const isMine = v === mine;
      if (isMine) this.own?.at(v);
      else if (cloaked(v) || walledOff(v, camera.position)) { this.drop(v); continue; }
      sphere.center.copy(o.position); sphere.center.y += 1; sphere.radius = s.l * 0.6 + 6;
      const vis = isMine || (dist < d2 * (s.two ? 0.45 : 1) && frustum.intersectsSphere(sphere));
      const st = v.model.stream;
      if (st && (isMine || dist < d0 * scale * 1.4 + 10)) {
        const need = isMine ? -1 : dist;
        if (st.seen !== time || need < st.need) { st.seen = time; st.need = need; }
      }
      if (this.pixels) {
        this.pixels.steady.at(v, dist, scale);
        if (isMine || dist < d0 * scale * 1.4 + 10) this.pixels.want(v.model.lods[0]);
        if (isMine || dist < d1 * scale * 1.3 + 30) this.pixels.want(v.model.lods[1]);
      }
      const held = !isMine && (v.sheltered || (outlook.life !== null && !outlook.life.draws(v)) || (!!v.waiting && time - v.waiting.since < 4));
      const back = v.sign?.userData.rear as THREE.Mesh | undefined;
      if (v.sign) v.sign.visible = vis && !held;
      if (back) back.visible = vis && !held;
      if (!vis && !held && v.lights && beamShare(night, dist) > 0 && dist < d2 * (s.two ? 0.45 : 1) && lightMask(v, time) & BIT.head) offscreenBeam(this.beams, frustum, v, night, dist, this.dents.get(v));
      if (!vis || held) { this.drop(v); continue; }
      const near = d0 * scale, fine = near * (v.model.dense?.near ?? 1);
      const asked = (isMine || (dist < fine && !outlook.life?.coarse)) && v.model.lods[0] !== v.model.lods[1] ? 0 : dist < d1 * scale * (outlook.life?.coarse ? 0.5 : 1) ? 1 : 2, ready = this.arriving.level(v, this.pixels ? this.pixels.pick(v.model, asked) : asked), l = this.easing && !isMine ? this.easing.level(v, ready) : ready;
      if (!mine && !s.two && dist < closest) { closest = dist; focus = v; }
      o.updateMatrix(); o.matrixWorld.copy(o.matrix);
      this.inside?.see(v);
      base.copy(o.matrix);
      const mask = lightMask(v, time), dmg = Math.min(1, Math.max(0, 1 - v.health / 100));
      const dmgV = s.two ? 0 : v.health <= 0 ? 1 : dmg * 0.85;


      const sprung = !s.two && l < 2;
      t.makeRotationFromEuler(e.set(v.pitch, 0, v.roll));
      if (sprung) t.elements[13] = v.heave + LEAN_PIVOT * (1 - t.elements[5]);
      bodyM.multiplyMatrices(base, t);
      D[12] = sprung ? v.pitch : 0; D[13] = sprung ? v.roll : 0; D[14] = sprung ? v.heave : 0; D[15] = s.w / 2;
      const dents = this.dents.get(v);
      if (dents) dents.write(D, 16); else D.fill(0, 16);
      const T = v.trailer;

      D[0] = v.color.r; D[1] = v.color.g; D[2] = v.color.b; D[3] = dmgV;
      D[4] = s.emergency && !v.model.work ? mask | EASED : mask; D[5] = s.l / 2; D[6] = v.steer; D[7] = shownSpin(v);
      if (v.model.doorTime) {
        const open = (v.owner === 'transit' && !!services.transit?.buses?.some((b) => b.vehicle === v && b.atStop)) || (v.leaves?.leaves[0]?.open ?? 0) > 0;
        v.flap = Math.min(1, Math.max(0, v.flap + ((open ? 1 : -1) * dt) / v.model.doorTime));
      }
      D[8] = v.dirt; D[9] = v.model.forkShift; D[10] = v.flap * v.flap * (3 - 2 * v.flap); D[11] = v.model.rake;
      if (T) { D[9] = T.bend; D[11] = T.joint.z; D[15] = T.tilt; rearM.multiplyMatrices(base, T.matrix(mid)); }
      const shown = glazed(v, v.model.lods[l]), whole = this.set(shown, l, !!T);
      if (shown !== v.model.lods[l]) this.pixels?.send(v.model.lods[l]);
      if (!s.two) turnHelm(v, dt, D, !!T);
      const hurt = T || s.two ? this.wrecks.other(v, dents) : dents ?? this.dents.marked(v);
      let apart = !!hurt && this.wrecks.draw(this.wrecks.ready(v, hurt, l, shown, base, bodyM, D, dist, dt, isMine));
      const A = this.arriving, arriving = !apart && !isMine && A.active && A.take(v, shown, l, whole, sprung ? base : bodyM, D, dt), faint = arriving && A.faint;
      if (!apart && !arriving && sprung && (v.flap > 0 || v.leaves?.active) && !T && !v.model.doorTime) {
        this.doorLevel = l;
        apart = drawDoors(v, shown, base, D, LEAN_PIVOT, this.putDoor, this.dropDoor, (!driving || v === riding) && dist < 60, v.model.lods[l]);
      }
      const eased = !apart && !arriving && !isMine && this.easing?.active ? this.easing.take(v, whole, sprung ? base : bodyM, D, dt) : null;
      if (!apart && !arriving && !eased) for (const b of whole) b.add(sprung ? base : bodyM, D);
      if (this.shadows && !faint && (isMine || (l < 2 && this.shadows.casts(v, dist)))) {
        this.shadows.add(v, isMine ? -1 : dist);
      }

      if (v.model.sign) {
        if (!v.sign || v.signText !== v.label) {
          v.unsign();
          v.sign = signMesh(v.model.sign, v.label, this.routes); v.signText = v.label; o.add(v.sign);
          if (v.sign.userData.rear) (v.rear ?? o).add(v.sign.userData.rear);
        }
        v.sign.rotation.set(v.pitch, 0, v.roll); v.sign.position.y = t.elements[13];
        const r = v.sign.userData.rear as THREE.Mesh | undefined;
        if (r) { r.rotation.copy(v.sign.rotation); r.position.y = t.elements[13]; }
        if (faint) { v.sign.visible = false; if (r) r.visible = false; }
      }

      const room = riders < this.q.riders;
      const wantRider = manned(v) && (isMine || !v.unoccupied) && (isMine ? s.two || seeThrough(v.model) : s.two || (room && l === 0 && dist < 30 && seeThrough(v.model)));
      if (wantRider && services.characters?.seatOffset) { riders += riderShare(!!s.two && !isMine, dist, riders, this.q.riders); if (!arriving || !A.waiting) this.occupy(v, isMine, dt); if (arriving) A.seat(v); }
      else this.drop(v);
      if (s.two) turnCranks(v, arriving ? A.into(whole) : eased ?? whole);

      if (l < 2 && T && !faint) {
        const z = T.joint.z, e = s.l / 2;
        this.glows.shadow(mid.makeTranslation(0, 0, (z - e) / 2).premultiply(base), s.w, z + e, 0.55 - night * 0.25);
        this.glows.shadow(mid.makeTranslation(0, 0, (z + e) / 2).premultiply(rearM), s.w, e - z, 0.55 - night * 0.25);
      } else if (l < 2 && !faint && !(s.two && this.rides.cast(this.glows, v, base, 0.55 - night * 0.25))) {
        this.glows.shadow(base, s.two ? 0.5 : s.w, s.l, 0.55 - night * 0.25);
        if (v.model.finished && dist < 40) carContact(this.glows, v.model, base, night);
      }
      if (v.flame > 0.02 && !v.object.userData.electric) for (const [, q] of v.model.exhaust) {
        const a = v.flame * (0.75 + 0.25 * Math.sin(time * 70 + q[0])), up = q[1] > 2;
        p.set(q[0], q[1] + (up ? 0.15 : 0), q[2] + (up ? 0 : 0.2)).applyMatrix4(v.trailer && q[2] > v.trailer.joint.z ? rearM : bodyM);
        this.glows.flare(p, camera.quaternion, 0.75 * a, 1.6 * a, 0.6 * a, 0.15 * a);
        this.glows.flare(p, camera.quaternion, 0.35 * a, 0.5 * a, 0.7 * a, 1.4 * a);
      }
      if (!faint && mask & (BIT.head | BIT.brake | BIT.emA | BIT.emB)) this.lights(v, dents ? haloMask(dents, mask) : mask, night, dist, isMine, dents);
    }
    this.inside?.end();
    readyDoors(cars, riding, services.player?.position ?? camera.position, dt, this.dropDoor);
    this.pixels?.sweep(time);
    this.loose.draw(dt, cars);
    this.own?.submit();
    let drawn = 0;
    for (const b of this.all) drawn += b.count;
    (this.warm ??= new WarmLamps(this.ctx)).step(this.head, mine, dt);
    this.idle.sync();
    (this.aboard ??= new BusRiders(this.ctx)).update(cars, this.q.riders, riders, dt);
    this.table.begin(drawn + this.arriving.count());
    this.arriving.flush(this.table);
    this.easing?.flush();
    for (const b of this.all) b.flush(this.table);
    this.table.end();
    tendVertices();
    if (this.shadows) this.unseen?.add(this.shadows, cars, mine, frustum);
    this.shadows?.flush();
    this.glows.flush();
    this.beams.flush();
    if (this.around) { const at = focus ? focus.object.position : camera.position; this.around.update(at, focus ? at.y : this.ctx.geo.height(at.x, at.z), dt); }
  }

  private offset(anim: Model['anim']) {
    let o = this.offsets.get(anim);
    if (!o) this.offsets.set(anim, (o = this.ctx.services.characters.seatOffset?.(anim) ?? new THREE.Vector3()));
    return o;
  }

  private occupy(v: Car, mine: boolean, dt: number) {
    const s = v.spec, { anim, surface, fit } = v.model, off = this.offset(anim);
    const [x, y, z] = [surface[0] - off.x, surface[1] - off.y, surface[2] - off.z];
    if (!v.rider || v.riderMine !== mine) {
      this.drop(v);
      const C = this.ctx.services.characters;
      v.rider = mine ? bodyFor(C, heroOf(C, this.ctx.config?.seed ?? v.id * 7919, this.ctx.services.player?.character, false)) : seatedDriver(C, v);
      v.riderMine = mine;
      if (fit) v.rider.fitRide?.(fit);
      if (!mine && s.two && throttled(v.model)) restFeet(v.rider, v.model);
      v.object.add(v.rider.object);
    }
    const r = v.rider.object;
    if (s.two) {
      const c = Math.cos(v.roll), sn = Math.sin(v.roll);
      r.rotation.z = v.roll; r.position.set(x * c - y * sn, x * sn + y * c, z);
      const pedalling = v.speed > 0.5 && v.throttle > -0.1 && (mine || !throttled(v.model));
      v.rider.play(anim, pedalling ? Math.max(2, v.speed) : 0); v.rider.update(dt); leanFrame(r, v.pitch, v.roll); v.rider.steerRide?.(v.steer);
    } else {
      r.rotation.set(v.pitch, 0, v.roll); r.position.set(x, y + v.heave + x * v.roll - z * v.pitch, z);
      v.rider.play('drive', Math.abs(v.speed)); v.rider.update(dt || 0.01);
    }
    p.set(v.seat.x, v.seat.y + 0.7, v.seat.z).applyMatrix4(base);
    r.visible = riderSeen(r, p.distanceTo(this.ctx.camera.position) > 0.7, mine && !!s.two);
  }

  private lights(v: Car, mask: number, night: number, dist: number, mine: boolean, dents: Dents | null) {
    const { camera } = this.ctx, s = v.spec, M = v.model, g = this.glows;
    f.set(0, 0, -1).transformDirection(base);
    toCam.subVectors(camera.position, v.position).normalize();
    if (s.two) return rideLamps(g, this.head, v, bodyM, base, camera.quaternion, p, mask, f.dot(toCam), night, dist, mine, (nose, gain) => this.beams.add(v, base, nose, 0.7, SHORT, gain, dist));
    const facing = f.dot(toCam), k = Math.max(night, 0.15), aft = v.trailer ? rearM : bodyM, behind = v.trailer ? f.set(0, 0, -1).transformDirection(rearM).dot(toCam) : facing;
    const lit = dents ? dents.share(true) : 1;
    if (mask & BIT.head && lit) {
      if (!(mine && this.head.userData.shaped)) paintBeam(this.beams, v, base, night, dist, (mine ? 0.6 : 1) * lit);
      if (mine && night > 0.2) aimHeadlamps(this.head, M, base, night * lit, !!s.two);
      if (facing > 0.1 && !M.finished && s.two && (!dents || dents.works(true, 0))) {
        p.set(0, M.head[1], M.head[2] - 0.25).applyMatrix4(bodyM);
        const a = facing * k * 0.9; g.flare(p, camera.quaternion, 0.9 + dist * 0.012, a, a * 0.95, a * 0.85);
      }
    }
    if (M.finished) carLamps(g, M, bodyM, base, camera.quaternion, p, { head: !!(mask & BIT.head), tail: !!(mask & BIT.tail), brake: !!(mask & BIT.brake), facing, night, dist, dents });
    else if (!s.two) serviceLamps(g, M, mask, bodyM, aft, v.trailer ? rearM : base, camera, night, dents);
    else if (mask & (BIT.tail | BIT.brake) && behind < -0.1) {
      const a = -behind * (mask & BIT.brake ? 0.9 : 0.25) * Math.max(night, 0.4);
      if (!dents || dents.works(false, 0)) { p.set(0, M.tail[1], M.tail[2] + 0.2).applyMatrix4(aft); g.flare(p, camera.quaternion, 0.7 + dist * 0.008, a, 0.03 * a, 0.02 * a); }
      if (mask & BIT.brake && night > 0.3 && dist < 60 && dents?.share(false) !== 0) g.pool(v.trailer ? rearM : base, 0, M.tail[2] + 1, 4, 0.25 * night, 0.01, 0.01);
    }
    const work = M.work;
    if (work && mask & (BIT.emA | BIT.emB)) {
      const [r, gg, b] = work.color === 'white' ? [0.9, 0.95, 1] : [1, 0.5, 0.04], left = !!(mask & BIT.emA), a = 0.6 + 0.4 * night;
      let n = 0;
      for (const q of work.lamps) {
        if (Math.abs(q[2]) > s.l * 0.3 && q[2] * facing > s.l * 0.1 || dents && beaconOut(dents, q, left)) continue;
        if ((q[0] > work.split)  === !left && n++ < 3) {
          p.set(q[0], q[1], q[2]).applyMatrix4(bodyM).addScaledVector(toCam, 0.25);
          g.flare(p, camera.quaternion, 1.3 + dist * 0.01, r * a, gg * a, b * a);
        }
      }
      if (night > 0.2) g.pool(base, (left ? -1 : 1) * s.w * 0.8, M.beacon[2], 8, r * 0.05 * night, gg * 0.05 * night, b * 0.05 * night);
    }
    if (!work && mask & (BIT.emA | BIT.emB) && !(v.owner === 'police' && v.driver === 'ai')) {
      const left = !!(mask & BIT.emA);
      strobeGlow(g, M.beacon, left, !left && v.kind === 'police', bodyM, base, camera.quaternion, night, dist);
    }
  }

  drop(v: Car) {
    if (!v.rider) return;
    noteDriver(this.ctx.services.characters, v);
    v.rider.dispose(); v.rider.object.removeFromParent(); v.rider = null;
  }
}
