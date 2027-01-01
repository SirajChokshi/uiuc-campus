import { storeOf } from '../../cabby-core/store.ts';
import { createGigBook } from '../../cabby-gigbook/index.ts';
import { createGigs } from '../../cabby-gigs/index.ts';
import { installGigs } from '../../cabby-ui/app.ts';
import { definePack } from '../../packs.ts';

export default definePack({
  setup(h) {
    const A = h.ctx.services.activities;
    if (A) installGigs((A.gigs = createGigs(h, createGigBook(storeOf(h)))));
  },
});
