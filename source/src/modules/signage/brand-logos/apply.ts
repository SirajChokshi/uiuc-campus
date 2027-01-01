import type { Business } from '../../../core/data.ts';
import type { BrandLook } from '../brands.ts';
import type { Detail, FontKey, Style } from '../style.ts';
import { contrast, luma, mixHex, parseColor, rgb } from '../util.ts';
import { genericFor } from './generic.ts';
import { markIcon, type BrandLayout, type BrandedStyle } from './sign.ts';

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/['’`]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

const FAMILIES: [RegExp, FontKey][] = [[/round/, 'round'], [/italic/, 'italic'], [/thin|light/, 'thin'], [/heavy|black/, 'black']];

export interface Branded extends BrandLook { names: RegExp }

function overrides(b: Business) {
  const paths = Array.isArray(b.provenance?.overridden) ? b.provenance.overridden : [];
  const hand = (b as Business & { detail?: Record<string, unknown> }).detail;
  return (...keys: string[]) => keys.some((k) => (k.startsWith('detail.') && hand?.[k.slice(7)] !== undefined) || paths.some((p) => p === k || k.startsWith(`${p}.`)));
}

function legible(fg: string, bg: string) {
  const to = luma(fg) >= luma(bg) || luma(bg) < 0.12 ? '#ffffff' : '#000000';
  for (let i = 0; i < 12 && contrast(fg, bg) < 2.1; i++) fg = mixHex(fg, to, 0.08);
  return fg;
}
const alike = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return x.every((v, i) => Math.abs(v - y[i]) <= 56); };
const squash = (t: string) => norm(t).replace(/ /g, '');

function fitParts(parts: NonNullable<BrandLayout['parts']>, text: string): BrandLayout['parts'] {
  const joined = parts.map((q) => q[0]).join('');
  if (joined === text) return parts;
  if (squash(joined) !== squash(text) || !squash(text)) return undefined;
  const out: NonNullable<BrandLayout['parts']> = [];
  let at = 0;
  parts.forEach(([t, c, k], i) => {
    const want = squash(t).length, from = at;
    let n = 0;
    while (at < text.length && n < want) n += squash(text[at++]).length;
    while (at < text.length && (i === parts.length - 1 || !squash(text[at]))) at++;
    if (at > from) out.push(k ? [text.slice(from, at), c, k] : [text.slice(from, at), c]);
  });
  return out.length === parts.length ? out : undefined;
}
const cased = (t: string, k?: string) => (k === 'upper' ? t.toUpperCase() : k === 'lower' ? t.toLowerCase() : t);

