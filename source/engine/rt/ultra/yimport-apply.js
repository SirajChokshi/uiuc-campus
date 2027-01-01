import { LEAF } from './r-leaf-light-wgsl.js';
import { KINDS as LAND } from './wland-water.js';
import { KINDS as POND } from './wpond.js';
import { followLeaf, followLight, followWater, load } from './yimport.js';

export async function apply(app, off, code) {
  const d = (app.yimport = await load(app, off));
  followWater(POND, d?.water ?? null);
  followWater(LAND, d?.water ?? null);
  followLeaf(LEAF, d?.crown ?? null);
  return d ? followLight(code, d.crown ?? null) : code;
}
