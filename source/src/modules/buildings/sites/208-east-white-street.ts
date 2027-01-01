import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import { relight } from './_208-east-white-street-kit.ts';
import { whiteWalkup } from './_208-east-white-street-white.ts';

export default site({
  id: 'osm:way/245375012',
  far: true,
  arrange(city, model) { relight(city, model, 0.5); },
  build(k: SiteKit) { whiteWalkup(k, '208'); },
});
