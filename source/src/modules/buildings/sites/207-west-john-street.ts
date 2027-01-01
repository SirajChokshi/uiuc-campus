
import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { house, win } from './_207-west-john-street-house.ts';

const unloadMade = () => (house('osm:way/618856492', [-1593.5, -147.6], {"num": "207", "trim": 15789540, "door": 5913126, "storey": 3.0, "rows": 2, "base": ["brick_wirecut", "#8a5442"], "over": 0.6, "floor": 0.7, "porch": {"depth": 2.3, "roof": "hip", "piers": true, "seat": "rocker"}, "front": [[[2.8, 1.8]], [[2.8, 1.8], [6.6, 1.8]]], "gable": [2.4, 1.8], "leaf": {"transom": 0.3}, "sashSize": [0.8, 1.75], "deck": true, "wing": {"side": "R", "c": 3.8, "hw": 2.2, "rise": 2.55, "out": 0.7},
  extra: (W, h) => { const side = W.face(-1598.0, -143.8, 1); for (const y of [1.45, 4.45]) win(h, side, side.len / 2, 1.2, y); }})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/618856492',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
