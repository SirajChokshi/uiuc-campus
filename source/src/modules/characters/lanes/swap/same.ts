import type { Member } from '../../roster.ts';

const built = new WeakMap<Member, { model: unknown; kit: unknown }>();
export function madeAs(m: Member) { if (m.id) built.set(m, { model: m.id.form.model, kit: m.id.form.kit }); }

export function drifted(m: Member) {
  const i = m.id;
  if (!i) return false;
  const f = i.form;
  if (f.model === m.model && f.kit === m.kit) return false;
  if (m.open || m.awaited || i.waits) return false;
  const b = built.get(m);
  if (!b || (b.model === f.model && b.kit === f.kit)) return false;
  return f.model !== m.model || (!!f.model?.kit && f.kit !== m.kit);
}
