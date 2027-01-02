import { sunk } from '../player/sunk-floor.ts';
import { drawFirstPerson, initFirstPerson, poseFirstPerson, seekFirstPerson, startFirstPerson } from './firstperson/index.ts';
import { brawlAssets } from './melee/index.ts';
import { syncGate } from './doorprep-sync.ts';
import * as THREE from 'three/webgpu';
import { DrawnImages } from '../../core/drawn-images.ts';
import { spareTables } from './hillclimb/mem-spare.ts';
import { GROUP } from '../../core/physics.ts';
import { unpacked } from './gameplay/unpacked.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import type { Character } from './api.ts';
import { enableCasting, startCasting } from './casting.ts';
import { shareShadows } from './lanes/memory/shadows.ts';
import { ALL_CLIPS, SEATS } from './anims.ts';
import { Wardrobe, loadClips } from './authored.ts';
import { offerTakes } from './jumpb/takes.ts';
import type { Ground } from './live.ts';
import { onTread } from './ncol4/treads.ts';
import { awake } from './motionfx/awake.ts';
import { hearInput } from './climb/look/surround.ts';
import { extend, type MotionExtension } from './motionfx/registry.ts';
import { standIn } from './hillclimb/walkin-folk-stand.ts';
import { underfoot } from './animcrowd/footing.ts';
import { loadBody } from './body.ts';
import type { Gender } from './gender/index.ts';
import { bodiesAhead } from './hillclimb/fzdrive-body.ts';
import { Ahead } from './cabinfit/ahead.ts';
import { BUDGETS, Crowds } from './crowds/index.ts';
import { startDetail } from './detail/index.ts';
import { rebindOffThread } from './hillclimb/fzdrive-rebind.ts';
import { HandItems } from './held.ts';
import { pipesAhead } from './hillclimb/fzdrive-pipes.ts';
import { codePeople, notePeople } from './hillclimb/mem-folk.ts';
import { compactVertices } from './perf/compact.ts';
import { loadPlayerClips, playerRows } from './climb/motion/clips.ts';
import { prepareMoves } from './locoroot/index.ts';
import { capLooks } from './memcap/index.ts';
import { Stances } from './rendering/contact/stance.ts';
import { withActions } from './mocap/load.ts';
import { LevelImages } from './images.ts';
import { pastOverhang } from './lanes/floor/overhang.ts';
import { lookAhead, type Foresight } from './popin/foresight.ts';
import { cabJobs, jobsAt } from './posts.ts';
import { useOuter } from './rendering/outer.ts';
import { Stature } from './identity/cabin.ts';
import { Hero } from './identity/hero.ts';
import { tick } from './identity/steady.ts';
import { Saved } from './lanes/mix/kept.ts';
import { CastLook } from './lanes/mix/regulars.ts';
import { Rig } from './rig.ts';
import { Roster } from './roster.ts';
import { prepareCrossings } from './traverse/index.ts';
import { prepareAgile } from './agility/index.ts';
import { enableShading, keyLight } from './shading.ts';
import { followNight } from './climb/playershade/night.ts';
import { withheld } from './move-popin/arms.ts';
import { setScale } from './thinner.ts';
import { arrivals } from './popin/misc.ts';
import { Horde, Single, type Shadows, type Tier } from './views.ts';
import { awakenWipeouts } from './wipeout/index.ts';
import { drawFists } from '../player/entry-eyes/draw.ts';

const TIERS: Record<Quality, Tier & { models: number }> = {
  low: { bands: [[12, 16, 1], [90, 1e9, 2]], far: 90, shadows: 0, reach: 8, hero: 1, near: 1, mid: 2, held: 0, models: 3 },
  medium: { bands: [[6, 3, 0], [22, 30, 1], [140, 1e9, 2]], far: 140, shadows: 22, reach: 10, hero: 1, near: 1, mid: 2, held: 0, models: 6 },
  high: { bands: [[9, 6, 0], [30, 60, 1], [190, 1e9, 2]], far: 190, shadows: 28, reach: 12, hero: 0, near: 0, mid: 1, held: 3, models: 10 },
  ultra: { bands: [[16, 16, 0], [45, 160, 1], [260, 1e9, 2]], far: 260, shadows: 40, reach: 18, hero: 0, near: 0, mid: 1, held: 8, models: 12 },
};

