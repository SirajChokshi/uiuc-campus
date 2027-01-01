import './settings.css';
import { activityGlyph } from '../../catalog.ts';
import { say } from '../../dom.ts';
import type { LiveActivity } from '../../phone-os/api.ts';
import { plugin } from '../../phone-os/plugin.ts';
import { isXZ } from '../../util.ts';
import { ICON } from './art.ts';
import { beforeIsland, OBJECTIVE, objectiveLive, sameLive } from './live.ts';
import { root, type Env } from './views.ts';

export default plugin({
  install({ os, hud }) {
    const x: Env = { os, hud, cls: os.still ? 'settings settings-still' : 'settings' }, phone = os.phone;
    let mine: LiveActivity | null = null;

    const publish = () => {
      const A = os.ctx.services.activities, goal = A?.objective;
      let next: LiveActivity | null = null;
      if (goal) {
        const run = A!.active ?? null, others = os.lives.size - (os.lives.has(OBJECTIVE) ? 1 : 0);
        const to = goal.target, me = phone.me();
        const away = isXZ(to) ? (hud.goal?.target && hud.goal.left > 0 ? hud.goal.left : Math.hypot(to[0] - me[0], to[1] - me[1])) : undefined;
        next = objectiveLive({
          goal, run, others, away, owned: !!run && !!phone.ownerOf(run), hasApp: os.apps.has('activities'),
          dist: phone.fmt.dist, glyph: (run && activityGlyph(run)) || 'flag', words: say,
        });
      }
      if (sameLive(mine, next) || (!mine && !next)) return;
      mine = next;
      phone.live(OBJECTIVE, next);
    };
    beforeIsland.add(publish);
    return { id: 'settings', name: 'Settings', icon: ICON, tint: 'blue', order: 90, root: (app) => root(x, app) };
  },
});
