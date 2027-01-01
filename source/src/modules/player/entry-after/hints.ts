import type { Notice } from '../entry-cues/notices.ts';

const KNOWN: [RegExp, Omit<Notice, 'seconds'>][] = [
  [/^Officer down! Sprint/, { title: 'Officer down!', hint: 'Sprint away now', key: 'sprint', tone: 'chance' }],
  [/^They are reeling\. Go now/, { title: 'They are reeling', hint: 'Go now!', key: 'sprint', tone: 'chance' }],
  [/^They are regrouping\. Go now/, { title: 'They are regrouping', hint: 'Go now!', key: 'sprint', tone: 'chance' }],
  [/^One more hit and you're caught/, { id: 'last', title: 'One more hit and you\'re caught!', hint: 'Dodge or run', key: 'jump', tone: 'danger' }],
  [/^Officers fight back! Tap/, { title: 'Officers fight back!', hint: 'Dodge, or sprint away', key: 'jump', tone: 'danger' }],
  [/^Officers fight back! Jump/, { title: 'Officers fight back!', hint: 'Jump to dodge a shove, or sprint away', key: 'jump', tone: 'danger' }],
];

export function hintFor(t: string, seconds?: number): Notice | null {
  for (const [re, n] of KNOWN) if (re.test(t)) return { ...n, seconds: seconds ?? 2.5 };
  return null;
}
