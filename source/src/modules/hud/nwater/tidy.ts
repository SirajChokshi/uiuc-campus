import { climbName, passageLabel, type Climb } from '../indoor/names.ts';
import { addWay, WAY_NAME, type PlanWay, type Storey } from '../indoor/plan.ts';
import type { Prompt } from '../indoor/prompts.ts';
import { dist } from '../util.ts';

const NOUN = '(?:stairs?|staircase|stairway|stairwell|steps|elevators?|lift|ramp)';
const CLIMBS = new RegExp(`^(?:take|ride|use|climb) (?:the )?(${NOUN})\\b`, 'i');
const VERB = /^(?:take|ride|use|climb|go|walk|head|continue|follow|proceed|return|enter)(?: (?:back|on|up|down|upstairs|downstairs))*(?: (?:to|into|along|through(?: to)?|toward|towards|onto))? +/i;
const ORD = '(?:\\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)';
const STOREY = `(?:${ORD}[\\s-](?:floor|level)|(?:ground|main|upper|lower|top)[\\s-](?:floor|level)|(?:floor|level) (?:\\d{1,2}|[a-z])|g floor|(?:sub-?)?basement|upstairs|downstairs)`;
const BARE = new RegExp(`^(?:the )?${STOREY}$`, 'i');
const HEAD = new RegExp(`^(?:the )?(?:${ORD}[\\s-](?:floor|level)|(?:floor|level) \\d{1,2})[\\s,:·-]+(?=\\S)`, 'i');

const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const isClimb = (k: string): k is Climb => k === 'stairs' || k === 'elevator' || k === 'ramp';
export const bareFloor = (s: string) => BARE.test(s.trim());

export function plain(raw: string | undefined, keep: readonly string[] = []): string {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || keep.includes(s)) return s;
  let t = s.replace(VERB, '');
  if (t !== s) t = t.replace(/^the (?=[a-z])/i, '');
  t = t.replace(HEAD, '').replace(/^[a-z]?\d{2,4}[a-z]? (?:and|&) /i, '');
  return t === s ? s : cap(t);
}

export function climbLabel(kind: Climb, raw: string | undefined): string {
  let s = plain(raw).replace(new RegExp(`^the (?=${NOUN}\\b)`, 'i'), '');
  s = s.replace(new RegExp(`\\b(${NOUN}) (?:up|down|upstairs|downstairs) (?=to )`, 'i'), '$1 ');
  s = s.replace(new RegExp(`\\b(${NOUN}) (?:up|down|upstairs|downstairs)$`, 'i'), '$1');
  const to = new RegExp(`^(.*?\\b${NOUN}) to (?:the )?(.+)$`, 'i').exec(s);
  if (to) {
    if (bareFloor(to[2]) || new RegExp(`^${STOREY}(?:,| and | & )`, 'i').test(to[2])) s = to[1];
    else s = `${to[1]} to ${to[2].replace(HEAD, '')}`;
  }
  return climbName(kind, s);
}

export function doorLabel(raw: string | undefined, keep: readonly string[] = [], fallback = 'Passage', w?: Pick<PlanWay, 'up' | 'down'>): string {
  const s = plain(raw, keep), name = passageLabel(s, keep, fallback);
  if (keep.includes(name)) return name;
  if (bareFloor(name)) return w?.up ? 'Way upstairs' : w?.down ? 'Way downstairs' : fallback;
  if (CLIMBS.test(name) || /^(?:go|walk|head|continue|follow|climb|return)\b/i.test(name) && !/^return(?:s)? (?:desk|slot)/i.test(name)) return fallback;
  return cap(name.replace(/^The (?=[a-z])/, ''));
}

export function tidyName(w: PlanWay, name: string, keep: readonly string[] = []): string {
  if (isClimb(w.kind)) {
    const own = climbName(w.kind, w.said);
    return name === own ? climbLabel(w.kind, w.said) : CLIMBS.test(name) ? climbLabel(w.kind, name) : name;
  }
  if (w.kind === 'door') return doorLabel(w.said, keep, w.beyond ? 'Rest of the building' : WAY_NAME.door, w);
  return name;
}

export function strayClimb(ways: PlanWay[], q: Prompt, storeys: readonly Storey[], level: number): boolean {
  const m = CLIMBS.exec(q.label);
  if (!m) return false;
  const kind: Climb = /^(?:elev|lift)/i.test(m[1]) ? 'elevator' : /^ramp/i.test(m[1]) ? 'ramp' : 'stairs';
  const i = storeys.findIndex((s) => s.level === level), off = (s: Storey) => Math.abs(q.y - s.y);
  if (i < 0 || storeys.some((s) => s.level !== level && off(s) < off(storeys[i]))) return true;
  if (ways.some((w) => w.kind === kind && dist(w.at, q.at) < (kind === 'elevator' ? 10 : 5))) return true;
  const up = /\bup(?:stairs)?\b/i.test(q.label), down = /\bdown(?:stairs)?\b/i.test(q.label);
  const to = [up && storeys[i + 1], down && storeys[i - 1]].flatMap((s) => (s ? [s.level] : []));
  if (up || down) addWay(ways, { kind, at: q.at, land: q.at, name: WAY_NAME[kind], said: q.label, up, down, to });
  return true;
}

const bare = (s: string) => (s.length > 16 ? s.replace(/ · .*$/, '') || s : s);

export function climbSaid(w: PlanWay, storeys: readonly Storey[], level: number): string {
  const at = (l: number) => storeys.findIndex((s) => s.level === l), here = at(level);
  const to = (w.to ?? []).map(at).filter((i) => i >= 0 && i !== here).sort((a, b) => a - b);
  const name = (i: number) => storeys[i].name;
  if (to.length === 1) return `${to[0] > here ? 'Up' : 'Down'} to ${name(to[0])}`;
  if (to.length > 1) {
    const a = to[0], b = to[to.length - 1];
    return `${a > here ? 'Up · ' : b < here ? 'Down · ' : ''}${bare(name(a))} – ${bare(name(b))}`;
  }
  const dir = w.up && w.down ? 'Up and down' : w.up ? 'Up' : 'Down';
  return w.beyond ? `${dir} · further into the building` : dir;
}
