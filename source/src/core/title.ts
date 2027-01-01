export const TITLE = 'Urbana-Champaign Campus';

const FORMER = /(?<![\w/.@-])grocket(?:\s*campus)?(?![\w/_@-]|[.:]\w)/gi;

export function retitle<T>(s: T): T {
  if (typeof s !== 'string') return s;
  return s.replace(FORMER, (old) => (old === old.toUpperCase() ? TITLE.toUpperCase() : TITLE)) as T;
}
