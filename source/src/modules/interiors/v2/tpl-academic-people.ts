import type { Appearance } from '../../characters/api.ts';
import { bit, makeLook, STYLE, type Look } from '../../characters/looks.ts';
import type { SurveyItem } from '../api.ts';

const SHIRTS = ['#5d7a9a', '#8a4a42', '#5f7d5c', '#b08a4a', '#6e5c86', '#3f6f73', '#a8a29a', '#c9cdd2'];
const WHITES = ['#eceeef', '#e4e8ec', '#f0efea', '#dfe5ea', '#e9ecea', '#e7e9ee', '#eeece8', '#e2e6e6', '#ebeaee', '#e6eae8'];
const WET = /fume_hood|lab_bench|exam_table|centrifuge|glassware/;

export function labCoat(a: Appearance, L: Look) {
  if (a.outfit !== 'staff' || !a.shirt || !WHITES.includes(a.shirt)) return;
  Object.assign(L, { style: STYLE.button, sleeve: 0.96, legs: 1, loose: 1.15, hem: -0.05, accent: '#c8ced4', parts: L.parts | bit('coat') | bit('collar') | bit('glasses') });
}

export function unclone(trade: string | undefined, items: readonly Pick<SurveyItem, 'kind' | 'src'>[], people: { look: Appearance; role: string }[], luck: number) {
  if (trade !== 'research') return;
  const wet = items.some((i) => WET.test(`${i.kind} ${i.src ?? ''}`)), seen = new Set<string>();
  let coats = wet ? 2 : luck < 0.4 ? 1 : 0;
  people.forEach((p, i) => {
    const l = p.look;
    if (l.identity || (l.outfit !== 'staff' && !(wet && (l.outfit === 'student' || l.outfit === 'casual')))) return;
    if (l.model && !seen.has(l.model) && coats > 0) { seen.add(l.model); coats--; return; }
    const seed = l.seed ?? i, k = i + Math.floor(luck * 8);
    if (wet || p.role === 'work' || p.role === 'teach' || p.role === 'desk' || i % 2) {
      const skin = l.skin ?? makeLook({ seed, outfit: 'staff' }, seed).skin;
      p.look = { seed, outfit: 'staff', shirt: wet ? WHITES[k % WHITES.length] : SHIRTS[k % SHIRTS.length], skin, backpack: false };
    } else p.look = { seed, outfit: seed % 3 ? 'student' : 'casual', backpack: false };
  });
}
