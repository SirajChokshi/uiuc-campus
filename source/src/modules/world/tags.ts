type Tags = Record<string, string>;
type Hand = 'left' | 'right';

const sided = (t: Tags, key: string, side: Hand) => t[`${key}:${side}`] ?? t[`${key}:both`];

const curbTag = (t: Tags, side: Hand) => sided(t, 'parking', side) ?? sided(t, 'parking:lane', side);
export function curbOf(t: Tags, side: Hand) {
  const v = curbTag(t, side);
  return !!v && !/^(no|separate|fire_lane)|diagonal|perpendicular/.test(v);
}

export const bikeSided = (t: Tags) => ['cycleway:left', 'cycleway:right', 'cycleway:both', 'cycleway'].some((k) => t[k] !== undefined);
export const bikeOf = (t: Tags, side: Hand) => {
  const v = sided(t, 'cycleway', side) ?? (t['cycleway:left'] || t['cycleway:right'] ? '' : t.cycleway ?? '');
  return /lane|track|advisory/.test(v) && !/shared/.test(v);
};

export const wayOf = (t: Tags) => t.footway ?? t.cycleway ?? t.path;

export function turnsOf(t: Tags, fwd: boolean, oneway: boolean, rev = false): string[] | null {
  const s = t[`turn:lanes:${fwd !== rev ? 'forward' : 'backward'}`] ?? (oneway && fwd ? t['turn:lanes'] : undefined);
  return s ? s.split('|') : null;
}

export function bikeKind(t: Tags, side: Hand): 'lane' | 'track' | 'buffer' {
  const v = sided(t, 'cycleway', side) ?? t.cycleway ?? '';
  if (/track/.test(v) && !/shared/.test(v)) return 'track';
  const how = t[`cycleway:${side}:lane`] ?? t['cycleway:both:lane'] ?? t['cycleway:lane'] ?? '', buf = t[`cycleway:${side}:buffer`] ?? t['cycleway:both:buffer'] ?? '';
  return how === 'buffered' || (buf && buf !== 'no') ? 'buffer' : 'lane';
}
export function fitTurns(lanes: string[], n: number): string[] {
  const l = [...lanes];
  while (l.length > n && n > 0) {
    const i = !/left/.test(l[0]) && /right/.test(l[l.length - 1]) ? l.length - 2 : 0;
    l.splice(i, 2, `${l[i]};${l[i + 1]}`);
  }
  if (l.length < n && l.length && /right/.test(l[l.length - 1]) && !/left/.test(l[l.length - 1])) while (l.length < n) l.splice(l.length - 1, 0, 'none');
  return l;
}

export const sharrowOf = (t: Tags, side: Hand) => t['cycleway:sharrows'] === 'both' || t['cycleway:sharrows'] === side || /shared_lane/.test(sided(t, 'cycleway', side) ?? '');
export const hasCenter = (t: Tags, half: number, n: number) => Number(t['lanes:both_ways']) > 0 && half >= (n + 0.5) * 2.6 - 0.2;

export const asymmetric = (t: Tags) =>
  t['lanes:forward'] !== t['lanes:backward'] || curbOf(t, 'left') !== curbOf(t, 'right') || bikeOf(t, 'left') !== bikeOf(t, 'right') || sharrowOf(t, 'left') !== sharrowOf(t, 'right');