const singles = new Set<Single>(), hordes = new Set<Horde>();
let followLight = () => {}, clock: { time: number; services?: Ctx['services'] } = { time: 0 };
let roster: Roster, ground: Ground | null = null, shadows: Shadows | undefined;
let crowds: Crowds | null = null, folding: Promise<Crowds | null> | null = null;
const order: Single[] = [];
let foresight: Foresight | null = null;
let stances: Stances | null = null;
function handOver() {
  const w = stances?.watch;
  if (crowds && stances) crowds.taken = w && !w.keeps ? (x, y, z) => w.takes(x, y, z) : null;
}
const at = new THREE.Vector3(), eye = new THREE.Vector3();
const solid = (o: THREE.Object3D | null): boolean => !o || (o.visible && solid(o.parent));

function sync(cam: THREE.Camera) {
  cam.getWorldPosition(eye);
  startCasting(); followLight(); setScale(cam);
  order.length = 0;
  for (const c of singles) if (c.object.parent && solid(c.object) && !withheld(c.object)) { c.dist = c.object.getWorldPosition(at).distanceTo(eye); order.push(c); }
  for (const c of order) c.rank = c.steady() ? c.dist - 1e4 : c.dist;
  order.sort((a, b) => a.rank - b.rank);
  crowds?.begin(cam); tick(clock.time);
  for (const c of order) c.sync(c.dist, at.setFromMatrixPosition(c.object.matrixWorld), ground, shadows, crowds);
  drawFists(ground);
  shadows?.forEach((s) => s.done());
  seekFirstPerson(); poseFirstPerson(ground);
  for (const h of hordes) if (h.object.parent && (!crowds || solid(h.object))) h.sync(cam, crowds);
  if (arrivals.size) arrivals.end();
  roster.detail?.end();
  crowds?.end();
  if (foresight) { foresight.riding = !!clock.services?.player?.vehicle; lookAhead(foresight, crowds!.close.clock, cam.matrixWorld.elements, order, hordes); }
  if (stances?.watch) stances.report(order, hordes);
  drawFirstPerson(ground);
  roster.flush();
}

const empty = (gender: Gender): Character => { const object = new THREE.Group(); return { object, height: 1.72, gender, drawnGenders: () => ({ now: null, near: null, mid: null, far: null, impostor: null, levels: [] }), play() {}, update() {}, setAppearance() {}, dispose: () => object.removeFromParent() }; };

