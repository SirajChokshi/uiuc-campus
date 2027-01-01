import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { house } from './_701-south-randolph-street-house.ts';

const unloadMade = () => (house('osm:way/618856501', [-1551.0, -150.05], {"num": "701", "trim": 15658212, "door": 6958888, "storey": 3.0, "rows": 1, "base": ["concrete", "#a39d92"], "over": 0.5, "floor": 0.7, "porch": {"depth": 2.3, "roof": "hip", "piers": true, "seat": "rocker", "tapered": true, "wide": true, "cross": 1.3}, "front": [[[5.9, 1.8]]], "dormer": true, "dormerW": 1.3, "chimney": [-1558.4, -150.05], "leaf": {"kind": "toplight", "lights": [3, 1]}, "sashSize": [0.8, 1.6]})) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/618856501',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
