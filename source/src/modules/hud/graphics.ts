import { CAP, heldNote } from '../../core/hillclimb/gpuloss/glrecover-fallback.ts';
import { QUALITIES, storeQuality } from '../../core/quality.ts';
import type { Quality } from '../../core/types.ts';
import { keepPeaceful } from '../../core/peaceful.ts';
import type { App } from './app.ts';
import { button, h, text, type Nav } from './dom.ts';
import { pretty } from './util.ts';

type Pick = Quality | 'auto';
interface How { persist: boolean; canSave: boolean; title: boolean }

function apply(app: App, pick: Pick, how: How) {
  const st = app.ctx.state, u = new URL(location.href);
  try { st.save(); } catch {   }
  if (how.persist) storeQuality(pick === 'auto' ? undefined : pick);
  if (pick === 'auto' || how.persist) u.searchParams.delete('q'); else u.searchParams.set('q', pick);
  u.searchParams.delete('at');
  const to = st.position;
  if (!how.canSave && to) u.searchParams.set('at', [to.x, to.z, to.yaw, ...(to.y === undefined ? [] : [to.y])].join(','));
  location.href = keepPeaceful(u.href);
}

export function graphicsPicker(app: App, nav: Nav, how: How) {
  const { quality, autoQuality } = app.ctx.config, all: Pick[] = ['auto', ...QUALITIES];
  const now: Pick = autoQuality ? 'auto' : quality;
  let at = Math.max(0, all.indexOf(now)), busy = false;
  const label = now === 'auto' ? `Auto (${pretty(quality)})` : pretty(quality);
  const keeps = how.title ? 'Reloads the game.' : !how.canSave ? 'Reloads the game where you stand. Progress is not kept in this session.'
    : app.ctx.services.activities?.objective && !app.ctx.state.flags['activities.intro.resume'] ? 'Reloads here and ends this activity. Progress is kept.' : 'Reloads the game. Progress and position are kept.';
  const held = (pick?: Pick) => heldNote(pretty(CAP), pick);
  const idle = held() || `Pick a level to apply it. ${keeps}`;
  const note = text('span', 'gc-gfx-note', idle);
  const choose = (i: number) => {
    if (busy || all[i] === now) return;
    busy = true; at = i; paint();
    el.classList.add('busy');
    note.textContent = `Applying ${pretty(all[i])}…`;
    setTimeout(() => apply(app, all[i], how), 60);
  };
  const opts = all.map((q, i) => {
    const b = button('gc-gfx-opt', () => choose(i), pretty(q));
    b.classList.toggle('on', q === now);
    b.setAttribute('aria-pressed', String(q === now));
    return b;
  });
  const el = h('div', 'gc-gfx static', h('span', 'gc-gfx-head', 'Graphics: ', text('b', '', label)), h('span', 'gc-gfx-opts', ...opts), note);
  const paint = () => { opts.forEach((b, i) => b.classList.toggle('cur', i === at && all[i] !== now)); };
  nav.add(el, () => choose(at), { adjust: (d) => {
    if (busy) return;
    at = Math.max(0, Math.min(all.length - 1, at + d));
    note.textContent = all[at] === now ? idle : `Confirm to apply ${pretty(all[at])}. ${held(all[at]) || keeps}`;
    paint(); app.sound('hover');
  } });
  paint();
}
