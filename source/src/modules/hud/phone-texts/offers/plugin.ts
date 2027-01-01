import { deskOf, listen } from '../../../activities/phone-offers/hook.ts';
import { viewing } from '../../phone-os/os.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { shelf } from '../shelf.ts';
import { Offers } from './offers.ts';

export const live: { offers?: Offers } = {};

export default plugin({
  order: 80,
  install({ os }) {
    const { ctx, phone } = os, arts = (phone.messages as { arts?: Map<string, unknown> }).arts;
    const offers = (live.offers = new Offers(phone, shelf, {
      desk: () => deskOf(ctx),
      viewing: () => viewing.thread,
      drawn: (art) => !(arts instanceof Map) || arts.has(art),
    }));
    listen(ctx, { raised: (j) => offers.raised(j), hush: (s) => offers.pacer.hush(s) });
    const ev = ctx.events;
    ev.on('activity:start', (e) => offers.started(e.activity));
    ev.on('activity:end', (e) => offers.ended(e.activity, e.success, e.cause));
    ev.on('activity:result', (e) => offers.paid(e.activity, e.pay));
    ev.on('phone:message', (e) => offers.heard(e.contact));
    return { tick: (dt: number) => offers.tick(dt) };
  },
});
