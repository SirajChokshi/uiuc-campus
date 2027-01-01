
export const TURN = 60;

export const guideTo = (focus: number, a: number, b: number) => (focus === 0 ? (b < a - TURN ? 1 : 0) : a < b - TURN ? 0 : 1);

export function leadOf<T>(offers: readonly T[], lead: T, gap: (o: T) => number): T {
  const i = offers.indexOf(lead);
  return i < 0 || offers.length < 2 ? lead : offers[guideTo(i, gap(offers[0]), gap(offers[1]))];
}

const OR: Record<string, string> = {
  pass: 'a fly-by at', drift: 'a drift show at', salute: 'a horn salute at', slalom: 'the slalom by',
  duel: 'a showdown at', race: 'a street dash from', tail: 'a shadow run from',
};
export const orElse = (kind: string, label: string, where: string, pay: string) => `Or try ${OR[kind] ?? label.toLowerCase() + ' at'} ${where} for ${pay}. Your call.`;

export const wonAlready = (banked: number, cash: number, goal: number) => banked + cash >= goal;