export function applyBrand(style: Style, brand: BrandLook | undefined, b: Business, d: Detail): Style {
  if (!brand) return style;
  const names = (brand as Partial<Branded>).names, named = (t?: string) => !!t && !!names?.test(norm(t));
  const o: BrandedStyle = style, pin = overrides(b);
  const S = (b.sign ?? {}) as NonNullable<Business['sign']> & { subtitle?: string };
  const stale = genericFor(b.id);
  const recolored = pin('sign.color', 'sign.background', 'detail.fg', 'detail.bg');
  const g = stale.inferred && !recolored && !b.provenance?.inferred?.includes('sign') ? {} : stale;
  const guessed = !!b.provenance?.inferred?.includes('sign') && !d.branded && !d.observed && !g.held;

  const pinFg = pin('sign.color', 'detail.fg'), pinBg = pin('sign.background', 'detail.bg'), pinAcc = pin('sign.accent', 'detail.accent');
  const baked = !!(parseColor(S.color) || parseColor(S.background));
  const gf = parseColor(baked ? S.color : d.fg), gb = parseColor(baked ? S.background : d.bg);
  const free = !pinFg && !pinBg && !(pin('detail.branded') && d.branded) && ((!gf && !gb) || guessed || g.colors === `${gf?.slice(1)}${gb?.slice(1)}`);
  if (free) {
    if (o.band && o.band === gb && !pin('detail.band')) o.band = brand.bg;
    if (o.awningColor === o.bg && !d.awningColor && d.awning === undefined && !pin('detail.awningColor')) o.awningColor = brand.bg;
    o.fg = legible(brand.fg, brand.bg); o.bg = brand.bg; o.livery = undefined;
  } else if (pinFg || pinBg) o.livery = undefined;
  o.brandColors = !pinFg && !pinBg && (free || (alike(o.bg, brand.bg) && alike(o.fg, brand.fg)));

  const ga = parseColor(d.accent);
  if (!pinAcc && o.brandColors && (!ga || guessed || ga.slice(1) === g.accent)) {
    const a = brand.accent;
    o.accent = a && a !== o.fg && contrast(a, o.bg) >= 1.3 ? a : mixHex(o.bg, o.fg, 0.6);
  }

  const type = String(d.type ?? '').toLowerCase();
  if (!pin('sign.style', 'detail.type') && o.sign !== 'marquee' && (!type || type === 'blade' || type === 'none' || type === g.type)) o.sign = brand.sign ?? 'channel';

  const pinFont = pin('sign.font', 'detail.font', 'detail.family', 'detail.weight');
  const face = `${d.family ?? ''}/${d.font ?? ''}/${d.weight ?? ''}`, ownFace = pinFont || pin('detail.typed');
  const fontFree = !ownFace && ((!d.family && !d.font) || g.font === face || g.kin === face);
  if (pinFont) {
    const family = pin('detail.font') ? '' : String(d.family ?? '').toLowerCase();
    o.font = FAMILIES.find(([re]) => re.test(family))?.[1] ?? o.font;
  } else if (fontFree && brand.font) o.font = brand.font;
  if (o.sign === 'marquee') o.font = 'bebas';
  if (fontFree) o.track = brand.track ?? (o.font === 'thin' ? 0.14 : 0);

  const given = typeof S.text === 'string' ? S.text.trim() : '';
  const pinText = pin('sign.text', 'name'), pinCase = pin('detail.case');
  const caseFree = !pinCase && (!d.case || g.casing === d.case);
  const textFree = !pinText && (!given || given === g.text || (caseFree && !!g.font && norm(given) === norm(b.name ?? '')));
  const rename = textFree && !!brand.text && named(b.name) && (!given || named(given) || given === g.text);
  const whole = given && norm(given) === norm(style.text) ? given : style.text;
  const pinSub = pin('sign.subtitle', 'detail.sub');
  let text = rename ? brand.text! : pinText || pinCase ? style.text : whole;
  if (!pinText && caseFree) text = rename || !brand.casing ? text : cased(text, brand.casing);
  else if (!pinText) text = cased(text, d.case);
  let split: string | undefined;
  if (brand.spelled && brand.text && !pinText && !pin('sign.logo', 'detail.icon') && !S.logo && !Array.isArray(d.runs)) {
    const W = text.trim().split(/\s+/), after = !!brand.layout?.after, edge = after ? W[W.length - 1] : W[0], rest = (after ? W.slice(0, -1) : W.slice(1)).join(' ');
    if (W.length > 1 && squash(edge) === squash(brand.spelled) && squash(rest).startsWith(squash(brand.text))) text = rest;
  }
  if (!pinText && !pinSub && !o.sub && brand.text && brand.sub && squash(text) === squash(brand.text + brand.sub)) {
    const two = fitParts([[brand.text, ''], [brand.sub, '']], text);
    if (two) { text = two[0][0].replace(/[\s,|-]+$/, ''); split = two[1][0]; }
  }
  o.text = text;

  if (split) o.sub = split;
  if (!split && !pinSub && !pinText && !d.sub) {
    if (rename || (!pinCase && brand.text && norm(text) === norm(brand.text))) o.sub = g.bare && !textFree ? undefined : brand.sub;
    else if (!o.sub && !brand.text && named(b.name)) {
      const full = (b.name ?? '').trim(), cut = !given && full.length > text.length && full.toLowerCase().startsWith(`${text.toLowerCase()} `) ? full.slice(text.length).replace(/^\s*\((.*)\)\s*$/, '$1').trim() : '';
      o.sub = brand.sub ?? (cut && cut.length <= 32 && !/^(and|&|at|on|in|-|champaign|urbana|pharmacy)(?![a-z])/i.test(cut) ? cut : undefined);
    }
  } else if (!split && !pinSub && !pinText && o.sub && (/\bmonogram$/i.test(o.sub) || (norm(o.sub) && ` ${norm(text)} `.includes(` ${norm(o.sub)} `)))) o.sub = undefined;

  if (brand.mark && !pin('sign.logo') && !S.logo) {
    o.icon = markIcon(brand.mark); o.brandMark = brand.mark;
    if (o.blade === 'round' && !pin('detail.bladeText') && named(o.bladeText)) o.bladeText = undefined;
  }

  if (brand.layout) {
    const L: BrandLayout = { ...brand.layout };
    if (L.parts && L.between && !pinText && !pin('sign.logo', 'detail.icon')) {
      const [a, z] = L.parts, said = fitParts([a, [L.between[1], ''], z], o.text) ?? fitParts(L.parts, o.text);
      if (said) { L.parts = [said[0], said[said.length - 1]].map(([t, c]): [string, string] => [t.trim(), c]); o.text = L.parts.map((q) => q[0]).join(' '); }
      else { delete L.between; delete L.parts; }
    } else {
      delete L.between;
      if (L.parts) L.parts = fitParts(L.parts, o.text);
    }
    if (pinFg || pinBg || pinAcc) {
      L.parts = L.parts?.map(([t, , k]): [string, string, FontKey?] => [t, '', k]);
      delete L.stripes; delete L.swoosh; delete L.arcs; delete L.rules; delete L.shadow; delete L.outline; delete L.bars; delete L.glow;
    }
    if (ownFace || (!fontFree && !L.lead)) { L.parts = L.parts?.map(([t, c]): [string, string] => [t, c]); delete L.lead; delete L.skew; delete L.arrows; delete L.subFont; }
    if (pinSub) delete L.subFont;
    if (!L.between && !L.parts?.some(([, c, k]) => c || k)) delete L.parts;
    if (!L.parts) delete L.parts;
    if (!o.brandColors) { delete L.stripes; delete L.arcs; delete L.rules; delete L.bars; }
    if (L.lead && !o.text.startsWith(`${L.lead[0]} `)) delete L.lead;
    if (L.subFont && (!o.sub || squash(o.sub) !== squash(brand.sub ?? ''))) delete L.subFont;
    if (Object.keys(L).length) o.brandLayout = L;
  }
  return o;
}
