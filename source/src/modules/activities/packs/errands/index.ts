import { settleCast } from '../../play-story/people.ts';
import type { XZ } from '../../../../core/data.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { definePack, type PackActivity } from '../../packs.ts';
import type { Plan } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import { BLURB, findPost, planMailRound } from '../../play-remix/mail/index.ts';
import { sameOnRetry } from '../../play-fix/errands/retry.ts';
import { mailVenue } from '../../play-world/errands/mail.ts';
import { partyVenue, planInWorld } from '../../play-world/errands/party.ts';
import { roverVenue } from '../../play-world/errands/rover.ts';
import { installVenues, tendVenues, useWorld } from '../../play-world/errands/venues.ts';
import { findParty, planParty } from './party.ts';
import { Ground } from './places.ts';
import { findCourse } from './rover.ts';
import { planRover, ROVER_ABOUT } from '../../play-remix/rover/index.ts';
import { updateLeaving } from './stage.ts';

const light = (v: VehicleKind) => v === 'bike' || v === 'scooter';

export default definePack({
  kinds: {
    errand_parcel: { color: '#f0a35e', icon: 'bag', fits: light },
    errand_drink: { color: '#e879f9', icon: 'coffee', fits: () => false },
    errand_books: { color: '#a3e635', icon: 'book', fits: () => false },
  },
  build({ sites, existing, big, ctx }) {
    useWorld(ctx);
    const g = new Ground(sites, big, existing), out: PackActivity[] = [];
    const add = (id: string, kind: string, name: string, description: string, at: XZ, plan: (n: number, rng: () => number) => Plan | null, needsActors = false) => {
      const full = `errands-${id}`;
      const first = plan(-1, rngFrom(full));
      if (!first) return;
      plan = sameOnRetry(plan);
      out.push({
        id: full, kind, name, description, at, reward: first.reward, meet: true, suggest: 4,
        ...(needsActors ? { available: (h) => !!h.ctx.services.pedestrians?.spawnActor } : {}),
        plan: (_from, n, rng) => (n < 0 ? first : plan(n, rng)),
      });
    };
    const post = findPost(g);
    if (ctx) mailVenue(post);
    add('mail', 'errand_parcel', 'Campus mail round', BLURB, post, (n, r) => planMailRound(g, post, n, r));
    const party = findParty(g);
    if (ctx) partyVenue(g, party, ctx);
    add('party', 'errand_drink', 'Whose drink is this?', 'Pip forgot every guest’s name and wrote clues on the cups. Match each drink to the right person at the party.', party, (n, r) => planInWorld(g, party, n, r, planParty), true);
    const course = findCourse(g);
    if (course && ctx) roverVenue(course);
    if (course) add('rover', 'errand_books', 'Runaway book rover', ROVER_ABOUT, course.at, (n, r) => planRover(g, course, n, r));
    return out;
  },
  setup(h) { settleCast(h.ctx.state?.flags, h.eco); installVenues(h); },
  update: (dt, h) => { updateLeaving(dt, h); tendVenues(dt); },
});