export default defineModule({
  name: 'characters',
  order: 50,
  async init(ctx) {
    const tier = TIERS[ctx.config.quality] ?? TIERS.high;
    const body = await loadBody(ctx.asset('modules/characters/body.bin'));
    const rig = new Rig(body.meta.joints), wardrobe = new Wardrobe();
    const generated = ctx.config.params.get('characters') === 'generated', q = ctx.config.quality;
    if (q !== 'low') enableShading(q === 'high' || q === 'ultra');
    useOuter(ctx.services.env?.characterShading);
    if (q === 'high' || q === 'ultra') enableCasting(q === 'ultra' ? 4 : 2, 8);
    if (q === 'high' || q === 'ultra') shareShadows(ctx.renderer);
    startDetail(q);
    compactVertices(ctx.renderer);
    const store = DrawnImages.open(ctx.renderer);
    wardrobe.images = store && new LevelImages(ctx.assets, store, rig);
    if (!ctx.config.capture) notePeople();
    followLight = () => { const sun = ctx.services.env?.sunDirection; if (sun && sun.y > 0) keyLight.value.copy(sun); followNight(ctx.services.env); };
    const own = generated ? null : loadPlayerClips(ctx.assets, rig).catch((e) => { console.warn('characters: player clips', e); return null; });
    const [clips] = generated ? [ALL_CLIPS] : await Promise.all([loadClips(ctx.assets, rig).catch((e) => { console.warn('characters: animations', e); return ALL_CLIPS; }), wardrobe.init(wardrobe.images?.assets ?? ctx.assets, rig, BUDGETS[ctx.config.quality]?.models ?? tier.models, tier.hero, 'summer')]);
    wardrobe.images?.attach(wardrobe);
    rebindOffThread(!ctx.config.capture);
    const motions = extend(await withActions(generated ? null : ctx.assets, rig, clips), rig, Object.values(import.meta.glob<MotionExtension>('./*/extend.ts', { eager: true, import: 'default' })));
    const items = new HandItems();
    if (!generated) await items.init(ctx.assets, motions.flatMap((c) => (c.held ? [c.held.item] : []))).catch((e) => console.warn('characters: held items', e));
    if (!generated) offerTakes(ctx.assets, body.meta.joints);
    roster = new Roster(body, rig, motions, wardrobe, items, playerRows(await own, rig));
    spareTables(ctx.renderer, roster.tables);
    roster.people.saved = new Saved(wardrobe, ctx.assets.find('characters'));
    prepareCrossings(generated ? null : ctx.assets, body.meta.joints);
    prepareAgile(generated ? null : ctx.assets, body.meta.joints);
    const stature = (roster.stature = new Stature(body.meta.joints, () => ctx.services.vehicles?.all ?? []));
    roster.cab = cabJobs; clock = ctx;
    prepareMoves(generated ? null : ctx.assets, body.meta.joints);
    roster.posts = (x, z, anim, o) => {
      const v = o && (anim === 'drive' || anim.startsWith('car_')) ? stature.around(o, o.getWorldPosition(new THREE.Vector3())) : null;
      return v ? cabJobs(v.kind) : jobsAt(ctx, x, z, anim, o);
    };
    roster.cabins.ahead = Ahead.start(body, wardrobe.models, () => {
      for (const c of singles) if (c.hero) return { model: c.member.model, look: c.member.look, scale: c.member.anim.scale };
      return null;
    });
    folding = Crowds.create(roster, ctx).catch((e) => { console.warn('characters: crowds', e); return null; });
    if (tier.shadows && ctx.renderer.shadowMap.enabled) {
      shadows = [roster.shadows(2, 1), roster.shadows(64, 2)];
      for (const s of shadows) ctx.scene.add(s.mesh);
    }
    awake(ctx);
    awakenWipeouts(ctx, roster);
    const rng = ctx.rng('characters'), from = { x: 0, y: 0, z: 0 }, down = { x: 0, y: -1, z: 0 };
    if (ctx.physics) ground = (x, y, z, out) => {
      from.x = x; from.y = y + 0.45; from.z = z;
      const hit = underfoot(ctx, from, down, 0.9, y, ctx.physics.raycast(from, down, 0.9, sunk(ctx.physics, x, y, z) ? GROUP.static : GROUP.ground | GROUP.static));
      if (!hit || hit.normal.y < 0.6) return false;
      out.y = hit.point.y; out.nx = hit.normal.x; out.ny = hit.normal.y; out.nz = hit.normal.z;
      onTread(ctx.physics, hit, x, z, out);
      return true;
    };
    if (!generated) brawlAssets(ctx.assets);
    const steering = new WeakMap<object, Single>(), fresh = () => Math.floor(rng() * 2 ** 31);
    let cast: CastLook | undefined;
    ctx.services.characters = {
      drawn: () => ({ bodies: order, crowds }),
      castFor: (who, troupe) => (cast ??= new CastLook(wardrobe, roster.people, (id) => ctx.assets.get(id), () => ctx.state?.flags)).look(who, troupe),
      resolve: (a = {}, opts) => (Hero.wants(a) ? roster.hero.slip() : opts?.unpacked ? unpacked(roster.people, a, fresh) : roster.people.carry(a, fresh, opts?.lasting)),
      driver: (v, usual) => roster.people.driver(v, usual, fresh),
      setDriver(v, who) {
        const now = roster.people.driver(v, who, fresh, true), sat = steering.get(v);
        if (sat && singles.has(sat) && sat.appearance.identity !== now.identity) sat.setAppearance(now);
      },
      genderOf: (a = {}) => (Hero.wants(a) ? roster.hero.genderOf(a) : roster.people.genderOf(a)),
      models: (outfit) => wardrobe.list(outfit),
      clipInfo(anim) {
        const c = roster.clips.clips.get(anim)?.clip;
        return c ? { duration: c.dur, loop: c.loop, ...(c.door ? { door: new THREE.Vector3(...c.door) } : {}), ...(c.impact !== undefined ? { impact: c.impact } : {}) } : null;
      },
      seatOffset: (anim) => (Object.hasOwn(SEATS, anim) ? new THREE.Vector3(0, SEATS[anim], 0) : null),
      findSeats(find) { roster.cabins.find = find; },
      prepareSeat: (soon) => roster.cabins.ahead?.prepare(soon),
      create(a = {}) {
        const c = Single.make(roster, tier, a, Math.floor(rng() * 2 ** 31));
        if (!c) return empty(Hero.wants(a) ? roster.hero.genderOf(a) : roster.people.genderOf(a));
        const dispose = c.dispose.bind(c);
        c.dispose = () => { singles.delete(c); dispose(); };
        singles.add(c);
        const v = roster.people.steering(a); if (v) steering.set(v, c);
        return c;
      },
      firstPerson: initFirstPerson(ctx, roster),
      watchStances(w) { (stances ??= new Stances(roster)).watch = w; handOver(); },
      crowd(max) {
        const h = new Horde(roster, tier, max, rng), dispose = h.dispose.bind(h);
        h.dispose = () => { hordes.delete(h); dispose(); };
        hordes.add(h);
        return h;
      },
    };
    const resolve = ctx.services.characters.resolve!;
    ctx.services.characters.resolve = (a = {}, opts) => (Hero.wants(a) ? roster.hero.resolve(a) : resolve(a, opts));
    const before = ctx.scene.onBeforeRender;
    ctx.scene.onBeforeRender = function (...args) {
      before.apply(this, args);
      if (args[2] === ctx.camera && !syncGate.skip?.()) sync(ctx.camera);
    };
  },
  async start(ctx) {
    startFirstPerson(ctx);
    if (ground) ground = pastOverhang(ground, ctx.physics, () => !!ctx.services.interiors?.floor);
    crowds = await folding;
    handOver();
    if (crowds) crowds.worn = (m, level) => order.some((c) => c.wears(m, level));
    if (crowds?.mass && !ctx.config.capture) foresight = crowds.close.foresee();
    if (crowds && !ctx.config.capture) capLooks(ctx, roster, crowds, singles, hordes);
    const mass = crowds?.mass;
    if (!ctx.config.capture) bodiesAhead(roster.tables.body, roster.lean ? 3 : (TIERS[ctx.config.quality] ?? TIERS.high).bands[0][2]);
    if (mass) roster.wardrobe.images?.folded(crowds!.read, (m) => mass.has(m));
    pipesAhead(ctx, roster, TIERS[ctx.config.quality] ?? TIERS.high, crowds, shadows);
    if (!ctx.config.capture) { const off = ctx.events.on('game:ready', () => { off(); codePeople(ctx.renderer); }); }
    if (!ctx.config.capture) standIn(roster, ground, ctx.scene, crowds, (g) => { ground = g; });
  },
  update(dt, ctx) { hearInput(); for (const c of singles) c.idle(dt); },
  lateUpdate() { roster.lineup?.settle(); },
});
