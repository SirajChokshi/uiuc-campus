import { dist } from '../../../graph.ts';
import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import type { CallDef, Errand, Patient, XZ } from '../api.ts';
import { legTime, patientScore } from '../model.ts';
import { beside, locate, meadow, yawTo } from './ground.ts';
import { Live } from './live.ts';
import { STRANDED, type Stranded } from './tales.ts';
import { patientRole } from '../people.ts';

interface Data { name: string; tale: Stranded; at: XZ; go: XZ; fix: XZ; item: XZ | null; prop: XZ | null }

export const PATCH = 0.78, PATCH_BARE = 0.66, PATCH_TIME = 10;
export const ITEM_PAY = 0.04;

export const fetch: CallDef<Data> = {
  kind: 'fetch', slot: 'any', variants: STRANDED.map((t) => t.id),
  plan(c) {
    const got = locate(c, STRANDED, (v, loose) => {
      const at = meadow(c.roads, v, c.rng, loose, c.rough);
      if (!at) return null;
      const back = yawTo(at, v.stop.curb), side = c.rng() < 0.5 ? 1 : -1;
      const go = beside(c.roads, at, back + side * 1.4, 6.5);
      const fix = go && beside(c.roads, at, back - side * 1.4, 6.5, [at], [go], 8);
      return go && fix ? { at, go, fix, back, side } : null;
    });
    if (!got) return null;
    const { venue, tale, lay: { at, go, fix, back, side } } = got, name = c.name(patientRole(tale.id, venue.name, tale.outfit)), clinic = c.care[0].stop.center;
    const item = tale.item && !c.rough ? beside(c.roads, at, back - side * 3 + side * 0.6, 16, [at, go], [fix], 9) : null;
    const prop = tale.prop && !c.rough ? beside(c.roads, at, back + side * 2.2, 3.5, [at], [go, fix], 4.5) : null;
    return {
      kind: 'fetch', variant: tale.id, title: tale.title, venue, stop: venue.stop, icon: tale.icon,
      radio: tale.radio.replace('{n}', name).replace('{p}', venue.name),
      work: 10 + (2 * dist(at, venue.stop.lane)) / 4 + legTime(Math.min(c.drive(venue.stop.center, clinic), 600)), end: clinic,
      data: { name, tale, at, go, fix, item, prop },
    };
  },
  make(d) {
    const { name, tale, at, prop } = d.data, park = d.spec.stop.lane, live = new Live(d);
    let { go, fix, item } = d.data, vetted = !live.on;
    let p: Patient, stage: 'seek' | 'choose' | 'escort' | 'done' = 'seek';
    let jobs: Errand[] = [], lost: Errand | null = null, found = false, drain = 0, alone = 0, waved = false;
    const clear = () => { for (const j of jobs) j.cancel(); jobs = []; };
    const cost = () => (d.kits > 0 ? 'uses 1 kit' : 'no kit, rough job');

    const bring = () => {
      if (stage !== 'choose') return;
      stage = 'escort'; clear();
      d.chose('care', 'escort');
      p.tag = 'Following';
      p.actor?.stop();
      d.say(name, tale.go);
      d.sound('select', 0.6);
      d.tell(`${name} is coming along`, 'Lead them back to the ambulance', 'good');
      d.escort(p, tale.pace + 0.8);
    };
    const mend = () => {
      if (stage !== 'choose') return;
      stage = 'done'; clear(); lost?.cancel();
      d.chose('care', 'patch');
      const kit = d.kits > 0;
      if (kit) d.kits--;
      d.addTime(PATCH_TIME);
      d.sound('heal');
      d.release(p, patientScore(p.comfort, kit ? PATCH : PATCH_BARE), 'cheer');
      d.finish({ title: `${name} patched up`, note: `+${PATCH_TIME}s · ${kit ? '1 kit used' : 'patched without a kit'}`, bye: [name, tale.mended] });
    };
    const meet = () => {
      stage = 'choose';
      const here = p.p, back = yawTo(here, dist(d.me, here) > 0.5 ? d.me : d.car), side = d.rng() < 0.5 ? 1 : -1;
      const keep = item ? [item] : [], ok = (q: XZ) => dist(q, d.me) > 4 && live.open(here, q);
      const g = beside(d.roads, here, back + side * 1.5, 6.5, [here], keep, 5, ok), f = g && beside(d.roads, here, back - side * 1.5, 6.5, [here], [g, ...keep], 5, ok);
      if (g && f) { go = g; fix = f; }
      drain = p.drain; p.drain = drain * 0.3;
      d.soothe(p, 0.1);
      const a = p.actor;
      if (a) { a.play('idle'); a.face(d.me); a.act('wave'); }
      d.say(name, tale.hello);
      d.sound('checkpoint', 0.6);
      d.tell(`How to help ${name}?`, `Green: ride to care · Yellow: ${tale.patch.toLowerCase()} here`, 'info');
      jobs = [
        d.errand({ text: `Bring ${name} to the ambulance`, label: 'To the ambulance · best care', at: go, how: 'walk', park, radius: 2.4, dwell: 0.8, icon: 'cross', color: GOOD, priority: 0.5, enabled: () => d.free >= p.seats, run: bring }),
        d.errand({ text: `${tale.patch} here`, label: `${tale.patch} · quick, ${cost()}`, at: fix, how: 'walk', park, radius: 2.4, dwell: 1.5, icon: 'bolt', color: WARN, optional: true, suggest: () => d.free < p.seats, run: mend }),
      ];
      if (lost && !found && tale.item) { const ask = tale.item.ask; d.later(4, () => { if (!found && stage === 'choose') d.say(name, ask); }); }
    };

    const drop = () => {
      const it = tale.item;
      if (item && it) lost = d.errand({
        text: `Pick up ${name}’s ${it.name}`, label: `${it.name[0].toUpperCase()}${it.name.slice(1)} · bonus`, at: item, how: 'walk', park, radius: 2.5, icon: it.icon, color: COOL, optional: true,
        run: () => {
          found = true; d.slack = (d.slack ?? 0) + 10;
          d.chose('detour', 'item');
          p.bonus += 0.05; d.soothe(p, 0.1);
          d.sound('pickup', 0.7);
          d.award(ITEM_PAY, `Found the ${it.name}`, `${name} will be thrilled`);
          d.say(name, it.got);
          p.actor?.act('cheer_pump', 1.2);
        },
      });
    };

    return {
      start() {
        p = d.patient({ name, outfit: tale.outfit, at, pose: tale.pose, pickup: 'manual', tag: tale.tag, lines: { ride: tale.ride, thanks: tale.thanks } });
        if (prop && tale.prop) d.prop(tale.prop, prop, yawTo(prop, at));
        d.errand({ text: `Reach ${name} on foot`, label: name, at: () => p.p, how: 'walk', park, radius: 3.5, icon: tale.icon, run: meet });
        drop();
      },
      tick(dt) {
        if (p.state !== 'waiting') return;
        if (!vetted && dist(d.me, at) < 70) {
          vetted = true;
          if (item && !found && !live.open(at, item)) {
            lost?.cancel(); lost = null;
            item = beside(d.roads, at, yawTo(at, item), 14, [at], [go, fix], 6, (q) => live.open(at, q));
            drop();
          }
        }
        if (stage === 'seek' && !waved && !d.driving && dist(d.me, p.p) < 18 && p.actor && !p.actor.held) {
          waved = true;
          p.actor.act('wave');
        }
        if (stage === 'escort' && d.driving && dist(p.p, d.car) >= 60 && (alone += dt) > 6) d.board(p);
      },
      boarded() { stage = 'done'; lost?.cancel(); if (drain) p.drain = drain; },
      afoot: () => stage !== 'done' && !d.driving && dist(d.me, p.p) < 120,
      hint() {
        if (p.state !== 'waiting') return '';
        const extra = lost && !found && tale.item ? ` · Blue: ${tale.item.name}` : '';
        if (stage === 'escort') return d.driving ? '' : `Lead ${name} back to the ambulance${extra}`;
        if (stage === 'choose') return d.driving ? `Get out [F] and go back to ${name}` : `Green: ride for best care · Yellow: quick fix, ${cost()}${extra}`;
        if (!d.driving) return `Walk over to ${name}${extra}`;
        return '';
      },
      advise(bold) {
        if (p.state !== 'waiting') return null;
        if (d.driving || stage === 'seek' || dist(d.me, p.p) > 100) return null;
        if (bold) return stage !== 'choose' ? null : dist(d.me, fix) < 1.4 ? { wait: true } : { walk: fix };
        return item && lost && !found ? { walk: item } : null;
      },
    };
  },
};
