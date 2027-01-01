import * as t_tpl_civic from './tpl-civic.ts';
import * as t_tpl_home from './tpl-home.ts';
import * as t_tpl_d from './tpl-d.ts';
import * as t_tpl_e from './tpl-e.ts';
import * as t_tpl_academic from './tpl-academic.ts';
import * as t_tpl_f from './tpl-f.ts';
import * as t_tpl_leisure from './tpl-leisure.ts';
import * as t_tpl_fixtures from './tpl-fixtures.ts';
import * as t_tpl_shops from './tpl-shops.ts';
import * as t_tpl_shared from './tpl-shared.ts';
import * as t_tpl_b from './tpl-b.ts';
import * as t_tpl_c from './tpl-c.ts';
import * as sense from './sense.ts';
import * as scale from './scale.ts';
import * as heights from './heights.ts';
import * as doors from './doors.ts';
import * as windows from './windows.ts';
import * as service from './service.ts';
import * as civic from './civic.ts';
import * as homes from './homes.ts';
import * as academic from './academic.ts';
import * as shops from './shops.ts';
import * as leisure from './leisure.ts';
import * as work from './work.ts';
import * as kits from './kits.ts';
import * as props from './props.ts';
import * as fill from './fill.ts';
import * as surfaces from './surfaces.ts';
import * as light from './light.ts';
import * as fixtures from './fixtures.ts';
import * as people from './people.ts';
import * as rulescreens from './rule-screens.ts';
import * as rule_doors from './rule-doors.ts';
import * as ruleboards from './rule-boards.ts';
import * as l_diningscale from './diningscale.ts';
import * as l_finishfix from './finishfix.ts';
import * as l_swap from './swap.ts';
import * as l_stock from './stock.ts';
import * as l_rulesparse from './rule-sparse.ts';
import * as l_rule_openings from './rule-openings.ts';
import * as l_glow from './glow.ts';
import * as l_ruleliving from './rule-living.ts';
import * as l_ruleoffice from './rule-office.ts';
import * as l_rulescale from './rule-scale.ts';
import * as l_rulehalls from './rule-halls.ts';
import * as l_ruleworkshop from './rule-workshop.ts';
import * as wide from './wide.ts';
import { enlist } from './wide-roll.ts';
import './wide-lanes.ts';
import type { Pass } from './pass.ts';
import { SHARED } from './adopted.ts';
import { adopted } from './adopt.ts';
import { ON, PIECES } from './adopt-on.ts';

const entry = (name: string, m: { pass: Pass }): [string, Pass] => {
  const e = [name] as unknown as [string, Pass];
  Object.defineProperty(e, 1, { get: () => m.pass, enumerable: true });
  return e;
};

const template = (name: string, m: { pass: Pass }): [string, Pass] => {
  const e = [name] as unknown as [string, Pass];
  let made: Pass | undefined;
  Object.defineProperty(e, 1, { get: () => (made ??= adopted(name, m.pass)), enumerable: true });
  return e;
};

export const TEMPLATES = ['tpl-civic', 'tpl-home', 'tpl-d', 'tpl-e', 'tpl-academic', 'tpl-f', 'tpl-leisure', 'tpl-fixtures', 'tpl-shops', 'tpl-shared', 'tpl-b', 'tpl-c'];

for (const k of Object.keys(PIECES)) if (!(k in SHARED)) console.warn(`[interiors] no shared piece named ${k}`);
for (const k of Object.keys(ON)) if (!TEMPLATES.includes(k)) console.warn(`[interiors] no template set named ${k}`);

const lazy = (name: string, make: () => Pass): [string, Pass] => {
  const e = [name] as unknown as [string, Pass];
  let made: Pass | undefined;
  Object.defineProperty(e, 1, { get: () => (made ??= make()), enumerable: true });
  return e;
};

export const PASSES: [string, Pass][] = [
  template('tpl-civic', t_tpl_civic),
  template('tpl-home', t_tpl_home),
  template('tpl-d', t_tpl_d),
  template('tpl-e', t_tpl_e),
  template('tpl-academic', t_tpl_academic),
  template('tpl-f', t_tpl_f),
  template('tpl-leisure', t_tpl_leisure),
  template('tpl-fixtures', t_tpl_fixtures),
  template('tpl-shops', t_tpl_shops),
  template('tpl-shared', t_tpl_shared),
  template('tpl-b', t_tpl_b),
  template('tpl-c', t_tpl_c),
  entry('sense', sense),
  entry('scale', scale),
  entry('heights', heights),
  entry('doors', doors),
  entry('rule-openings', l_rule_openings),
  entry('windows', windows),
  entry('service', service),
  entry('civic', civic),
  entry('homes', homes),
  entry('academic', academic),
  entry('ruleworkshop', l_ruleworkshop),
  entry('shops', shops),
  entry('leisure', leisure),
  entry('work', work),
  entry('kits', kits),
  entry('props', props),
  entry('fill', fill),
  entry('surfaces', surfaces),
  entry('light', light),
  entry('fixtures', fixtures),
  entry('people', people),
  entry('rulescreens', rulescreens),
  entry('rule-doors', rule_doors),
  entry('ruleboards', ruleboards),
  entry('rulesparse', l_rulesparse),
  entry('ruleliving', l_ruleliving),
  entry('ruleoffice', l_ruleoffice),
  entry('rulescale', l_rulescale),
  entry('rulehalls', l_rulehalls),
  entry('diningscale', l_diningscale),
  entry('finishfix', l_finishfix),
  entry('stock', l_stock),
  entry('glow', l_glow),
  entry('swap', l_swap),
];

enlist((all) => {
  const lanes = Object.entries(all);
  PASSES.splice(PASSES.findIndex(([n]) => n === 'sense'), 0, ...lanes.map(([n, m]) => lazy(`wide-${n}`, () => wide.whole(n, m))));
  PASSES.splice(PASSES.findIndex(([n]) => n === 'finishfix'), 0, ...lanes.map(([n, m]) => lazy(`mend-${n}`, () => wide.mending(n, m))));
});
