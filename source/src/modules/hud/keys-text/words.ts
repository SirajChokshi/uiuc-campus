import type { PadLayout } from '../../../core/input.ts';
import { keymap } from '../../../core/keymap.ts';
import { layout } from '../../../core/keys/layout.ts';
import { legacyText, mayName, sourceOf } from '../../../core/keys/legacy.ts';
import { fill, hasTokens, now } from '../../../core/keys/prompt.ts';
import type { Context } from '../../../core/keys/scheme.ts';

interface Device { pad: boolean; layout: PadLayout }
let device: Device = { pad: false, layout: 'foot' };

export function follow(d: Device) { device = d; }
export const padNow = () => device.pad;

export const here = (): Context => (now.context === 'game' ? 'game' : device.layout === 'drive' ? 'drive' : now.context === 'drive' ? 'foot' : now.context);

let count = 0, was = { pad: false, c: '' as string, o: '' as string, v: -1, l: -1 };
export function controlsStamp() {
  if (!now.live) return 0;
  const c = here();
  if (was.pad !== device.pad || was.c !== c || was.o !== now.offered || was.v !== now.version || was.l !== layout.version) {
    was = { pad: device.pad, c, o: now.offered, v: now.version, l: layout.version };
    count++;
  }
  return count;
}

const sources = new Map<string, string>();
let seen = -1;
const known = (t: string) => (seen === controlsStamp() ? sources.get(t) : undefined);

export function words(t: string): string {
  if (!t || typeof t !== 'string') return t;
  const src = known(t);
  if (src !== undefined) return t;
  const c = here(), out = legacyText(t, c, device.pad);
  if (!device.pad && out !== t && keymap.live && now.context === c && keymap.words(t) === t) return shown(t);
  if (out !== t || mayName(t)) {
    const s = controlsStamp();
    if (s !== seen || sources.size > 400) { sources.clear(); seen = s; }
    sources.set(out, t);
  }
  return out;
}

export const told = (s: string) => (now.live && s ? words(s) : s);

export function shown(s: string): string {
  return hasTokens(s) ? fill(s, here(), device.pad) : s;
}

interface Kept { node: Text; raw: string; shown: string; whole: boolean }
let kept: Kept[] = [];
const byNode = new WeakMap<Text, Kept>();

function prune(force = false) {
  kept = kept.filter((k) => {
    if (k.node.data === k.shown && (k.node.isConnected || (!force && k.node.parentNode))) return true;
    byNode.delete(k.node);
    return false;
  });
  if (force && kept.length > 300) for (const k of kept.splice(0, kept.length - 300)) byNode.delete(k.node);
}

function keep(node: Node | null | undefined, raw: string, out: string, whole: boolean) {
  if (!node || node.nodeType !== 3) return;
  const t = node as Text;
  let k = byNode.get(t);
  if (k) { k.raw = raw; k.shown = out; k.whole = whole; return; }
  byNode.set(t, (k = { node: t, raw, shown: out, whole }));
  kept.push(k);
  if (kept.length > 300) prune(true);
}

function track(node: Node | null | undefined, raw: string, out: string) {
  if (out !== raw) keep(node, raw, out, false);
  else if (sources.size) { const src = known(out); if (src !== undefined) keep(node, src, out, true); }
}

export function refresh() {
  prune();
  for (const k of kept) {
    const next = k.whole ? words(k.raw) : fill(k.raw, here(), device.pad);
    if (next !== k.shown) { k.shown = next; k.node.data = next; }
  }
}

const PROSE = /(?:^| )(?:gc-row-detail|gc-muted|gc-prose|gc-run-facts|gc-turn-say|gct-detail)(?: |$)/;
const prose = (tag: string, cls: string) => !cls.includes('gc-lead') && (tag === 'p' || (cls !== '' && PROSE.test(cls)));

const progress = (e: HTMLElement) => e.className === '' && e.parentElement?.className === 'gc-obj-meta';

export function node(s: string) {
  const v = shown(s), n = document.createTextNode(v);
  track(n, s, v);
  return n;
}

export const toldNode = (s: string) => node(words(s));

export function put(e: HTMLElement, s: string, tag?: string, cls = '') {
  let raw = s;
  if (s && (tag !== undefined ? prose(tag, cls) : typeof e.className === 'string' && (prose('', e.className) || progress(e)))) raw = words(s);
  const v = shown(raw);
  if (tag === undefined && e.textContent === v) return;
  e.textContent = v;
  if (v) track(e.firstChild, raw, v);
}

const card = (e: Element) => {
  const c = e.classList;
  return c.contains('gm-text') || c.contains('gm-note') || (e.tagName === 'SMALL' && !!e.parentElement?.classList.contains('gm-rank'));
};

function sweep(n: Node) {
  if (n.nodeType === 3) {
    const t = n as Text, raw = t.data;
    if (raw.length < 3) return;
    const host = t.parentElement;
    if (!host) return;
    if (raw.indexOf('{') >= 0 && hasTokens(raw)) {
      if (host.tagName === 'STYLE' || host.tagName === 'SCRIPT' || host.tagName === 'TEXTAREA') return;
      const out = fill(raw, here(), device.pad);
      if (host.tagName === 'KBD' && host.dataset.b === raw) host.dataset.b = out;
      t.data = out;
      keep(t, raw, out, false);
    } else if (card(host) && byNode.get(t)?.shown !== raw && !host.closest('[data-keys-done]')) {
      const src = sourceOf(raw) ?? raw;
      if (!mayName(src)) return;
      const out = words(src);
      if (out !== raw) t.data = out;
      keep(t, src, out, true);
    }
  } else if (n.nodeType === 1 && n.firstChild) {
    for (let c: Node | null = n.firstChild; c; c = c.nextSibling) sweep(c);
  }
}

export function watch(root: HTMLElement) {
  if (typeof MutationObserver === 'undefined' || !root) return;
  sweep(root);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') sweep(m.target);
      else for (let i = 0; i < m.addedNodes.length; i++) sweep(m.addedNodes[i]);
    }
  }).observe(root, { childList: true, subtree: true, characterData: true });
}
