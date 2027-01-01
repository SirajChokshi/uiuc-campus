
const NAME = 'people-shadow';

export function outdoorAsked(q: URLSearchParams | null | undefined): boolean {
  if (!q) return true;
  if (q.get(NAME) === '0') return false;
  return !(new URLSearchParams(q.get('eng') ?? '').get('off') ?? '').split(/[+.,\s]+/).includes(NAME);
}
