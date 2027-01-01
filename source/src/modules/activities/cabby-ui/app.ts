import { peacefulService } from '../peaceful-gigs/service.ts';
import { registerApp, type PhoneApp } from '../../hud/phone-os/api.ts';
import type { CabbyService, GigsService } from '../cabby-core/api.ts';
import { calmApp } from '../peaceful-cabby/app.ts';
import { bookTab } from './book/index.ts';
import { driveTab } from './drive/index.ts';
import { accountTab, earningsTab } from './earn/index.ts';
import { gigEarningsTab, gigPage, savedTab } from './gigmore/index.ts';
import { browseTab } from './gigs/index.ts';
import { CABBY_ICON, GIG_BRAND, GIGS_ICON } from './kit/index.ts';
import { cabbyLive, cabbyWidget, gigsLive, gigsWidget } from './live/index.ts';
import { tabbed } from './root.ts';
import type { Background, Tab } from './types.ts';

export function cabbyApp(cabby: CabbyService): PhoneApp {
  let bg: Background = {};
  return {
    id: 'cabby', name: 'Cabby', icon: CABBY_ICON, tint: 'ink', order: 12, claims: ['taxi'],
    badge: () => (cabby.drive.state().offer ? 1 : 0),
    widget: cabbyWidget(cabby),
    setup(phone) {
      bg.stop?.();
      cabby.presents = true;
      cabby.opener = (tab) => { phone.open('cabby', tab ? { tab } : undefined); };
      if (cabby.booking) cabby.booking.opener = () => { phone.open('cabby', { tab: 'ride' }); };
      bg = cabbyLive(phone, cabby);
    },
    tick: (dt, phone) => bg.tick?.(dt, phone),
    root(app) {
      const c = { app, cabby }, b = cabby.booking;
      const tabs: Tab[] = [driveTab(c), ...(b ? [bookTab(c, b)] : []), earningsTab(c), accountTab(c)];
      const want = typeof app.params.tab === 'string' ? app.params.tab : b && b.state().phase !== 'idle' ? 'ride' : 'drive';
      return tabbed(tabs, 'cb-cabby', want);
    },
  };
}

export function gigsApp(gigs: GigsService): PhoneApp {
  gigs = peacefulService(gigs);
  let bg: Background = {};
  return {
    id: 'gigs', name: 'Gigs', icon: GIGS_ICON, tint: GIG_BRAND, order: 14,
    widget: gigsWidget(gigs),
    setup(phone) { bg.stop?.(); gigs.opener = () => { phone.open('gigs'); }; bg = gigsLive(phone, gigs); },
    tick: (dt, phone) => bg.tick?.(dt, phone),
    root(app) {
      const g = { app, gigs };
      if (typeof app.params.gig === 'string' && gigs.get(app.params.gig)) app.push(gigPage(g, app.params.gig));
      return tabbed([browseTab(g), savedTab(g), gigEarningsTab(g)], 'cb-gigs', typeof app.params.tab === 'string' ? app.params.tab : undefined);
    },
  };
}

let dropCabby = () => {}, dropGigs = () => {};
export function installCabby(c: CabbyService) { dropCabby(); dropCabby = registerApp(cabbyApp(calmApp(c))); }
export function installGigs(g: GigsService) { dropGigs(); dropGigs = registerApp(gigsApp(g)); }
