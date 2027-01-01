import type {} from '../../../skate/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Session } from '../../packs.ts';
import { roster } from './enrol.ts';

export function skateHost(s: Session, a: Actor | null) {
  roster(s.ctx)?.enrol(a, { source: 'skate', role: 'host', activity: s.activity, judge: (o) => o.cause === 'vehicle' || !!s.ctx.services.skate?.riding });
}
