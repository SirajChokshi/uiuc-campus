import type { TransitRoute } from '../../core/data.ts';
import type { Period } from './network.ts';

export type Hours = [from: number, to: number];

const HOURS: Record<string, string> = {
  yellow_0_0: '6:55-18:24', yellow_1_0: '8:11-18:39',
  yellowhopper_0_0: '6:51-19:00', yellowhopper_1_0: '7:10-18:57',
  yellow_evening_0_0: '18:57-23:24', yellow_evening_1_0: '19:45-23:33',
  yellow_late_night_0_0: '24:30-26:47', yellow_late_night_1_0: '24:42-27:01',
  red_0_0: '6:35-18:25', red_1_0: '6:27-18:45',
  lavender_0_0: '6:41-18:34', lavender_1_0: '6:29-19:03',
  blue_0_0: '7:17-18:44', blue_1_0: '6:35-19:02',
  green_0_0: '7:15-18:33', green_1_0: '5:46-19:31',
  greenhopper_0_0: '8:22-18:49', greenhopper_1_0: '8:50-19:07',
  green_evening_0_0: '18:47-23:54', green_evening_0_1: '19:24-22:56', green_evening_1_0: '18:56-23:01', green_evening_1_1: '19:23-23:11',
  greenhopper_evening_0_0: '19:31-23:24', greenhopper_evening_1_0: '19:38-22:27',
  green_late_night_0_0: '24:00-27:01', green_late_night_1_0: '23:43-26:45',
  orange_0_0: '8:09-17:58', orange_0_1: '6:32-19:40', orange_1_0: '6:39-18:40',
  orangehopper_0_0: '7:15-19:54', orangehopper_1_0: '7:41-17:22',
  grey_0_0: '6:45-19:18', grey_0_1: '7:03-19:04', grey_1_0: '6:15-18:31', grey_1_1: '7:13-18:46',
  grey_evening_0_0: '19:30-23:58', grey_evening_0_1: '19:13-23:14', grey_evening_1_0: '19:05-23:15', grey_evening_1_1: '18:52-22:59',
  bronze_0_0: '7:53-18:36', bronze_0_1: '8:33-18:26', bronze_0_2: '7:26-17:24', bronze_1_0: '6:16-17:52', bronze_1_1: '10:19-18:13',
  brown_0_0: '6:55-18:35', brown_1_0: '7:37-18:37',
  gold_0_0: '7:55-19:08', gold_0_1: '7:42-18:50', gold_1_0: '6:29-18:31', gold_1_1: '8:04-18:48',
  goldhopper_0_0: '8:15-19:00', goldhopper_1_0: '8:24-18:38',
  teal_0_0: '6:52-19:15', teal_0_1: '8:25-18:20', teal_1_0: '7:09-18:55', teal_1_1: '7:35-18:25',
  teal_evening_0_0: '19:15-24:12', teal_evening_1_0: '18:56-23:55',
  teal_late_night_0_0: '24:15-26:52', teal_late_night_1_0: '23:56-26:35',
  silver_0_0: '7:30-19:20', silver_1_0: '7:17-19:20',
  silver_evening_0_0: '19:26-23:40', silver_evening_0_1: '19:42-24:00', silver_evening_1_0: '19:25-23:42', silver_evening_1_1: '19:45-24:00',
  silver_late_night_0_0: '24:06-27:00', silver_late_night_1_0: '24:25-27:00',
  navy_0_0: '7:49-19:19', navy_1_0: '6:55-18:24',
  cherry_0_0: '7:16-19:11', cherry_1_0: '7:34-18:55',
  raven_0_0: '7:30-19:23',
  illini_0_0: '6:48-19:27', illini_1_0: '7:02-20:12',
  illini_evening_0_0: '19:08-27:01', illini_evening_1_0: '19:52-27:09',
  link_0_0: '7:30-19:01', link_1_0: '7:31-18:38',
};

const HANDOVER = 1.5;
const NOMINAL: Record<Period, Hours> = { day: [6, 19], evening: [19, 24], late: [24, 30] };
const ORDER: Period[] = ['day', 'evening', 'late'];

export const ambientHeadway = (real: number) => Math.max(150, real);

const clock = (s: string) => { const [h, m] = s.split(':').map(Number); return h + m / 60; };

export function hoursOf(id: string): Hours | undefined {
  const v = Object.hasOwn(HOURS, id) ? HOURS[id] : undefined;
  return v ? (v.split('-').map(clock) as Hours) : undefined;
}

const lineOf = (r: TransitRoute) => (r.name || r.shortName || r.id).toLowerCase().replace(/\W*(hopper|evening|late night|owl)\b/g, '').trim();

interface Timed { route: TransitRoute; period: Period; hours?: Hours }

export const wider = (a: Hours | undefined, b: Hours | undefined): Hours | undefined => (a && b ? [Math.min(a[0], b[0]), Math.max(a[1], b[1])] : a ?? b);

export function settleHours(all: Timed[]) {
  if (!all.some((c) => c.hours) || !ORDER.every((per) => all.some((c) => c.period === per))) { for (const c of all) c.hours = undefined; return; }
  for (const c of all) c.hours = [...(c.hours ?? NOMINAL[c.period])];
  for (let k = 1; k < ORDER.length; k++) {
    const early = all.filter((c) => c.period === ORDER[k - 1]);
    const late = all.filter((c) => c.period === ORDER[k]);
    for (const line of new Set(late.map((c) => lineOf(c.route)))) {
      const a = early.filter((c) => lineOf(c.route) === line).map((c) => c.hours!), b = late.filter((c) => lineOf(c.route) === line).map((c) => c.hours!);
      if (!a.length) continue;
      const until = Math.max(...b.map((h) => h[0]));
      for (const h of a) if (h[1] < until && until - h[1] <= HANDOVER) h[1] = until;
    }
  }
}

export function inService(hours: Hours, hour: number) {
  const h = ((hour % 24) + 24) % 24;
  return (h >= hours[0] && h < hours[1]) || (h + 24 >= hours[0] && h + 24 < hours[1]);
}
