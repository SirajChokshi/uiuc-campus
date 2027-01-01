import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { hider, type Hidden, type HidingEngine } from './hide.ts';
import { doorway, type Seen } from './inlook-side.ts';



const KEEP = { keepShadows: true };
const DUSK = -0.06;
const shell = (k: string) => k.startsWith('b:') || k.startsWith('h:');
const AIRY = /\b(roof ?top|roof (deck|garden|terrace)|open[- ]air|beer garden|patio|sun deck|pool deck|courtyard|terrace|garden)\b/i;
const INDOORS = /(entrance|caf[eé]|lobby|vestibule|hall|corridor|gallery|stair)/i;
const words = (s: unknown) => (typeof s === 'string' ? s.replace(/[_-]+/g, ' ') : '');

export function airy(A: Any, level: number, extra: Any): boolean {
  const l = A.levels?.find((q: Any) => q.level === level), raw = (Array.isArray(extra?.levels) ? extra.levels : []).find((q: Any) => q?.level === level) ?? {};
  if (raw.openAir === true || raw.outdoor === true || raw.open_air === true || /\b(roof|deck|terrace|patio|beer garden)/i.test(words(l?.name))) return true;
  const open = new Set<string>();
  for (const a of Array.isArray(extra?.fit?.allow) ? extra.fit.allow : []) if (a?.kind === 'open' || a?.kind === 'below') for (const id of [a.rooms ?? []].flat()) open.add(String(id));
  return (A.rooms ?? []).some((r: Any) => r.level === level && (open.has(String(r.room?.id)) || r.room?.openAir === true || (AIRY.test(`${words(r.room?.name)} ${words(r.room?.kind)} ${words(r.kind)}`) && !INDOORS.test(words(r.room?.name)))));
}

export class HostShade {
  readonly stats = { kept: 0 };
  open = true;
  private day = false;
  private ctx: Ctx;
  private kept = new Set<string>();
  private of: Seen | null = null;
  private version = -1;
  private joined: HidingEngine | null = null;
  private plain: HidingEngine['hide'] = () => false;
  private wants = false;
  private lit: Seen | null = null;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private join(E: HidingEngine) {
    if (this.joined === E) return;
    this.joined = E;
    const was = (this.plain = E.hide.bind(E));
    E.hide = (k: string, on: Hidden = true) => {
      if (on !== true || !this.wants || !shell(k) || !doorway()) return was(k, on);
      const r = was(k, KEEP);
      if (E.hiding?.isHidden(k)) { this.kept.add(k); this.stats.kept = this.kept.size; }
      return r;
    };
  }

  private keeps(st: Seen | null) {
    const here = st?.survey;
    return !!here && (this.day || !airy(here, st!.level, (this.ctx.assets.get(here.id)?.extra as Any)?.interior));
  }

  tick(st: Seen | null, lit: Seen | null = st) {
    const here = st?.survey ?? null;
    const day = this.open && ((this.ctx.services as Any).env?.sunDirection?.y ?? 0) > DUSK, turned = day !== this.day;
    if (turned) { this.day = day; this.version = -1; }
    if (turned || lit !== this.lit) { this.lit = lit; this.wants = this.keeps(lit); }
    if (this.wants && doorway()) { const E = hider(); if (E) this.join(E); }
    if (!here && !this.kept.size) { this.of = st; return; }
    const E = hider(), H = E?.hiding;
    if (!E || !H) return;
    if (st === this.of && H.version === this.version) return;
    this.of = st; this.version = H.version;
    const want = this.keeps(st);
    const now = new Set<string>(want ? H.goneKeys().filter((k) => shell(k) && H.isHidden(k)) : []);
    for (const k of this.kept) if (!now.has(k)) { if (H.isHidden(k)) { if (this.joined === E) this.plain(k, true); else E.hide(k, true); } this.kept.delete(k); }
    for (const k of now) { E.hide(k, KEEP); this.kept.add(k); }
    this.stats.kept = this.kept.size;
  }
}
