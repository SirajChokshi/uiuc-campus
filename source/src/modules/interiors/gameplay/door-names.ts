
const SMALL = /^(and|of|the|at|for|in|on|to|or|a|an|del|las|los|von|van|des|with|from|into|via)$/;
const PART = '(?:wing|annex|addition|pavilion|entrance|entry|connector|link|block|section|tower|side|end)';
const COMPASS = '(?:north|south|east|west|northeast|northwest|southeast|southwest|central|rear|front|main)';
const DESCRIBED = new RegExp(`,\\s*[a-z-]+(?:\\s+[a-z-]+){0,3}\\s+${PART}$`);
const TACKED = new RegExp(`\\s+${COMPASS}(?:\\s+[a-z]+)?\\s+${PART}$`);
const WHERE = new RegExp(`(?:\\b(?:farm|dairy|barns|ctr|laboratory|sciences|district of illinois|st|ave|street|avenue)$|^(?:\\d+\\s.*)|^(?:agronomy|beef|urbana|champaign|light controlled|green and goodwin|${COMPASS}))$`, 'i');
const CODE = /^[A-Z]{2,5}$/;
const LONG = 40;

export function doorName(raw: string | undefined | null): string {
  const was = (raw ?? '').trim();
  let s = was.replace(/\s+/g, ' ').replace(/\s+interior$/i, '');
  const note = /^(.+?)\s*\(([^()]+)\)$/.exec(s);
  if (note) s = /^(?:hospital )?building$/i.test(note[1]) || (/#\d+$/.test(note[1]) && /(?:building|facility)$/i.test(note[2])) ? note[2] : note[1];
  const cut = s.replace(DESCRIBED, '').replace(TACKED, '');
  s = (/^(?:the|an?)$/i.test(cut) ? s : cut).replace(/,\s*(?:inc|llc|ltd|pc)\.?$/i, '');
  const parts = s.split(/\s+[-–—]\s+/);
  if (parts.length > 1) {
    while (parts.length > 1 && !CODE.test(parts[0]) && (WHERE.test(parts[parts.length - 1]) || CODE.test(parts[parts.length - 1]))) parts.pop();
    if (parts.length > 1 && (/^\d+\s/.test(parts[0]) || /\bfarm$/i.test(parts[0]))) parts.shift();
    s = parts.join(' ');
    if (s.length > LONG) s = /#\d+$/.test(parts[parts.length - 1]) ? parts[parts.length - 1] : parts[0];
  }
  s = s.replace(/^(Parking Structure),\s*(Lot \S+)$/i, '$2 $1');
  if (/^[A-Z'"]/.test(s)) s = s.split(' ').map((w, i) => (i && /^[a-z]{3,}$/.test(w) && !SMALL.test(w) ? w[0].toUpperCase() + w.slice(1) : w)).join(' ');
  return s.length >= 3 ? s : was;
}

export function leaveName(b: { name?: string; address?: string }, inside: string | undefined, tenants: readonly { name?: string }[] = []): string {
  const own = b.name || (inside && tenants.some((t) => t.name === inside) ? inside : tenants[0]?.name || b.address);
  return doorName(own || inside) || 'building';
}

export function heroLeaveName(s: { b: { id: string; name?: string }; layout: { name?: string } }, given: string | undefined, model: string | undefined, businesses: readonly { name?: string; buildingId?: string }[] = []): string {
  if (given || s.b.name) return doorName(given || s.b.name);
  const of = doorName((model ?? '').replace(/\s+interior\b.*$/i, ''));
  return of && businesses.some((t) => t.buildingId === s.b.id && t.name === of) ? of : doorName(s.layout.name);
}
