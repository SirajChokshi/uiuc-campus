import type { AppHost, Page, PageSpec, PhoneApp, PhoneService } from '../phone-os/api.ts';

const wrapped = new WeakMap<PhoneApp, { want: boolean }>();

export function visitPhoto(phone: Pick<PhoneService, 'app' | 'open' | 'current'>, id: string): boolean {
  const def = phone.app('photos');
  if (!def) return false;
  let link = wrapped.get(def);
  if (!link && def.root) {
    const l = (link = { want: false }), root = def.root;
    def.root = (host) => {
      if (!l.want) return root.call(def, host);
      l.want = false;
      return lead(host, () => root.call(def, host), () => { if (phone.current === def.id) phone.open('camera'); });
    };
    wrapped.set(def, l);
  }
  if (link) link.want = true;
  try { return phone.open('photos', { photo: id }); } finally { if (link) link.want = false; }
}

function lead(host: AppHost, make: () => PageSpec, home: () => void): PageSpec {
  const push = host.push;
  let first = true;
  host.push = (spec: PageSpec) => {
    if (!first) return push.call(host, spec);
    first = false;
    host.push = push;
    let page: Page | undefined;
    const hook = (p: Page) => { if (!page) { page = p; p.close = home; } };
    const made = push.call(host, {
      ...spec,
      build: (p) => { hook(p); return spec.build(p); },
      onShow: (p) => { hook(p); spec.onShow?.(p); },
      onBack: (p) => { if (spec.onBack?.(p)) return true; home(); return true; },
    });
    hook(made);
    return made;
  };
  try { return make(); } finally { first = false; host.push = push; }
}
