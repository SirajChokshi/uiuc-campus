import { link, portFor } from '../../../activities/phone-story/link.ts';
import type { MessageStore } from '../../phone-messages/store.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { StoryTexts } from './logic.ts';

export default plugin({
  order: 90,
  install({ os }) {
    const { ctx, phone } = os, port = portFor(ctx);
    if (!port) return;
    const M = phone.messages as MessageStore;
    const story = new StoryTexts({
      messages: M,
      load: (k, d) => phone.load(k, d), store: (k, v) => phone.store(k, v),
      me: () => phone.me(), route: (at, name) => phone.route(at, name),
      waypoint: () => ctx.state.waypoint ?? null,
      calm: () => os.calm(),
      dist: (m) => phone.fmt.dist(m), money: (v) => phone.fmt.money(v), placeName: (at) => phone.placeName(at),
    }, port);
    if (!story.supported) return;
    const guard = (f: () => void) => { try { f(); } catch (e) { console.error('[phone] story', e); } };
    link().texter = { ctx, invite: (i) => story.invite(i) };
    ctx.events.on('hud:waypoint', ({ at }) => { if (at) guard(() => story.routedTo(at)); });
    ctx.events.on('activity:start', ({ activity }) => guard(() => story.started(activity.id)));
    ctx.events.on('activity:end', ({ activity, success, cause }) => guard(() => story.ended(activity.id, success, cause)));
    return { tick: (dt: number) => story.tick(dt) };
  },
});
