
import { owned } from '../sites/_owned.ts';
import type { Building } from '../../../core/data.ts';

type Facts = Pick<Building, 'rakes' | 'fins' | 'fullViewDoors'>;

export const TOOLKIT: Record<string, Facts> = {
  'osm:relation/8636142': {"rakes": [{"side": "S", "kind": "board", "color": "#efece4"}]},
  'osm:way/128248718': {"rakes": [{"side": "N", "kind": "cornice", "color": "#d3c9b4"}]},
  'osm:way/137367409': {"rakes": [{"side": "E", "kind": "cornice", "color": "#d5cebd"}]},
  'osm:way/137475368': {"rakes": [{"side": "N", "kind": "cornice", "color": "#d3c9b4"}]},
  'osm:way/137480117': {"fullViewDoors": [{"at": [375.2, 382.5], "reach": 6}]},
  'osm:way/138484186': {"rakes": [{"side": "E", "kind": "coping", "color": "#d6ccb6"}]},
  'osm:way/138484242': {"rakes": [{"side": "E", "kind": "board", "color": "#efede6"}]},
  'osm:way/138520002': {"rakes": [{"side": "S", "kind": "cornice", "color": "#dccaa2"}, {"side": "N", "kind": "cornice", "color": "#dccaa2"}, {"side": "E", "kind": "cornice", "color": "#dccaa2"}]},
  'osm:way/142439012': {"rakes": [{"side": "W", "kind": "cornice", "color": "#cfc7b6", "base": "returns"}]},
  'osm:way/142439014': {"rakes": [{"side": "S", "kind": "coping", "color": "#d9ccb4", "thickness": 0.55}, {"side": "E", "kind": "coping", "color": "#d9ccb4"}]},
  'osm:way/151319697': {"fins": [{"side": "N", "every": 1}, {"side": "S", "every": 1}]},
  'osm:way/151319700': {"fins": [{"side": "N", "every": 1}, {"side": "S", "every": 1}]},
  'osm:way/151319705': {"fins": [{"side": "N", "every": 1}, {"side": "S", "every": 1}]},
  'osm:way/151319706': {"fins": [{"side": "N", "every": 1}, {"side": "S", "every": 1}]},
  'osm:way/1549475895': {"rakes": [{"side": "all", "kind": "board", "color": "#43332a"}]},
  'osm:way/1549475896': {"rakes": [{"side": "all", "kind": "board", "color": "#43332a"}]},
  'osm:way/1566352302': {"rakes": [{"side": "N", "kind": "board", "color": "#b5733e"}]},
  'osm:way/175621701': {"rakes": [{"side": "W", "kind": "board", "color": "#6e2f28", "thickness": 0.42}]},
  'osm:way/175628246': {"rakes": [{"side": "all", "kind": "board", "color": "#eeebe3"}]},
  'osm:way/207772315': {"rakes": [{"side": "S", "kind": "board", "color": "#e8e6e0", "thickness": 0.42}]},
  'osm:way/245487852': {"rakes": [{"side": "W", "kind": "board", "color": "#eeeeea"}]},
  'osm:way/275079819': {"rakes": [{"side": "E", "kind": "coping", "color": "#ddd5c2"}, {"side": "W", "kind": "coping", "color": "#ddd5c2"}]},
  'osm:way/275614095': {"fullViewDoors": [{"at": [1403.6, -561], "reach": 8}, {"at": [1413.6, -573.2], "reach": 4}]},
  'osm:way/284332680': {"rakes": [{"side": "S", "kind": "board", "color": "#3b4658"}]},
  'osm:way/292815518': {"rakes": [{"side": "all", "kind": "board", "color": "#2f5a44"}]},
  'osm:way/366374371': {"rakes": [{"side": "W", "kind": "board", "color": "#5e2e2a"}, {"side": "S", "kind": "board", "color": "#5e2e2a"}]},
  'osm:way/387284200': {"rakes": [{"side": "all", "kind": "board"}]},
  'osm:way/387284204': {"rakes": [{"side": "all", "kind": "board", "color": "#8a3a30"}]},
  'osm:way/387284212': {"rakes": [{"side": "N", "kind": "board", "color": "#6e3a2c"}]},
  'osm:way/402039738': {"rakes": [{"side": "W", "kind": "coping", "color": "#f0ede6"}]},
  'osm:way/402079655': {"rakes": [{"side": "N", "kind": "ornate", "color": "#f3f3f0"}]},
  'osm:way/402079664': {"rakes": [{"side": "E", "kind": "board", "color": "#6b4a38", "thickness": 0.42}]},
  'osm:way/406516975': {"rakes": [{"side": "N", "kind": "ornate", "color": "#5e4336"}]},
  'osm:way/406516977': {"rakes": [{"side": "W", "kind": "board", "color": "#5c3a34"}]},
  'osm:way/406516979': {"rakes": [{"side": "N", "kind": "board", "color": "#8e2a2e"}]},
  'osm:way/507635518': {"rakes": [{"side": "S", "kind": "cornice", "color": "#f0eee8", "modillions": true}]},
  'osm:way/512776702': {"rakes": [{"side": "all", "kind": "board", "color": "#eeebe3"}]},
  'osm:way/521304739': {"rakes": [{"side": "S", "kind": "board", "color": "#efefec"}]},
  'osm:way/52158204': {"rakes": [{"side": "W", "kind": "cornice", "color": "#f2f0eb"}]},
  'osm:way/534121222': {"rakes": [{"side": "W", "kind": "board", "color": "#d8d2c4"}]},
  'osm:way/562938719': {"rakes": [{"side": "E", "at": [-708.8, -274], "kind": "board"}]},
  'osm:way/617099607': {"fullViewDoors": [{"at": [-1585.6, 1538.5], "reach": 8, "color": "#eceae4"}, {"at": [-1578.2, 1538.5], "reach": 8, "color": "#eceae4"}]},
  'osm:way/622465048': {"rakes": [{"side": "S", "kind": "board", "color": "#6e3a2c"}]},
  'osm:way/624730766': {"rakes": [{"side": "N", "kind": "board", "color": "#f1f1ec", "thickness": 0.42}]},
  'osm:way/651220266': {"rakes": [{"side": "S", "kind": "board", "color": "#eee8d8"}]},
  'osm:way/904620247': {"rakes": [{"side": "N", "kind": "board", "color": "#3f3433"}]},
  'osm:way/904629502': {"rakes": [{"side": "N", "kind": "board", "color": "#f2eee4"}]},
  'osm:way/911416467': {"rakes": [{"side": "N", "kind": "coping"}]},
};

export function fact<K extends keyof Facts>(b: Building, k: K): Facts[K] {
  return b[k] ?? (Object.hasOwn(TOOLKIT, b.id) && !owned(b.id) ? TOOLKIT[b.id][k] : undefined);
}
