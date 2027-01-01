import type { Door, Model } from '../../../model.ts';
import type { Baluster, Bracket, Column } from './parts.ts';

export type Cornice = 'crown' | 'eave' | 'board';
export interface Look {
  column: Column; baluster: Baluster; bracket: Bracket; cornice: Cornice;
    head?: 'arch' | 'frieze';
    pair?: boolean;
}

const look = (column: Column, baluster: Baluster, bracket: Bracket, cornice: Cornice, more: Partial<Look> = {}): Look => ({ column, baluster, bracket, cornice, ...more });

const VICTORIAN = [look('turned', 'turned', 'scroll', 'crown', { head: 'frieze' }), look('chamfered', 'square', 'none', 'board', { head: 'arch' }), look('turned', 'square', 'scroll', 'crown')];
const CLASSIC = [look('tuscan', 'square', 'none', 'crown'), look('boxed', 'square', 'none', 'crown', { head: 'arch' }), look('tuscan', 'turned', 'none', 'crown', { pair: true })];
const FOURSQUARE = [look('tuscan', 'square', 'none', 'crown', { pair: true }), look('boxed', 'slat', 'none', 'crown'), look('tapered', 'slat', 'knee', 'eave'), look('boxed', 'banded', 'none', 'board', { head: 'arch' })];
const CRAFTSMAN = [look('tapered', 'slat', 'knee', 'eave'), look('tapered', 'wall', 'none', 'eave'), look('boxed', 'square', 'knee', 'eave', { pair: true })];
const FOLK = [look('chamfered', 'square', 'scroll', 'board', { head: 'frieze' }), look('tuscan', 'square', 'none', 'crown', { pair: true }), look('boxed', 'banded', 'none', 'crown', { pair: true }), look('turned', 'turned', 'none', 'board', { head: 'arch' }), look('tapered', 'slat', 'knee', 'eave')];
const MODERN = [look('plain', 'square', 'none', 'board'), look('boxed', 'slat', 'none', 'board', { pair: true }), look('plain', 'banded', 'knee', 'eave')];
const ROUND_CLASSIC = [look('tuscan', 'square', 'none', 'crown'), look('tuscan', 'turned', 'none', 'crown', { head: 'arch' }), look('tuscan', 'banded', 'none', 'crown')];
const ROUND_TURNED = [look('turned', 'turned', 'scroll', 'crown', { head: 'frieze' }), look('turned', 'square', 'none', 'board', { head: 'arch' })];

function family(m: Model): Look[] {
  const s = (m.b.style ?? '').toLowerCase();
  if (/craft|bungalow|prairie/.test(s)) return CRAFTSMAN;
  if (/queen|vict|italian|gothic|empire|eastlake/.test(s)) return VICTORIAN;
  if (/colonial|georgian|classic|federal/.test(s)) return CLASSIC;
  if (/foursquare/.test(s)) return FOURSQUARE;
  if (/ranch|modern|contemp|garden|mid/.test(s) || (m.b.yearBuilt ?? 0) >= 1950 || m.arch !== 'house') return MODERN;
  return FOLK;
}

export function turnOf(m: Model) {
  const hit = /^(\d+)(\D*1\/2)?/.exec(m.b.address ?? '');
  if (hit) return Math.floor(Number(hit[1]) / 2) + (hit[2] ? 1 : 0);
  return m.seed;
}

export function lookOf(m: Model, o: Door): Look {
  const set = family(m), t = turnOf(m), k = set[t % set.length], K = o.cols;
  if (!K) return k;
  const pick = (l: Look[]) => l[t % l.length];
  if (K.order !== 'square' && K.kind !== 'piers') return pick(K.order === 'plain_round' && set !== CLASSIC ? ROUND_TURNED : ROUND_CLASSIC);
  return { ...k, pair: false, column: k.column === 'tuscan' ? 'boxed' : k.column === 'turned' ? 'chamfered' : k.column };
}
