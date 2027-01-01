import type { PedestriansService } from './api.ts';
import { settleNpcs, useCrowdLooks } from './people-pdata9/persona.ts';
import { refuseBy } from '../../core/peaceful-vehicles.ts';
import { borrow } from './ncrowd/borrow.ts';
import '../nature/api.ts';
import { clearView } from './ncrowd/clearview.ts';
import { NearFades } from './popin/crowdnear.ts';
import { CameraRoom } from './popin/crowdcam.ts';
import '../signage/api.ts';
import { GROUP, groups } from '../../core/physics.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import { castBridge } from './play-real/hold.ts';
import { installActors } from './actors/install.ts';
import { Sheltered } from './intrusion.ts';
import type { Agent } from './agent.ts';
import { cameraSight } from './classchange/sight.ts';
import { courtesy } from './ndoor1/leeway.ts';
import { DEFAULT_MONTH } from './flavor.ts';
import { drawnCurbs } from './footing/drawn.ts';
import { installDoorways } from './bugpeds/doorstage.ts';
import { harvester } from './harvest.ts';
import { lend as lendStreet } from '../../core/hillclimb/walkin-street.ts';
import { lend } from '../../core/hillclimb/walkin-folk-reach.ts';
import { farSide } from './ntraffic2/farside.ts';
import { LOWEST } from './levels.ts';
import { playerSeat } from './ntrap/keptseat.ts';
import { walkSurface } from './walkable.ts';
import { CastStreet as Street } from './real-melee/street.ts';
import type { Obstacles } from './obstacles.ts';
import { approachable, connect, promptFor } from './reactions/bridge.ts';
import { Courts } from './courts.ts';
import { Hurry } from './popin/fill-hurry.ts';
import { installFill } from './popin/fill.ts';
import { streetFiller } from '../../core/seamless/tripflow-street.ts';
import { tooBusy } from './ncol1/hush.ts';
import { House } from './entry-lend/lodgers.ts';
import { Sim } from './sim.ts';
import { useLiveWalls } from './peaceful-push/walls.ts';
import { veilAisles } from './popin/fill-bus.ts';
import type { Placed } from './spots.ts';
import { sawTheft } from './njack/onlookers.ts';
import { Street as Roadside } from './real-traffic/roadside.ts';
import { lowPose } from './tumble.ts';
import { adopt } from './quest/adopt.ts';
import { makeWayAll as makeWay } from './peaceful-impact/mission.ts';
import type { MakeWay } from '../../core/peaceful-vehicles.ts';
import { View } from './view.ts';

const QUALITY: Record<Quality, { max: number; radius: number; heroes: number; near: number }> = {
  low: { max: 100, radius: 90, heroes: 6, near: 16 },
  medium: { max: 220, radius: 130, heroes: 10, near: 22 },
  high: { max: 360, radius: 160, heroes: 16, near: 28 },
  ultra: { max: 520, radius: 200, heroes: 24, near: 36 },
};

const isMonth = (m: unknown): m is number => Number.isInteger(m) && (m as number) >= 1 && (m as number) <= 12;

let sim: Sim, view: View, actors: (dt: number) => void, talkTarget: Agent | null = null, talkT = 0, warm = false, opening: () => void;

function syncFocus(ctx: Ctx) {
  const pl = ctx.services.player, f = sim.focus, yaw = pl.cameraYaw ?? pl.yaw;
  f.x = pl.position.x; f.y = pl.position.y; f.z = pl.position.z;
  f.vx = pl.velocity?.x ?? 0; f.vz = pl.velocity?.z ?? 0;
  f.onFoot = pl.mode === 'foot' || (pl.mode === 'locked' && !pl.vehicle);
  f.fx = -Math.sin(yaw); f.fz = -Math.cos(yaw);
  const home = ctx.services.homes?.current;
  f.building = ctx.services.interiors?.inside?.building ?? (home ? ctx.geo.buildings.get(home.buildingId) ?? null : null);
  f.inside = f.building?.id ?? null;
  sim.wanted = ctx.services.police?.level ?? 0;
  f.others = ctx.services.police?.officers;
  f.courteous = !!pl.courteous;
  f.seat = playerSeat(ctx);
}

