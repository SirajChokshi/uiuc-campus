
export type Wear = 'medical' | 'research' | 'office' | 'teach' | 'food' | 'retail' | 'works' | 'plain';
export const held = new WeakMap<object, Wear>();

const WEAR: Record<string, Wear> = {
  medical: 'medical', vet: 'medical', therapy: 'medical', lab: 'research', faculty: 'teach', food: 'food',
  retail: 'retail', grocery: 'retail', shopfloor: 'works', auto: 'works', farm: 'works',
  law: 'office', finance: 'office', realty: 'office', civic: 'office', records: 'office', admin: 'office', lodging: 'office', plain: 'office', safety: 'office',
};
export const wearOf = (line: string): Wear => WEAR[line] ?? 'plain';
