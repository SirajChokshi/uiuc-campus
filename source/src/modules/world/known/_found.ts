import { entries, need, type Entry, type EntryFile } from '../../../core/throughput/entries.ts';
import type { Known } from '../grounds.ts';
import type { KNOWN_PROPS, KNOWN_SURFACES, KNOWN_TAGS } from '../grounds-known.ts';

type Props = typeof KNOWN_PROPS;
type Tags = typeof KNOWN_TAGS;
type Surfaces = typeof KNOWN_SURFACES;

export interface Additions { grounds?: Known[]; props?: Props; tags?: Tags; surfaces?: Surfaces }
export type KnownFile = Known | Known[] | Additions;

let bundled: Record<string, EntryFile<KnownFile>> | undefined;
try { bundled = import.meta.glob<EntryFile<KnownFile>>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
const FOUND = entries(bundled, import.meta.url);

export function addKnown(grounds: Known[], props: Props, tags: Tags, surfaces: Surfaces, found: Entry<EntryFile<KnownFile>>[] = FOUND) {
  for (const [name, file] of found) {
    const v = need(name, file.default);
    const a: Additions = Array.isArray(v) ? { grounds: v } : 'at' in v ? { grounds: [v] } : v;
    grounds.push(...(a.grounds ?? []));
    props.push(...(a.props ?? []));
    surfaces.push(...(a.surfaces ?? []));
    for (const [id, t] of Object.entries(a.tags ?? {})) tags[id] = { ...t, ...tags[id] };
  }
}
