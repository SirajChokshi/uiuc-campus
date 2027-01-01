export function familyOf(recipe: string) {
  const [head, map, orm, normal, f] = recipe.split('|');
  if (f === undefined || (orm !== '-' && !orm.startsWith(':')) || (normal !== '-' && (!normal.startsWith(':') || normal.split(':')[5] !== '0'))) return recipe;
  return [head, map, '-', '-', `0${f[1]}${f[2]}${f[3]}0`].join('|');
}

export const building: { least: Promise<unknown> } = { least: Promise.resolve() };

const deployment = (url: string) => new Promise<Response>((ok, no) => {
  const x = new XMLHttpRequest();
  x.open('GET', url); x.responseType = 'arraybuffer';
  x.onload = () => ok(x.status === 200 ? new Response(x.response as ArrayBuffer) : new Response(null, { status: 404 }));
  x.onerror = () => no(new Error(`${url}: unreachable`));
  x.send();
});

export async function fetchSet(url: string, get?: (u: string) => Promise<Response>, plain?: (u: string) => Promise<Response>): Promise<Response> {
  const G = globalThis as { __shipped?: unknown; __shippedReady?: unknown }, stored = !!(G.__shipped || G.__shippedReady);
  get ??= stored ? (u) => fetch(new Request(u)) : (u) => fetch(u);
  const other = plain ?? (stored && typeof XMLHttpRequest !== 'undefined' ? deployment : undefined);
  let r: Response | null = null;
  try { r = await get(url); } catch (e) { if (!other) throw e; }
  return r?.ok || !other ? r! : other(url);
}
