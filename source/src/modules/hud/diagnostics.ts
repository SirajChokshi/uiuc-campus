import { blackbox } from '../../core/blackbox/index.ts';
import type { Snapshot } from '../../core/blackbox/record.ts';
import { describe, headline, span } from '../../core/blackbox/summary.ts';
import { h, row, text, type Nav } from './dom.ts';

export function diagnosticsEntry(n: Nav, open: () => void) {
  const b = blackbox();
  if (!b) return;
  const count = b.incidents().length;
  const el = row('Diagnostics', undefined, undefined, text('span', 'gc-diag-count', count ? `${count} recorded` : ''));
  el.classList.add('gc-diag-entry');
  n.add(el, open);
}

async function copy(s: string) {
  try { await navigator.clipboard.writeText(s); return true; } catch {   }
  const t = h('textarea');
  t.value = s; t.style.cssText = 'position:fixed;opacity:0';
  document.body.append(t); t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {   }
  t.remove();
  return ok;
}

function card(title: string, sub: string, s: Snapshot) {
  return h('section', 'gc-diag-card', h('div', 'gc-diag-head', text('b', '', title), text('span', 'gc-muted', sub)),
    h('dl', '', ...describe(s).flatMap(([k, v]) => [text('dt', 'gc-muted', k), text('dd', '', v)])));
}

export function diagnosticsPage(n: Nav) {
  const b = blackbox();
  if (!b) return;
  const list = b.incidents(), now = b.current();
  const el = row('Copy', 'Copies these records as text');
  const label = el.querySelector('.gc-row-label')!;
  n.add(el, () => {
    void copy(JSON.stringify({ incidents: list, current: now }, null, 1)).then((ok) => {
      label.textContent = ok ? 'Copied' : 'Copy failed';
      setTimeout(() => (label.textContent = 'Copy'), 2000);
    });
  });
  n.note(text('p', 'gc-muted gc-lead', list.length ? 'Freezes and crashes recorded in this browser, newest first.' : 'No freezes or crashes have been recorded in this browser.'));
  for (const i of list) n.note(card(headline(i), new Date(i.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), i));
  n.note(text('div', 'gc-group', 'This session'));
  n.note(card(`Running for ${span(now.sessionS)}`, '', now));
}
