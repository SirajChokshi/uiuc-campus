export interface Mission { id: string; kind?: string; name?: string; description?: string }
export interface Missions {
  allowed?(idOrMission: string | Mission): boolean;
  readonly active?: Mission | null;
  readonly list?: readonly Mission[];
  readonly acts?: readonly Mission[];
}

let source: () => Missions | undefined = () => undefined;
export const askMissions = (f: () => Missions | undefined) => { source = f; };

export function friendly(m: string | Mission | null | undefined): boolean | undefined {
  const a = source();
  if (!m || typeof a?.allowed !== 'function') return undefined;
  try {
    const r = a.allowed(m);
    return typeof r === 'boolean' ? r : undefined;
  } catch { return undefined; }
}

export const running = (): Mission | undefined => source()?.active ?? undefined;

let names = new Map<string, Mission>(), count = -1, of: unknown;
export function offered(label: string): Mission | undefined {
  const a = source();
  if (typeof a?.allowed !== 'function') return undefined;
  const list = a.acts ?? a.list ?? [];
  if (list.length !== count || list !== of) {
    count = list.length; of = list;
    names = new Map();
    for (const m of list) if (m.name) names.set(m.name, m);
  }
  const name = label.replace(/^(?:Start|Replay|Retry|Next|Again): /, '').replace(/ · \$[\d,.]+$/, '');
  return names.get(name);
}
