
import type { Look, Prepared } from '../model.ts';
import { printOf, samePrint, type Print } from './format.ts';
import { dropLoaded, fetched, type Loaded, type Loader } from './load.ts';
import { stillRoom, TOTAL } from './room.ts';
import { fullMB, makeShell } from './shell.ts';
import { Arrivals, running } from './stream.ts';
import { listed, type Listed } from './table.ts';

export { readShell, type Loaded, type Loader } from './load.ts';

const keyOf = (hero: string, revision: unknown, level: number | undefined) => `${hero}|${typeof revision}:${revision}|${level}`;
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const sound = (e: Listed | null | undefined): e is Listed =>
  !!e && typeof e.hero === 'string' && (typeof e.revision === 'string' || num(e.revision)) && num(e.level) && num(e.bytes)
  && typeof e.file === 'string' && /^modules\/farshells\/[\w.@-]+\.bin$/.test(e.file) && !e.file.includes('..')
  && !!e.print && num(e.print.tris) && num(e.print.area) && Array.isArray(e.print.box) && e.print.box.length === 6 && e.print.box.every(num);

export function gather(list: Iterable<Listed>) {
  const out = new Map<string, Listed>();
  for (const e of list) if (sound(e)) out.set(keyOf(e.hero, e.revision, e.level), e);
  return out;
}

export const BAKED = gather(listed());

export const findShell = (table: ReadonlyMap<string, Listed>, hero: string | undefined, revision: unknown, level: number | undefined) =>
  hero === undefined || revision === undefined || revision === null ? undefined : table.get(keyOf(hero, revision, level));

const STILL = 60000;
const arrivals = new Arrivals(running);
const inGame = (L: Look) => !!L.textures && typeof window !== 'undefined' && typeof DecompressionStream !== 'undefined';

function fits(want: Print, old: Prepared, L: Look) {
  const now = printOf(old.object);
  if (samePrint(want, now)) return true;
  const o = L.spec.origin, box = want.box.map((v, i) => v + o[i % 3]);
  if (!L.cuts?.some((c) => c.touches(box))) return false;
  return now.area <= want.area * 1.01 + 1 && [0, 1, 2].every((i) => now.box[i] >= want.box[i] - 0.15 && now.box[i + 3] <= want.box[i + 3] + 0.15);
}

let held = 0;

export async function applyShell(old: Prepared, s: Loaded, L: Look, room = Infinity): Promise<Prepared> {
  const next = await makeShell(old, s, L, room);
  old.dispose();
  return next;
}

export function farShell(L: Look, given?: ReadonlyMap<string, Listed>, loader: Loader = fetched, patience = STILL, later: Arrivals = arrivals) {
  const table = given ?? BAKED;
  if (!table.size || (!given && !inGame(L))) return null;
  const e = findShell(table, L.id, L.revision, L.level);
  if (!e) return null;
  const job = L.wait ? Promise.resolve().then(() => loader.load(e)) : null;
  job?.catch(() => {});
  const abandon = () => { job?.then(dropLoaded, () => {}); };
  return async (old: Prepared): Promise<Prepared> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (old.outdoors || !old.calls) { abandon(); return old; }
      if (!fits(e.print, old, L)) { abandon(); L.say(`far shell bake does not match LOD ${L.level}`); return old; }
      if (!job) return later.add(e, L, old, loader);
      const s = await Promise.race([job, new Promise<never>((_, no) => { timer = setTimeout(() => no(new Error('timed out')), patience); })]);
      if (given) return await applyShell(old, s, L);
      const full = fullMB(e, L.quality, L.textures);
      let all = 0;
      for (const o of table.values()) all += fullMB(o, L.quality, L.textures);
      const mb = all <= (TOTAL[L.quality] ?? TOTAL.high) ? full : stillRoom(full, held, L.quality);
      held += mb;
      try {
        const next = await applyShell(old, s, L, mb < full ? mb : Infinity), free = next.dispose;
        let on = true;
        next.dispose = () => { if (on) { on = false; held -= mb; } free(); };
        return next;
      } catch (err) { held -= mb; throw err; }
    } catch (err) {
      abandon();
      L.say(`far shell: ${(err as Error)?.message ?? err}`);
      return old;
    } finally { clearTimeout(timer); }
  };
}