export default defineModule({
  name: 'pedestrians',
  order: 85,
  init(ctx) {
    const q = QUALITY[ctx.config.quality] ?? QUALITY.high, s = ctx.services;
    useCrowdLooks(() => s.characters);
    const R = ctx.physics.R, mask = groups(GROUP.all, GROUP.static | GROUP.prop);
    let harvest: ReturnType<typeof harvester> | undefined;
    const hurry = new Hurry<ReturnType<typeof ctx.physics.addBox>>();
    const probe = new R.Ball(0.35);
    const raw = new Map((ctx.data.props ?? []).filter((p) => p.radius || p.height).map((p) => [p.id, p]));
    const landmarks = new Set((ctx.data.props ?? []).filter((p) => p.landmark).map((p) => p.id));
    view = new View(ctx, q.max + 80, q.heroes, q.near);
    clearView(view, ctx.camera.position, new NearFades(ctx));
    sim = new Sim(ctx.data, {
      groundY: (x, z, near = LOWEST) => { const y = s.world?.groundY(x, z, near); return Number.isFinite(y) ? y! : ctx.geo.height(x, z); },
      surfaceAt: (x, z) => walkSurface(s.world, x, z),
      walkSignal: (n, r) => {
        if (s.world?.walkSignal) { const w = s.world.walkSignal(n, r); return w === 'flash' ? 'stop' : w; }
        const l = s.world?.signal(n, r) ?? 'none';
        return l === 'none' ? 'none' : l === 'red' ? 'walk' : 'stop';
      },
      around: {
        anchors: s.world?.anchorsNear ? (x, z, r) => s.world.anchorsNear!(x, z, r) : undefined,
        seatHeight: () => s.characters?.seatOffset?.('sit')?.y ?? 0.45,
        trees: s.nature ? (x, z, r) => s.nature.treesNear(x, z, r) : undefined,
        front: s.signage?.all?.length ? (b) => { const f = s.signage.get(b.id); return f?.door ? { at: f.door, kind: f.kind } : undefined; } : undefined,
        open: (id) => !s.signage?.get(id) || s.signage.isOpen(id),
        props: s.world?.propsNear ? (x, z, r) => {
          const out: Placed[] = [];
          for (const p of s.world.propsNear!(x, z, r)) {
            if (landmarks.has(p.id)) continue;
            const src = raw.get(p.id);
            if (p.radius !== undefined) out.push({ id: p.id, kind: p.kind, at: [p.x, p.z], yaw: p.yaw, radius: p.radius, height: p.height, site: true });
            else out.push({ id: p.id, kind: p.kind, at: [p.x, p.z], yaw: p.yaw, radius: src?.radius, height: src?.height });
          }
          return out;
        } : undefined,
      },
      entrances: (b) => s.buildings?.entrances(b) ?? b.entrances,
      scramble: (n, r) => s.world?.scramble?.(n, r) ?? null,
      shareMiddle: (x, z, hold) => s.traffic?.shareMiddle?.(x, z, hold) ?? false,
      yielding: (v) => s.traffic?.info?.(v)?.waiting === 'ped',
      blocked: (x, y, z, ignore) => {
        let hit = false;
        ctx.physics.world.intersectionsWithShape({ x, y: y + 0.9, z }, { x: 0, y: 0, z: 0, w: 1 }, probe, (c) => { if (ignore !== undefined && ctx.physics.tagOf(c)?.id === ignore) return true; hit = true; return false; }, R.QueryFilterFlags.EXCLUDE_SENSORS, mask);
        return hit;
      },
      curb: s.world?.carriageways ? drawnCurbs(() => s.world!.carriageways!(), (x, z) => ctx.geo.height(x, z)) : undefined,
      courts: Courts.of(s.world?.cuts),
      harvest: (o: Obstacles, x, y, z) => (harvest ??= harvester(ctx, o, hurry))(x, y, z),
      solids: () => ctx.physics.world.colliders.len(),
      walled: (a, b) => {
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 1;
        return !!ctx.physics.raycast({ x: a.x, y: a.y + 1.6, z: a.z }, { x: dx / d, y: 0, z: dz / d }, d, GROUP.static);
      },
      onHit: (a, byPlayer, cause, speed, vehicle) => {
        if (refuseBy(cause, vehicle, 'ped:hit')) return;
        const { x, y, z } = a.position;
        ctx.events.emit('ped:hit', { ped: a, byPlayer, x, y, z, cause, speed, vehicle });
      },
      onSay: (a, text, kind) => {
        const { x, y, z } = a.position;
        ctx.events.emit('ped:say', { text, x, y: y + (lowPose(a) ? 0.7 : a.grounded ? 1.15 : a.anim === 'sit' ? 1.5 : 1.95), z, ped: a, name: a.name, kind, gender: a.gender, voice: a.voice });
      },
      onRemove: (a) => { view.release(a); if (talkTarget === a) talkTarget = null; },
      onLand: (a, speed) => { if (speed > 2.5) s.fx?.burst('dust', { ...a.position }, { count: 8, scale: 0.6 }); },
    }, ctx.rng('pedestrians'), { max: q.max, radius: q.radius, slice: 1.5 });
    const month = Number(ctx.config.params.get('month'));
    sim.demand.customs.month = isMonth(month) ? month : DEFAULT_MONTH;

    connect(ctx, sim);
    view.follow(sim);
    useLiveWalls(sim, ctx.physics);
    sim.cameraRoom = new CameraRoom(sim, ctx.camera.position);
    sim.classChange.doors.sight = cameraSight(ctx, sim);
    opening = installFill(ctx, sim, view, syncFocus, hurry);
    streetFiller(ctx, { get filling() { return sim.populating || view.dressing; }, hurry(ms) { sim.hurried = view.hurried = ms; if (ms) view.refresh(); } });
    installDoorways(ctx, sim, view);
    veilAisles(ctx, view);
    const svc: PedestriansService = {
      get density() { return sim.density; },
      set density(v) { sim.density = Number.isFinite(v) ? Math.max(0, v) : 1; },
      get month() { return sim.demand.customs.month; },
      set month(m) { if (isMonth(m) && m !== sim.demand.customs.month) { sim.demand.customs.month = m; sim.reset(); } },
      get count() { return sim.count; },
      near: (x, z, r) => sim.far.ask(x, z, r),
      farSide: (ped) => farSide(ped as Agent),
      courtesy: sim.far.courtesy(courtesy),
      exchanging: (bus) => sim.crowd.riders.doors.busy(bus),
      alarm: (x, z, r) => sim.alarm(x, z, r),
      brawls: new Street(sim),
      castRules: castBridge(sim),
      spawnNpc: (at, yaw, opts) => { if (opts?.appearance && s.characters?.resolve) opts = { ...opts, appearance: s.characters.resolve({ outfit: 'casual', ...opts.appearance }) }; const a = sim.spawnNpc(at, yaw, opts); return () => sim.remove(a); },
      spectacle: (x, z, force = 10) => { sim.crowd.trouble.scene(x, z, s.world?.groundY(x, z, LOWEST) ?? sim.focus.y, Math.min(25, Math.max(4, force)), 'crash'); },
      keepOut: (x, z, r) => sim.crowd.keepOut.add(x, z, r),
      addFloor: (v, i, indoors) => { sim.obs.floors.add(v, i, (x, z) => (s.world ? s.world.groundY(x, z, LOWEST) : ctx.geo.height(x, z)), indoors, -0.1); },
      get classChange() { return sim.crowd.living.rushing; },
    };
    settleNpcs(svc);
    actors = installActors(ctx, svc, sim, view);
    ctx.services.pedestrians = svc;
    new Sheltered(ctx, sim, view);
    const lodgers = (svc.lodgers = new House(ctx, sim)), drive = actors;
    actors = (dt) => { drive(dt); lodgers.update(dt); };

    const ev = ctx.events;
    ev.on('player:attack', (e) => !e.resolved && sim.attack(e.x, e.y, e.z, e.yaw));
    ev.on('vehicle:horn', (e) => sim.horn(e.vehicle));
    svc.borrow = (ped, opts) => borrow(sim, view, svc, ped, opts);
    svc.keepOutArea = (area) => sim.zones.keepOut(area);
    (svc as { makeWay?: MakeWay }).makeWay = (ped, x, z, x2, z2, clear) => makeWay(sim, ped, x, z, x2, z2, clear);
    svc.densityIn = (area, share) => sim.zones.density(area, share);
    svc.adopt = (actor) => adopt(sim, svc, actor, (a, b) => view.handOver(a, b));
    svc.roadside = new Roadside(sim, ctx.rng('roadside'));
    lendStreet(ctx, 'people', { sim, view });
    lend(ctx, 'pedview', view);
    ev.on('vehicle:crash', (e) => { if (e.force > 2) sim.crash(e.x, e.z, e.force, e.y); });
    sim.crowd.fallen.listen(ev);
    ev.on('vehicle:enter', (e) => { if (e.stolen) sawTheft(sim.crowd, e.vehicle); });
    ev.on('transit:arrive', (e) => sim.busArrived(e.stop, e.bus?.vehicle));

    ctx.interactions.add({
      label: () => promptFor(sim, talkTarget),
      at: () => talkTarget?.position ?? { x: 1e9, y: 0, z: 1e9 },
      radius: 2.6, priority: -1.1,
      enabled: () => !!talkTarget?.alive && s.player.mode === 'foot' && !tooBusy(ctx, sim.crowd.talk),
      run: () => { if (talkTarget?.alive) { sim.talkTo(talkTarget); talkT = 0; } },
    });
  },
  start(ctx) {
    syncFocus(ctx);
    const stops = ctx.services.transit?.stops?.();
    if (stops?.length) sim.spots.setStops(stops.map((s) => ({ stop: s.stop, at: s.at, yaw: s.yaw })));
  },
  update(dt, ctx) {
    syncFocus(ctx);
    if (!warm) { warm = true; return; }
    const env = ctx.services.env;
    sim.update(dt, env?.time ?? 12, env?.weather ?? 'clear', ctx.services.vehicles?.all ?? []);
    actors(dt);
    if ((talkT -= dt) <= 0) {
      talkT = 0.25;
      const f = sim.focus;
      talkTarget = sim.crowd.talk.partner;
      let best = talkTarget ? 0 : 2.4;
      for (const a of best ? sim.near(f.x, f.z, 2.4) : []) {
        if (Math.abs(a.position.y - f.y) > 1.5) continue;
        if (!((!a.npc && approachable(sim, a)) || (a.npc && (a.npc.opts.greet ?? a.npc.anim !== 'cower')))) continue;
        const d = Math.hypot(a.position.x - f.x, a.position.z - f.z) + (a.state === 'walk' ? 0.3 : 0);
        if (d < best && (ctx.interactions.reaches?.(f, a.position, undefined, a) ?? true)) { best = d; talkTarget = a; }
      }
    }
    view.update(sim, dt);
  },
  lateUpdate() { opening(); },
});
