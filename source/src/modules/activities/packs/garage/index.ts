import type { MenuItem } from '../../../hud/api.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { definePack, type Pack, type PackActivity, type PackWorld } from '../../packs.ts';
import { Garage, TEAL } from './garage.ts';
import { pickupJob } from '../../play-remix/repo/index.ts';
import { PICKUP, SHOW } from './jobs.ts';
import { showJob } from '../../play-remix/show/index.ts';
import { findLots, type Lot } from './lots.ts';
import { fence, inside } from '../../../../cutover/mission-fence.ts';
import { SCORING, Stunts } from './stunts.ts';

let lots: Lot[] | null = null, garage: Garage | undefined, stunts: Stunts | undefined;

const fits = (k: VehicleKind) => SCORING.has(k);

const pack: Pack & { garageProbe?: { garage?: Garage; stunts?: Stunts; lots: Lot[] } } = definePack({
  kinds: {
    car_errand: { color: TEAL, icon: 'taxi', fits },
    stunt_challenge: { color: '#ff4fa3', icon: 'street_race', fits },
  },
  build(w: PackWorld) {
    const reach = fence.reach;
    lots = findLots(w.sites, w.big, w.existing.filter((a) => !a.themed).map((a) => a.at), reach ? (p) => inside(reach, p[0], p[1], 25) : undefined);
    const open = () => !w.ctx || !!garage;
    return [pickupJob(w.sites, lots), showJob(w.sites, () => stunts)].filter((a): a is PackActivity => !!a).map((a) => ({ ...a, available: open }));
  },
  setup(h) {
    garage = stunts = undefined;
    const S = h.ctx.services;
    if (!S.vehicles || !S.player) return;
    stunts = new Stunts(h, (v) => garage?.boost(v) ?? 1);
    const jobs = (): MenuItem[] => h.activities.filter((a) => a.id === PICKUP || a.id === SHOW).map((a) => ({ label: `${a.name} · $${a.reward}`, detail: a.description, run: () => h.start(a.id) }));
    garage = new Garage(h, lots ?? [], stunts, jobs);
    pack.garageProbe = { garage, stunts, lots: lots ?? [] };
  },
  app: { label: 'My garage', detail: 'Call one of your cars or find an auto shop', available: () => !!garage?.callable, open: () => garage?.open() },
  update(dt) {
    if (!garage || !stunts || dt <= 0) return;
    garage.update(dt);
    stunts.update(dt);
  },
});
export default pack;
