const BED = ['home_lie_down', 'home_lie', 'home_get_up'] as const;
type Bed = (typeof BED)[number];
const on = <S extends string>(s: S) => BED.map((n) => `${n}${s}` as `${Bed}${S}`);

export const RECORDED = [...BED, 'home_eat', 'home_study'] as const;
export const CHORES = [
  'home_cook', 'home_cook_chop', 'home_shower_tap', 'home_shower',
  'home_fridge_open', 'home_fridge', 'home_fridge_take', 'home_fridge_close', 'home_fridge_closed',
  'home_tv', 'home_tv_stand', 'home_wardrobe',
] as const;
export type Chore = (typeof CHORES)[number];
export const HOME = [
  ...BED, ...on('_left'),
  'home_eat', 'home_study',
  ...on('_high'), ...on('_high_left'), ...on('_tight'), ...on('_tight_left'),
  ...CHORES,
] as const;
export type HomeAnim = (typeof HOME)[number];
const NAMES = new Set<string>(HOME);
export const isHome = (n: string) => NAMES.has(n);
export const homeStandIn = (n: string) => (n === 'home_study' || n === 'home_tv' ? 'sit' : 'idle');
