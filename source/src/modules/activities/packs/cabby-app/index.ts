import { createGarage } from '../../cabby-cars/index.ts';
import { storeOf, unchain } from '../../cabby-core/store.ts';
import { createCabby, type Cabby } from '../../cabby-dispatch/index.ts';
import { createLedger } from '../../cabby-ledger/index.ts';
import { planRide } from '../../cabby-ride/index.ts';
import { createPassengers } from '../../cabby-rider/index.ts';
import { riders } from '../../cabby-riders/index.ts';
import { createRoutes } from '../../cabby-routes/index.ts';
import { warmFor } from '../../cabby-routes/warmup.ts';
import { createJudge, pricing } from '../../cabby-score/index.ts';
import { installCabby } from '../../cabby-ui/app.ts';
import { definePack } from '../../packs.ts';

let cabby: Cabby | undefined, warm: ReturnType<typeof warmFor> | undefined;

export default definePack({
  setup(h) {
    cabby = warm = undefined;
    const S = h.ctx.services;
    if (!S.vehicles || !S.player || !S.activities) return;
    const routes = createRoutes(h.sites);
    const w = (warm = warmFor(routes, h));
    cabby = createCabby(h, { cars: createGarage(h), routes, riders, pricing, judge: createJudge, ledger: createLedger(storeOf(h)), passengers: createPassengers, planRide });
    cabby.service.drive.subscribe((e) => { if (e.type === 'online') w.soon(); });
    for (const a of h.activities) if (a.kind === 'taxi' && !a.pack) unchain(a);
    S.activities.cabby = cabby.service;
    installCabby(cabby.service);
  },
  app: { label: 'Cabby', detail: () => cabby?.service.drive.state().summary ?? '', available: () => !!cabby, open: () => { warm?.soon(); cabby?.open(); } },
  update(dt) { if (cabby && dt > 0) { cabby.update(dt); warm?.tick(dt); } },
});
