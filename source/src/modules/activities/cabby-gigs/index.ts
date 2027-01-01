import { peacefulService } from '../peaceful-gigs/service.ts';
import type { GigsService } from '../cabby-core/api.ts';
import type { GigBook } from '../cabby-core/parts.ts';
import type { PackHost } from '../packs.ts';
import { makeGigs } from './service.ts';

export { classify } from './kinds.ts';

export function createGigs(h: PackHost, book: GigBook): GigsService {
  return peacefulService(makeGigs(h, book));
}
