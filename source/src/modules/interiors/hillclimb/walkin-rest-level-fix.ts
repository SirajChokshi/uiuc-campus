import { leftStreet } from '../climb/stack-align.ts';
import { layBeside } from './walkin-rest-beside2-steps.ts';
import type { RestFix } from './walkin-rest.ts';

const fix: RestFix = {
  order: 10,
  after(s) {
    if (leftStreet(s.R.L, s.f.level)) return layBeside(s, { y: s.y, doors: [] });
  },
};
export default fix;
