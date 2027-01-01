
import * as THREE from 'three/webgpu';
import { portalsFor } from '../core/portals.ts';
import type { InteriorsService } from '../modules/interiors/api.ts';
import type { HomesService } from '../modules/homes/api.ts';
import type { IndoorLifeService } from '../modules/indoorlife/api.ts';
import type { PortalsService } from '../modules/portals/api.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type StandIn } from './api.ts';
import { insideOn, live } from './indoor-live.ts';

const miss = (k: string) => { const m = (cut.notes.missing ??= {}); m[k] = (m[k] ?? 0) + 1; };
const none = () => {};
const done = async () => {};
const shut = (k: string, id: string) => { miss(k); return Promise.reject(new Error(`${k}: ${id} is closed in this build`)); };

export function interiors(): InteriorsService {
  return {
    inside: null, floor: null, clearance: null, authoredSurvey: null, heroGrade: null, roomGrade: null,
    heroInteriors: [], furnitureKinds: [],
    canEnter: () => false,
    waysIn: () => undefined,
    offeredDoors: () => undefined,
    authoredSites: () => [],
    layout: (id) => shut('interiors.layout', id),
    enter: async () => miss('interiors.enter'),
    exit: done,
    goTo: async () => miss('interiors.goTo'),
    customize: () => none,
    replaceUnit: () => none,
    findUnit: async () => null,
    room: () => null,
    unitRooms: () => [],
    setFurniture: () => miss('interiors.setFurniture'),
    createFurniture: () => { miss('interiors.createFurniture'); return new THREE.Group(); },
    freeSpot: () => null,
    reserveUnit: none,
    reservedUnit: () => null,
    registerWalkIn: none,
    setWalkIn: (s) => { if (s) miss('interiors.setWalkIn'); },
  };
}

export function homes(): HomesService {
  return {
    homes: [], current: null, last: null, busy: false, appearance: null, lampsOn: null,
    goHome: async () => miss('homes.goHome'),
    respawn: async () => miss('homes.respawn'),
    sleep: async () => miss('homes.sleep'),
    openTravel: () => miss('homes.openTravel'),
    provenance: () => undefined,
    spots: () => [],
    freeSpot: () => null,
    footing: (_x, _y, _z, was) => was,
  };
}

export function indoorlife(): IndoorLifeService {
  return {
    active: false, preparing: false, seated: false,
    house: none,
    expect: () => null,
    locate: () => null,
    present: () => false,
    guide: () => null,
    legTo: () => null,
    ground: () => null,
    dwellers: () => [],
    seats: () => [],
  };
}

function either(name: string, off: (ctx: Ctx) => void): StandIn {
  const on = live(name);
  let run: StandIn = { init: off };
  return {
    init(ctx, wait) { if (insideOn(ctx)) run = on; return run.init(ctx, wait); },
    start: (ctx) => run.start?.(ctx),
    update: (dt, ctx) => run.update?.(dt, ctx),
    lateUpdate: (dt, ctx) => run.lateUpdate?.(dt, ctx),
  };
}

export const indoor: Record<string, StandIn> = {
  interiors: either('interiors', (ctx) => { ctx.services.interiors = interiors(); }),
  homes: either('homes', (ctx) => { ctx.services.homes = homes(); }),
  indoorlife: either('indoorlife', (ctx) => { ctx.services.indoorlife = indoorlife(); }),
  portals: either('portals', (ctx) => {
    const hub = portalsFor(ctx);
    const svc: PortalsService = { state: hub.state, active: false, log: [], cross: async (_c, go) => { await go(); }, cancel: none };
    ctx.services.portals = svc;
    hub.crossing = svc.cross;
  }),
};
