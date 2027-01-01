import { crossJob as crossRide } from '../../play-remix/cross/index.ts';
import type { MenuItem } from '../../../hud/api.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { definePack, type Pack, type PackActivity, type PackWorld } from '../../packs.ts';
import { dist } from '../../graph.ts';
import { updateErrand } from '../../njobs/veohandoff.ts';
import { Network } from './hubs.ts';
import { CROSS, crossJob, SHIFT, shiftJob } from '../../play-remix/veo/index.ts';
import { TEAL } from './panel.ts';
import { offerRescue, rescueItems, rescueJob } from '../../nbike/rescue.ts';
import { Rides } from './rides.ts';
import { away } from './rules.ts';

let net: Network | undefined, rides: Rides | undefined;
const fits = (k: VehicleKind) => k === 'bike' || k === 'scooter';

const pack: Pack & { veoProbe?: Rides } = definePack({
  kinds: { bike_share: { color: TEAL, icon: 'bike_race', fits }, bike_time_trial: { color: TEAL, icon: 'dash', fits } },
  build(w: PackWorld) {
    const n = (net = new Network(w.sites, w.big)), get = () => rides;
    const taken = w.existing.filter((a) => !a.themed && !a.dynamic).map((a) => a.at);
    const cross = crossRide(n, w.big, get, taken, w.pc.lore?.find(/^veo$/));
    const shift = shiftJob(n, w.big, get, cross ? [...taken, cross.at] : taken);
    return [cross, shift, rescueJob(n, w.big, get)].filter((a): a is PackActivity => !!a).map((a) => ({ ...a, available: () => !w.ctx || !!rides }));
  },
  setup(h) {
    const S = h.ctx.services;
    offerRescue(h, () => rides);
    const jobs = (): MenuItem[] => [...rescueItems(h), ...h.activities.filter((a) => a.id === CROSS || a.id === SHIFT).map((a) => ({ label: `${a.name} · $${a.reward}`, detail: `${away(dist(a.at, h.here))} away · start now`, run: () => h.start(a.id, true) }))];
    pack.veoProbe = rides = net && S.vehicles?.share && S.player ? new Rides(h, net, S.vehicles.share, jobs) : undefined;
  },
  app: { label: 'Veo e-bikes', detail: () => rides?.summary() ?? '', available: () => !!rides, open: () => rides?.open() },
  update(dt) { if (rides && dt > 0) { rides.update(dt); updateErrand(dt); } },
});
export default pack;
