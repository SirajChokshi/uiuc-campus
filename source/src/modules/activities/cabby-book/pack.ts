import { definePack, type Pack } from '../packs.ts';
import { CabbyRides } from './rides.ts';

let rides: CabbyRides | undefined;

const pack: Pack & { ridesProbe?: CabbyRides } = definePack({
  setup(h) {
    const S = h.ctx.services;
    pack.ridesProbe = rides = S.vehicles?.findSpawnSpot && S.traffic?.info && S.player ? new CabbyRides(h) : undefined;
    if (S.activities && rides) S.activities.cabbyBooking = rides.booking.api;
  },
  app: { label: () => (rides?.job ? 'Your Cabby ride' : 'Book a Cabby'), detail: () => rides?.summary ?? '', available: () => !!rides && (!!rides.job || !rides.booking.refusal()), open: () => rides?.open() },
  update(dt) {
    if (!rides || dt <= 0) return;
    try { rides.update(dt); } catch (e) {
      console.warn('[cabby]', e);
      rides.abort();
    }
  },
});
export default pack;
