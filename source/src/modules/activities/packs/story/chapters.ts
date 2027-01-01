import { expectOn } from '../../play-world/story/plan.ts';
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { rework } from '../../play-remix/wake/index.ts';
import { dist, type Path } from '../../graph.ts';
import { centreFor, curtain, handOver, lastPlace, saveTable, type Setpiece } from '../../nstory/curtain.ts';
import { ownerOut } from '../../nfollow/wheel.ts';
import { wheelSide } from '../../entry-cast/owner.ts';
import { kit } from '../../plan.ts';
import { convoy, drive, driveRate, enterCar, follow, footRate, gather, go, leader, meet, pause, regroup, retire, skippable, stageLeader, talk, type Common } from './beats.ts';
import { about } from '../../play-story/people.ts';
import { CHIP_CAR, extra, type Line } from './cast.ts';
import { detour, kerbside, onward, scenic, via, type Base, type Chapter, type Place, type World } from './chapter.ts';
import { pos } from './driver.ts';
import { gatherShot, gathering, waitingSpot, type Gathering } from './framing.ts';
import { anim } from './hooks.ts';
import type { Mischief } from './mayhem.ts';
import type { Person } from './person.ts';
import { footPar } from './pacing.ts';
import { stakeTable } from '../../nstory/claim.ts';
import { checkpoint } from './resume.ts';
import { lob, spill } from './spill.ts';
import type { Stop } from './atlas.ts';
import type { Char, Stage } from './stage.ts';

const greeter = (st: Stage, to: Stop) => st.s.sites.open(waitingSpot(to, [to.dx, to.dz], 9, 1, 3.4), 14, 1);

const pick = <T>(retry: boolean, first: T, again: T) => (retry ? again : first);
const recall = (st: Stage, lines: Line[]): Line[] => { const l = lines[st.recall('joined') - 1]; return l ? [l] : []; };

function huddle(st: Stage, people: Char[], around?: XZ, piece?: Setpiece) {
  const [fx, fz] = yawForward(st.P.cameraYaw), me = st.here, v = around ? null : st.s.car;
  const cheer = (i: number) => anim(st.ctx, ['cheer_jump', 'cheer_pump', 'clap'][i % 3], 'cheer');
  let mid: XZ, spare: XZ, crew: Person[] = [], g: Gathering | undefined;
  const staged = !v && piece ? curtain(st, people, piece, cheer) : null;
  if (staged) mid = spare = staged.mid;
  else if (v) {
    const host = people.map((w) => st.get(w)).find((p) => p?.visible); g = gathering(st, v, people.length, host?.at);
    mid = g.mid; spare = g.back;
    const shown = gatherShot(st, g), look = shown ? g.eye : pos(v);
    if (!shown) st.frame(mid, 6, 5);
    const left = [...g.spots], rides = (w: Char) => (st.get(w)?.seat ? 1 : 0);
    const order = [...people].sort((a, b) => rides(a) - rides(b));
    st.unload();
    crew = order.map((w, i) => {
      const p = st.get(w), from = p?.at ?? mid, q = left.reduce((m, o) => (dist(o, from) < dist(m, from) ? o : m));
      left.splice(left.indexOf(q), 1);
      if (!p) return st.enter(w, q, cheer(i), look);
      st.send(p, q, cheer(i), look, Math.min(8, Math.max(4.5, dist(p.at, q) / 2.5)), true);
      return p;
    });
  } else {
    const ahead: XZ = [me[0] + fx * 4, me[1] + fz * 4];
    mid = spare = around ?? (st.s.sites.solidAt(...ahead) ? st.s.sites.open(ahead, 10, 1) : ahead);
    st.unload();
    people.forEach((w, i) => {
      const o = (i - (people.length - 1) / 2) * 1.6, f = around ? 2.5 - Math.abs(o) * 0.3 : 0, q: XZ = [mid[0] - fz * o + fx * f, mid[1] + fx * o + fz * f];
      const p = st.get(w);
      if (p) st.send(p, q, cheer(i), me, 6.5); else st.enter(w, q, cheer(i), me);
    });
    st.frame(mid, 3);
  }
  st.feel(0.35); if (v) st.accent(0.6);
  st.burst(mid, 90); st.sound('cheer', 0.7);
  st.after(2.2, () => st.burst(mid, 70));
  return { spare, g, ready: staged?.ready ?? (() => crew.every((p) => p.mode === 'stand')) };
}

const coda = (c: Common & { at: XZ; people: Char[]; around?: XZ;   skip?: boolean;   gathered?(st: Stage, spare: XZ, g?: Gathering): void;   piece?(st: Stage): Setpiece }) => {
  let t = 0, braking = 0, h: ReturnType<typeof huddle> | null = null;
  const begin = (st: Stage) => {
    h = huddle(st, c.people, c.around, c.piece?.(st));
    st.carry(c.lines);
    c.gathered?.(st, h.spare, h.g);
    if (c.skip) skippable(st);
  };
  return expectOn(pause({ ...c, lines: undefined, enter: (st) => { t = braking = 0; h = null; c.enter?.(st); if (!st.s.car || c.around) begin(st); }, tick: (st, dt) => {
    const v = st.s.car;
    if (v) st.brake(v, dt);
    if (!h) { braking += dt; if (!v || Math.abs(v.speed) < 0.6 || braking > 3.5) begin(st); return false; }
    t += dt;
    if (c.skip && st.busy) st.goal = { mode: 'talk', at: st.here };
    return t > 2.5 && !st.busy && (h.ready() || t > 9);
  } }), { uses: c.people, learn: (st) => { const p = c.piece?.(st); return p?.prop && !p.placed && p.facing === undefined ? [{ kind: p.prop, at: centreFor(st.s.sites, p.at) }] : []; } });
};

export const PLACES: Place[] = [
  { where: ['Illini Union'], fallback: 1 },
  { where: ['Business Instructional Facility'], fallback: 2 },
  { where: ['Sherman Hall', 'Presby Hall'], fallback: 3 },
  { where: ['Grainger Engineering Library', 'Townsend Hall'], fallback: 4 },
  { where: ['Armory', 'Main Library'], fallback: 5 },
];

const FIRST = ['Evans Hall', 'Wardall Hall', 'Busey Hall'], SECOND = ['Coble Hall', 'Psychology Building', 'Taft Hall', 'Siebel Center for Design', 'Krannert Art Museum', 'Mumford Hall'], LAST = ['Sherman Hall', 'Illini Tower', 'Krannert Center for the Performing Arts'];
const stashOf = (w: World, base: Base) => w.A.downTheBlock(base.stop, base.host);
const second = (w: World, base: Base, next: Base) => onward(w, kerbside(w, stashOf(w, base), base.stop), next, 550, SECOND);
const tour = (w: World, base: Base, next: Base) => scenic(w, base.stop, 850, 'tour3', next.stop, ['Spurlock Museum', 'Illini Union']);
const fourth = (w: World, base: Base) => { const cafe = w.A.shop(base.host, 90, ['coffee']); return { cafe, kerb: kerbside(w, cafe.at, base.stop) }; };
export function otherRoutes(w: World): Path[] {
  const b = w.bases;
  if (!b) return [];
  return [...via(w, b[0].stop, b[1], 800, FIRST), ...second(w, b[1], b[2]), tour(w, b[2], b[3]), ...via(w, b[4].stop, b[0], 600, LAST)].map((l) => l.path);
}

const FUND = 'fund', TIRES = 1, PARTY = 2;

export const CHAPTERS: Chapter[] = [
  {
    id: 'story-1', host: 'junie', title: 'Member Number Five',
    about: 'The Lost & Found Club needs one more member by tomorrow, and Junie has spotted you. Round up the crew in Gerald, the club hatchback.',
    invite: 'You look extremely available. Come find the pink car!',
    ...PLACES[0], secs: 200,
    script(w, base, next, retry) {
      const { A, fair } = w;
      const [out, last] = via(w, base.stop, next, 800, FIRST), home = A.finish(last);
      const host = base.host;
      const booth = A.beside(host, 3, kit.yawTo(base.at, host) + 1);
      const reply = {
        ask: 'Junie: Want to join?', key: 'joined', options: [
          { label: 'Sure, I’ll join.', reply: ['Junie: Wonderful. You’re now Vice President of Enthusiasm.'] },
          { label: 'Is there free food?', reply: ['Junie: One granola bar. We share. I’ll put you down as a yes.'] },
          { label: 'What does the club do?', reply: ['Junie: We find things. Today we found you. Sign here!'] },
        ],
      };
      const stunts: Mischief = {
        close: ['Junie: I could read that bumper sticker!'], curb: ['Junie: A shortcut! Technically that’s landscaping.'],
        slide: ['Junie: Who taught you that? Can they join too?'], air: [about('Gerald', 'Junie: Gerald’s flying! {He} wasn’t built for feelings!')],
      };
      return {
        timeout: 'Chip took your table',
        traffic: 0.4,
        setup(st) {
          st.prop('banner', booth, kit.yawTo(booth, base.at));
          st.cast('junie', host, 'wave');
          st.lend(out.from);
          st.reactWith({
            crash: ['Junie: Gerald felt that.', 'Junie: That dent was mostly there already.', 'Junie: I would like to formally object.'],
            fast: [about('Gerald', 'Junie: Gerald has never gone this fast. {He} sounds emotional.')],
          });
        },
        steps: [
          meet({ who: 'junie', at: host, text: 'See what Junie wants', call: 'Hi! Yes, you!' }),
          talk({
            at: host, with: ['junie'], text: 'Get recruited by Junie',
            lines: pick(retry, [`Junie: The Lost & Found Club needs five members for ${fair}.`, 'Junie: We have four. Number five graduated. Nobody noticed until today.'], ['Junie: Back again? Love the commitment.']),
            choice: retry ? undefined : reply,
          }),
          gather({
            text: 'Catch the runaway flyers', spots: A.loop(out.from, host), prop: 'flyer', from: booth, sound: 'paper', labels: ['Club flyer', 'Club flyer', 'Club flyer'], icon: 'delivery',
            gusty: { which: [1], toward: out.from.curb, size: 1.4, line: 'Junie: After it! That one’s got our good font!' },
            enter(st) { st.sound('gust', 1.2); st.get('junie')?.gesture(anim(st.ctx, 'shrug', 'interact'), 1.2); st.after(1.2, () => { st.follow('junie'); }); },
            lines: ['Junie: The sign-up forms! All three of them!'],
            each: ['Junie: One! You’re a natural!', 'Junie: Two! This is the most this club has ever done.', 'Junie: All three! Now for the actual members.'],
          }),
          enterCar({ at: out.from.lane, text: 'Hop into Gerald (F)', riders: ['junie'], lines: ['Junie: Meet Gerald. You drive, I navigate with vibes.'] }),
          drive({
            to: out.to, pickup: ['arlo'], text: `Grab Arlo at ${out.to.name}`, stunts,
            way: { title: 'Lost property', label: 'Haul', cues: ['grab', 'grab', 'honk'], prop: 'parcel', icon: 'delivery', yays: { grab: 'Found it!', honk: 'Hello!' },
              hint: { grab: 'Grab the lost stuff!' },
              intro: { grab: 'Junie: Lost parcels by the road! Swerve close and I’ll scoop them up.', honk: 'Junie: That person knows Gerald. Give them a honk!' },
              praise: { grab: ['Junie: Another mystery solved. Or created. We’ll check.', 'Junie: A whole box of left mittens. Someone, somewhere.'], honk: ['Junie: That’s our entire fan club!'] },
              miss: ['Junie: We’ll call that one a long-term project.'],
              cheers: ['Nice car, Gerald!', 'Did you ever find my scarf?', 'Gerald’s still running?!'] },
            lines: ['Junie: Next stop, Arlo our treasurer!'],
            calls: [
              [0.2, ['Junie: Fun fact: Gerald was free. Free is our whole budget.']],
              [0.45, ['Junie: We once found a tuba. No owner, so now we own a tuba.']],
              [0.7, ['Text from Arlo: I see no pink car. I have been standing here for 11 minutes.']],
            ],
            then: ['Arlo: Our budget is forty dollars. Was forty. Flyers cost twelve.'],
          }),
          checkpoint({ car: home.from, crew: ['junie', 'arlo'] }, drive({
            to: home.to, rush: true, par: driveRate(home), text: 'Beat Chip to your table',
            stunts: { curb: ['Arlo: Is this a road? Spiritually, is this a road?'], close: ['Arlo: I aged one fiscal quarter.'], slide: ['Junie: Gerald’s showing off for Arlo!'], air: ['Arlo: That jump was not in the budget!'] },
            way: { title: 'Buying time', label: 'Chaos', cues: ['smash', 'honk', 'smash'], prop: 'parcel', bonus: 2, yays: { smash: 'Squashed!', honk: 'Stalled!' },
              hint: { smash: 'Flatten cardboard Chip!' },
              intro: { smash: 'Junie: Cardboard Chips! Flatten every last one!', honk: 'Text from Bea: My drama friends are out there. Honk and they’ll go stall Chip!' },
              praise: { smash: ['Arlo: I itemized that as community service.', 'Text from Chip: Whoever is hitting my cutouts, please network respectfully.'], honk: [about('Chip', 'Junie: Go do a monologue at {him}!')] },
              miss: ['Arlo: That’s fine. I didn’t budget those seconds anyway.'],
              cheers: ['I’ll bore Chip to tears!', 'On my way to overact!', about('Chip', 'Chip won’t know what hit {him}!')] },
            enter(st) { st.reactWith({ crash: ['Arlo: That will cost about nine dollars.', 'Arlo: My calculator and I disagree with that turn.'], fast: ['Arlo: This is faster than I budgeted for.'] }); stakeTable(st, home.to); },
            lines: [about('Chip', 'Arlo: Chip’s grabbing our table for {his} Networking Network!')],
            calls: [[0.45, ['Arlo: Worst case, the club meets in my dorm. Someone sits in the closet.']]],
          })),
          saveTable(home.to),
        ],
        finale: ['Junie: Welcome to the club. It’s official. Mostly official.'], lore: /^Quad Day$/i,
      };
    },
  },
  {
    ...PLACES[1], id: 'story-2', host: 'arlo', title: 'Returns Department', secs: 220,
    about: about('Arlo', 'Arlo has a backlog of lost property. Follow {him} to the stash, lend a hand, and get a very fragile club mascot across campus in one piece.'),
    invite: 'I need help with inventory. Please bring two hands.',
    script(w, base, next, retry) {
      const { A } = w;
      const stash = stashOf(w, base);
      const [out, home] = second(w, base, next);
      const ahead = kit.yawTo(base.host, stash);
      const bits = [A.beside(stash, 11, ahead), A.sites.nearby(stash, 16, 20, ahead - 2.2)];
      const kofi = extra('Kofi', 3118), ines = extra('Ines', 9127);
      let guitar: ReturnType<Stage['prop']> | undefined;
      const shelf = A.beside(A.along(home.to, 30, 8), 10, kit.yawTo(home.to.center, home.to.curb));
      return {
        timeout: 'The glue set without Sir Acorn',
        lore: /^Dump & Run$/i,
        setup(st) {
          st.cast('arlo', base.host, 'phone');
          st.prop('box', A.beside(base.host, 1.6, 2));
          st.lend(out.from);
          st.cast(ines, A.beside(stash, 3));
          guitar = st.prop('guitar', A.beside(stash, 2, 1)); st.prop('boxes', A.beside(stash, 2.6, 4));
          st.reactWith({ fast: ['Arlo: Gerald’s top speed is lower than I hoped and higher than I’d like.'] });
        },
        steps: [
          meet({ who: 'arlo', at: base.host, text: 'Clock in with Arlo', call: 'Punctual. Noted.' }),
          talk({ at: base.host, with: ['arlo'], text: 'Get your orders from Arlo',
            enter: (st) => { if (!retry) st.carry(recall(st, ['Arlo: Ah, the Vice President of Enthusiasm.', 'Arlo: Before you ask, there is no food.', 'Arlo: You asked what we do. Today you find out.'])); },
            lines: pick(retry, ['Arlo: Returns day! Sir Acorn, our papier-mâché mascot, needs a gentle lift.'], ['Arlo: Same inventory. Fewer speeches.']) }),
          follow({ who: 'arlo', pace: 5.6, from: base.host, to: stash, text: 'Follow Arlo to the stash', waitLine: 'This way!',
            stops: [[0.1, ['Arlo: Where’s my pen? …Behind my ear. As always.'], 0]] }),
          gather({ enter: (st) => { st.follow('arlo'); }, text: 'Find Sir Acorn’s missing bits', spots: bits, prop: 'acorn', labels: ['Sir Acorn’s cap', 'Sir Acorn’s hand'], named: true, sound: 'impact_wood',
            gusty: { which: [1, 0], toward: stash, line: 'Arlo: Squirrels! Or wind. I’d rather blame squirrels.' },
            lines: [about('Sir Acorn', 'Arlo: {His} cap and one hand escaped. Don’t ask how.')],
            each: [about('Sir Acorn', 'Arlo: That’s {his} cap. Handle with reverence.'), about('Sir Acorn', 'Arlo: That’s {his} hand. {He} waves again.')] }),
          go({ to: ines, at: stash, act: about('Ines', 'Give Ines {his} guitar'), text: 'Return Ines’s guitar', radius: 4.5,
            done: (st) => handOver(st, guitar, ines, 'quad_strum'), then: ['Ines: My guitar! I’d been humming my solo. For a week.'] }),
          talk({ at: stash, with: ['arlo'], text: 'Break the tie on the budget',
            lines: [`Arlo: We have $28 left for ${w.fair}. Junie wants tires. Bea wants balloons.`],
            choice: { ask: 'Arlo: You break the tie. Where does the $28 go?', key: FUND, options: [
              { label: 'Better tires for Gerald.', detail: `Extra time on the clock at ${w.fair}`, reply: ['Arlo: Sensible. Plus a racing flag, for morale.'] },
              { label: 'A grander table.', detail: `A balloon arch and tips at ${w.fair}`, reply: ['Arlo: Balloons. So many balloons. Bea will weep.'] },
            ] } }),
          enterCar({ at: out.from.lane, text: 'Load up Gerald and get in', riders: ['arlo'], done: (st) => st.load('rider'), lines: [about('Kofi', 'Arlo: Kofi needs {his} umbrella. Fourth time this year.')] }),
          drive({ to: out.to, handoff: kofi, text: about('Kofi', 'Get Kofi {his} umbrella. Again.'),
            way: { title: 'Loose pieces', label: 'Repairs', cues: ['grab', 'honk'], prop: 'acorn', every: 130, yays: { grab: 'Spare part!', honk: 'Adored!' },
              hint: { grab: 'Grab a spare acorn!' },
              intro: { grab: 'Arlo: Spare acorns! Grab them as we pass.', honk: 'Arlo: Honk. Sir Acorn has fans. One fan, at least.' },
              praise: { grab: ['Arlo: Premium oak. Locally sourced. From a tree.'], honk: ['Arlo: Sir Acorn accepts no autographs.'] },
              cheers: ['Sir Acorn forever!', 'Best nut on campus!'] },
            then: ['Kofi: Again?! Is my fifth rescue free?'] }),
          checkpoint({ car: home.from, crew: ['arlo'], gone: [ines], load: 'rider' }, drive({ to: home.to, way: { title: 'Sir Acorn', label: 'Taken gently', cues: ['easy', 'grab', 'easy'], prop: 'acorn', limit: 13, every: 120,
            hint: { grab: 'Grab one more spare, gently' },
            praise: { easy: ['Arlo: Smooth. Like a balanced spreadsheet.'], grab: ['Arlo: One more. We’ll have two Sir Acorns at this rate.'] },
            intro: { easy: 'Arlo: Glue’s still wet. Ease off over the bumps.', grab: 'Arlo: Another spare acorn. Gently does it.' } }, text: 'Get Sir Acorn to Bea in one piece',
            fragile: { label: 'Sir Acorn', fail: 'Sir Acorn is confetti now', hits: ['Arlo: That was a crack. An acorn crack.', 'Arlo: Sir Acorn has seen things.', about('Sir Acorn', 'Arlo: I am holding {him} together with belief.')] },
            lines: [`Arlo: Now ${home.to.name}. Drive like there’s soup on the roof.`],
            enter: (st) => { st.enter('bea', shelf, 'wave'); },
            calls: [[0.4, [about('Sir Acorn', 'Arlo: {He} took a week. My homework took an hour. Don’t tell.')]]],
            then: ['Arlo: We made it. Mostly.'] })),
          go({ to: 'bea', at: shelf, par: footRate(dist(home.to.lane, shelf), 1), text: 'Rush Sir Acorn to Bea', icon: 'dash', enter: (st) => st.load(null), lines: ['Arlo: The glue is setting crooked! Run!'], with: ['arlo'] }),
          coda({ text: 'Save Sir Acorn', at: shelf, people: ['arlo', 'bea'], piece: () => ({ at: shelf, prop: 'trophy' }), lines: [about('Sir Acorn', 'Bea: Quick, the varnish! Nobody breathe on {him}.')],
            gathered: (st) => { st.sound('spray', 0.5); const k: number = st.s.data.intact ?? 80; if (k >= 95) st.carry(['Arlo: Not a scratch. I’m framing the receipt.']); else if (k < 60) st.carry(['Bea: Dented? Darling, that’s character.']); } }),
        ],
        finale: [about('Sir Acorn', 'Bea: {He}’s perfect. Slightly lopsided. Like all great stars.')],
      };
    },
  },
  {
    ...PLACES[2], id: 'story-3', host: 'bea', title: 'Operation Brunch', secs: 210,
    about: about('Chip', 'Rival club president Chip has invited Bea and you on a tour of campus. Keep a polite distance behind {his} spotless SUV and find out what makes {his} club tick.'),
    invite: 'Chip invited us to a mystery outing. I need backup. Bring charm.',
    script(w, base, next, retry) {
      const { A } = w;
      const leg = tour(w, base, next);
      const path = A.lanePath(leg.path), lead = 35;
      const snack = A.stroll(leg.to.curb, 80, ['John Bardeen Engineering Quadrangle']);
      const stand = A.beside(snack.at, 4);
      const cards = A.offAndOn(leg.to.curb, stand), spot = A.beside(stand, 2);
      let muffins: ReturnType<Stage['prop']> | undefined;
      const brunch = A.beside(stand, 2.5, kit.yawTo(stand, cards[2]) - 1.6);
      const waits = (st: Stage) => st.cast('chip', spot, 'wave', cards[2]);
      return {
        timeout: 'Chip ran out of parking',
        traffic: 0.25,
        lore: /Campustown and Green Street/i,
        setup(st) {
          st.cast('bea', base.host, 'talk');
          st.lend(leg.from);
          stageLeader(st, path, CHIP_CAR, lead);
          st.reactWith({ crash: ['Bea: Very avant-garde parking.'] });
        },
        steps: [
          meet({ who: 'bea', at: base.host, text: 'Rendezvous with Bea', call: 'Psst. Act relaxed.' }),
          talk({ at: base.host, with: ['bea'], text: 'Join Bea’s brunch scheme',
            lines: pick(retry, ['Bea: Chip invited us on a “synergy drive.” I said yes before thinking.'], ['Bea: Take two. Same drive, more synergy.']),
            then: [about('Chip', 'Bea: {His} club has 200 members. We’re here to learn how.')] }),
          enterCar({ at: leg.from.lane, text: 'Take Gerald undercover', riders: ['bea'], lines: [about('Chip', 'Bea: {Hers} is the spotless white SUV. Ours is… pink.')] }),
          convoy({ path, ride: CHIP_CAR, who: 'Chip', lead, speed: 15, near: 13, reach: 65, text: 'Tail Chip. Casually.',
            lines: ['Bea: Operation Brunch begins. Stay close, but not eager. Gerald has dignity.'],
            close: about('Chip', 'Bea: Too eager! Give {him} some mystery!'), far: about('Chip', 'Bea: {He}’s leaving us behind! Hurry. Casually.'),
            lost: 'You lost Chip’s tour',
            tricks: { surge: 'Text from Chip: Watch this acceleration! Keep up!', crawl: 'Text from Chip: Slowing down so you can admire my SUV.',
              reply: { ask: 'Text from Chip: Honk back if you’re feeling aligned!', yes: 'Text from Chip: Incredible alignment. Adding you to my newsletter.', no: 'Bea: A silent treatment. Very chic.' },
              swag: { title: 'Swag caught', label: 'Swag', cues: ['grab'], prop: 'bag', icon: 'bag', hint: { grab: 'Snag Chip’s swag!' }, intro: { grab: 'Bea: Promo swag out the window! Grab it. For research.' },
                say: ['Bea: Branded socks. These are good socks.', 'Bea: A stress ball shaped like Chip.', 'Text from Chip: Merchandise is love, team!'], miss: ['Bea: Let it go. We have standards. Low ones.'] } },
            calls: [[0.1, ['Bea: I played an ambassador once. Fired in act one. Boldly.']],
              [0.55, [about('Chip', 'Bea: What if {he} has a bounce house? Nobody beats a bounce house.')]],
              [0.8, ['Text from Chip: Great convoy energy so far, team!']]],
            then: ['Bea: We’re here. Look impressive.'] }),
          regroup({ who: 'chip', with: ['bea'], at: leg.to.curb, text: 'Go schmooze with Chip' }),
          talk({ at: leg.to.curb, with: ['chip', 'bea'], text: 'Schmooze with Chip',
            lines: pick(retry, ['Chip: You kept up! Nobody ever finishes my tours.', 'Chip: Also the wind took my business cards. My whole brand!'], ['Chip: The wind took my cards. Again.']),
            choice: { ask: 'Chip: Could you… help me find them?', key: 'chip', options: [
              { label: 'Sure. Finding things is our job.', reply: ['Chip: Oh. Thanks. Usually people just want my lunch.'] },
              { label: 'Say “please” first.', reply: ['Chip: Please. There. I networked.'] },
            ] } }),
          gather({ text: 'Round up Chip’s business cards', spots: cards, prop: 'cards', sound: 'paper', labels: ['Business cards', 'Business cards', 'Business cards'],
            gusty: { which: [1], size: 1.3, line: about('Chip', 'Bea: Even {his} cards are trying to network.') },
            lines: ['Chip: I’ll get the muffins. The cards are embossed!'],
            enter: (st) => {
              st.follow('bea'); const p = st.get('chip');
              p?.walk(st.walkRoute(p.at, spot), 8, () => p.stand('wave', cards[2]));
              const hop = () => { if (st.get('chip') !== p || !p || p.mode !== 'walk' || st.d(spot) < 30) return; if (st.sees(p.at, 200)) st.after(1, hop); else st.exit('chip'); };
              st.after(1, hop);
            },
            each: ['Bea: “Chip. Future CEO.” Humble.', about('Chip', 'Bea: {His} title is “Chief Handshake Officer.”'), about('Chip', 'Bea: Last stack. {He} has a headshot on the back.')] }),
          checkpoint({ at: A.beside(cards[2], 4), crew: ['bea'], setup: (st) => { const d = leader(st); if (d) st.dismiss(d); waits(st); } }, go({ to: 'chip', at: stand, act: about('Chip', 'Give Chip {his} cards'), text: snack.id === 'stroll' ? about('Chip', 'Rush Chip {his} cards') : `Rush to Chip at ${/Quad$/.test(snack.name) ? 'the ' : ''}${snack.name}`, par: footPar(A.walk(cards[2], stand).length + 2, 2), start: 2, icon: 'dash', radius: 4,
            lines: ['Text from Chip: Sprinted ahead. Like a leader. Hurry, my parking’s almost up!'],
            enter: (st) => { muffins = st.prop('muffins', brunch, kit.yawTo(brunch, cards[2])); const p = st.get('chip'), q = st.beside(stand, 0, 1.8); if (p && dist(p.at, q) > 8) { if (!st.sees(q) && !st.sees(p.at)) p.place(q); else p.walk(st.walkRoute(p.at, q), 8); } }, with: ['bea'] })),
          talk({ at: stand, with: ['chip', 'bea'], text: 'Learn Chip’s big secret',
            lines: ['Chip: Honestly? My two hundred members only came for the muffins.', 'Bea: We had four. And they all came back.'] }),
          coda({ text: 'Celebrate brunch', at: stand, people: ['bea', 'chip'], piece: () => ({ at: brunch, placed: muffins, prop: muffins ? undefined : 'muffins' }), gathered: (st) => st.sound('eat', 0.8), lines: ['Bea: Annoying. These muffins could recruit me.', 'Chip: Same time next week? For actual brunch?'] }),
        ],
        finale: ['Bea: Best diplomacy of my career. Also my first.'],
      };
    },
  },
  {
    ...PLACES[3], id: 'story-4', host: 'sal', title: 'Wake Up, Sal', secs: 240,
    about: about('Sal', 'Sal founded the club and has been napping ever since. Wake {him} with a coffee, then chase down the club’s boxes as they tumble out of {his} roommate’s pickup.'),
    invite: 'hey. sal. founder. come by. might be asleep.',
    script(w, base, next, retry) {
      const { A } = w;
      const { kerb, cafe } = fourth(w, base);
      const counter = A.beside(cafe.at, 5);
      const [leg, last] = detour(w, kerb, next, 1150, 650, [['Icon', 'Bromley Hall'], ['Wolfe School', 'Bromley Hall'], ['Presby Hall']], () => otherRoutes(w)), home = A.finish(last);
      const path = A.lanePath(leg.path), lead = 30;
      const truck = { owner: extra('Mo', 4470), name: 'Mo’s pickup', kind: 'pickup' as const, color: '#2f8f5b' };
      let held = 0;
      const noLeader = (st: Stage) => { const d = leader(st); if (d) st.dismiss(d); };
      return {
        timeout: 'Setup closed without the boxes',
        traffic: 0.1,
        lore: /^Grainger Bob$/i,
        setup(st) {
          st.cast('sal', base.host, 'sit_ground');
          st.get('sal')!.watch = false;
          st.prop('bag', A.beside(base.host, 1.6, 1));
          st.lend(leg.from);
          st.load('boxes', stageLeader(st, path, truck, lead)?.car);
          st.cast('junie', greeter(st, home.to), 'wave', home.to.lane);
          st.reactWith({ crash: ['Sal: Whoa. Okay. I’m awake now.', 'Sal: Fine. I needed that second alarm.'], fast: ['Sal: Gerald can do this? Since when?'] });
        },
        steps: [
          go({ to: 'sal', at: A.beside(base.host, 2.5, kit.yawTo(base.host, base.at)), act: 'Wake Sal', gesture: 'wave', text: 'Wake Sal', radius: 4,
            then: pick(retry, [/Grainger/.test(base.stop.name) ? 'Sal: Mm. I came here to pull an all-nighter. I lasted an hour.' : 'Sal: Mm. Is it finals?'], ['Sal: Five more minutes.']) }),
          talk({ at: base.host, with: ['sal'], text: 'Grill a groggy Sal',
            enter: (st) => { const p = st.get('sal')!; p.stand('idle'); p.watch = true; p.gesture(anim(st.ctx, 'stretch', 'idle'), 2.5); },
            lines: pick(retry, ['Sal: You must be the new one. I founded this. I think.', 'Sal: There were twelve boxes. Can’t think. Need coffee.'], ['Sal: Right. Coffee first.']) }),
          go({ at: counter, with: ['sal'], act: 'Grab Sal a coffee', text: cafe.id === 'stroll' ? 'Get Sal caffeinated' : `Caffeinate Sal at ${cafe.name}`, icon: 'coffee', radius: 4,
            lag: 'Sal: Slow down. My legs are still in bed.',
            later: [[6, 'Sal: I walk faster toward coffee. It’s science.'], [14, 'Sal: I started this club to find my keys. Still don’t have them.']],
            done: (st) => st.sound('drink') }),
          talk({ at: counter, with: ['sal'], text: 'Wait for Sal’s brain to boot',
            enter: (st) => st.get('sal')?.gesture('drink', 2.5),
            lines: ['Sal: Oh! My roommate Mo is hauling them in the green pickup.', about('Mo', 'Sal: {He}’s late for practice. Did either of us shut the tailgate?')] }),
          enterCar({ at: leg.from.lane, text: 'Get in Gerald with Sal', riders: ['sal'], lines: ['Text from Mo: Can’t stop here. Stay behind me, I’m taking my secret route!'] }),
          checkpoint({ car: leg.from, crew: ['sal'] }, spill({ path, road: leg.path, ride: truck, who: 'Mo', lead, speed: 14, count: 10, text: 'Grab the boxes flying off Mo’s pickup',
            lost: 'Mo got too far ahead', fail: 'Too many boxes left in the street',
            enter: (st) => { st.sound('horn_double', 0.7, path.sample(lead).at); },
            lines: ['Sal: Stick close. Mo drives like the pizza is cooling.'],
            first: 'Sal: Tailgate! I’ll lean out and grab them. Just drive right past each one.',
            miss: ['Sal: Missed. Somebody gets a free scarf.', 'Sal: That one lives here now.'],
            back: ['Sal: Oop, missed that one. Mo will hold up if you want to go back for it.', 'Sal: There’s another one behind us. Last time Mo holds up, though.'],
            saved: 'Sal: Salvaged! Tell nobody about the first try.',
            worry: 'Sal: Careful. We can’t lose many more of those.',
            streak: 'Sal: I’m a natural. I should try sports. Or not.',
            roller: 'Sal: That’s my suitcase! Why is it so fast?',
            caught: 'Sal: Got it! Most cardio I’ve watched all year.',
            far: about('Mo', 'Sal: We’re losing {him}. And all our stuff.'),
            calls: [[0.35, ['Sal: Mo says this route is a shortcut. Based on what, Mo?']], [0.6, ['Sal: Hope that one wasn’t full of glitter.']], [0.75, ['Sal: Remind me to teach Mo what a knot is.']]],
            then: ['Mo: Why didn’t you call about the tailgate?', 'Sal: I did. Nine times.'] })),
          pause({ at: leg.to.lane, text: 'Catch the last box from Mo', lines: ['Mo: Oops. My phone’s in one of those boxes.'],
            enter: (st) => { held = 0; const d = leader(st); if (d) { st.frame(d.at, 3); st.after(1, () => lob(st, d.car)); } },
            tick: (st, dt) => { held += dt; if (st.s.car) st.brake(st.s.car, dt); return held > 2.2 && (!st.busy || held > 12); } }),
          checkpoint({ car: home.from, crew: ['sal'], setup: noLeader }, drive({ to: home.to, rush: true, par: driveRate(home), stunts: { curb: ['Sal: Huh. Nature.'], close: ['Sal: Bold. Very bold. I closed my eyes.'], slide: ['Sal: This is the most awake I’ve been all week.'], air: ['Sal: Wheee. Quietly.'] },
            way: { title: 'Street cred', label: 'Support', cues: ['honk', 'grab'], prop: 'suitcase', icon: 'delivery', bonus: 2, yays: { honk: 'Covered!', grab: 'Salvaged!' },
            hint: { grab: 'Grab Sal’s dropped luggage' }, praise: { grab: ['Sal: Hey, my toothbrush was in that.'], honk: ['Text from Junie: Heard you! My friends will hold our spot.'] },
            cheers: ['Is that Sal? Upright?!', 'I’ve got your spot!', 'Go, go, go!'] }, text: 'Rush the boxes to Junie',
            lines: ['Text from Junie: Setup check! Bring everything. Now please!'],
            enter: (st) => { st.load(null, leader(st)?.car); st.load('boxes'); retire(st, home.path); },
            calls: [[0.3, ['Sal: Nobody’s gone this fast for the club in years. Kind of nice.']]] })),
          coda({ text: 'Deliver the boxes', at: home.to.curb, people: ['sal', 'junie'], gathered: (st, spare) => {
            const [n, of] = (st.s.data.saved as [number, number] | undefined) ?? [1, 1];
            st.carry(n < of * 0.7 ? ['Junie: A few boxes! We’ll call it a minimalist club.', 'Sal: The rest are on a gap year.'] : [n === of ? 'Junie: Every single box! And Sal, upright!' : 'Junie: Most of a club’s worth of boxes! And Sal, upright!', 'Sal: I’m growing.']);
            st.after(1.2, () => { st.load(null); st.prop('boxes', spare); st.sound('drop', 0.8); });
          } }),
        ],
        finale: ['Junie: Tomorrow’s the big one. Get some sleep. Not too much, Sal.'],
      };
    },
  },
  {
    ...PLACES[4], id: 'story-5', host: 'junie', title: 'Found at Last', secs: 260,
    about: (w) => `${w.fair} is here, and naturally the whole crew is scattered. Gather everyone before the gates open and set up the table together.`,
    invite: 'Today’s the day! Everyone is somewhere else. Please come!',
    script(w, base, next, retry) {
      const { A, fair } = w;
      const [out, last] = via(w, base.stop, next, 600, LAST), home = A.finish(last);
      const lawn = A.sites.nearby(home.to.curb, 55, 70, kit.yawTo(home.to.center, home.to.curb));
      const facing = kit.yawTo(lawn, home.to.curb);
      const fans = [extra('Kofi', 3118), extra('Ines', 9127)];
      const crew: Char[] = ['junie', 'arlo', 'sal', 'bea', 'chip'];
      const back = A.beside(lawn, 6, facing + Math.PI);
      let loser: ReturnType<typeof lastPlace> = null;
      const farewell: Line[] = ['Kofi: I lost my umbrella again! Can I join instead?', 'Bea: A sixth member! And with impeccable timing!', 'Junie: Turns out the best thing we ever found was each other.', 'Sal: Too cheesy?', 'Arlo: I’m putting it on the banner.'], closing: Line[] = [];
      const furnish = (st: Stage) => {
        st.prop('banner', back, facing);
        st.prop('trophy', A.beside(back, 3.5, facing + Math.PI / 2), facing);
        st.prop('cake', A.beside(back, 3.5, facing - Math.PI / 2), facing);
        fans.forEach((f, i) => st.cast(f, A.beside(lawn, 6, facing + (i ? 1.2 : -1.2)), 'cheer', lawn));
        if (st.recall(FUND) === PARTY) {
          const [fx, fz] = yawForward(facing);
          st.prop('arch', [back[0] - fx * 1.2, back[1] - fz * 1.2], facing);
        }
      };
      const shadowAgain = (st: Stage) => {
        st.parkFollowers(true);
        const f = st.shadow(CHIP_CAR, A.shift(home.from, -16)), p = st.get('chip');
        if (f && p) p.board(f.car, 0); else st.exit('chip');
      };
      const chipJoins = (st: Stage) => {
        const p = st.get('chip'), v = p?.seat?.car;
        if (p && v && st.d(pos(v)) > 30) st.exit('chip');
        else if (p && v) ownerOut(st, 'chip', v);
      };
      return {
        timeout: `${fair} started without the club`,
        traffic: 0.35,
        lore: /Fearless campus squirrels/i,
        setup(st) {
          st.cast('junie', base.host, 'phone');
          const chip = A.beside(base.host, 3, 2);
          st.cast('chip', chip, 'talk', base.host);
          st.lend(out.from);
          const tail = st.shadow(CHIP_CAR, A.shift(out.from, -14))?.car;
          if (tail) tail.unoccupied = true;
          furnish(st);
          const fund = st.recall(FUND);
          st.s.data.fund = fund;
          st.reactWith({ crash: ['Junie: Gerald believes in you less now.', 'Sal: I wasn’t asleep. I was bracing.'], fast: ['Junie: Go, Gerald! This is what you were built for. Probably!'] });
        },
        steps: [
          meet({ who: 'junie', at: base.host, text: 'Rally with Junie', call: 'There you are!' }),
          talk({ at: base.host, with: ['junie', 'chip'], text: `Get ready for ${fair}`,
            enter: (st) => { if (!retry) st.carry([st.recall('chip') === 2 ? 'Chip: Good morning. Please let me help. See, I learned.' : 'Chip: Morning! I came to return the favor.']); },
            lines: pick(retry, ['Junie: Arlo and Sal missed the bus. Bea is guarding our spot.', 'Junie: Grab them both and get us there before it starts!'], ['Junie: Round two. Same plan, same optimism.']) }),
          enterCar({ at: out.from.lane, text: 'Get in Gerald with Junie', riders: ['junie'], enter: (st) => { const f = st.followers[0]?.car ?? st.shadow(CHIP_CAR, A.shift(out.from, -14))?.car, p = st.get('chip'); if (f && p) p.walk(wheelSide(st, f, st.door(f, p.at)), 5.5, () => { if (dist(p.at, pos(f)) < 12 || !st.sees(p.at)) p.board(f, 0); else st.leave('chip'); }); else st.leave('chip'); }, lines: ['Chip: I’ll follow in my car. I brought the muffins!'] }),
          drive({ to: out.to, pickup: ['arlo', 'sal'], par: driveRate(out, false),
            stunts: { curb: ['Junie: Cutting across? A founder’s instinct!'], close: ['Junie: Smooth as fresh varnish!'], slide: ['Junie: Show-off. I love it.'], air: ['Junie: Gerald dreamed of this!'] },
            way: { title: 'Early fans', label: 'Support', cues: ['honk', 'grab'], prop: 'bag', icon: 'delivery', bonus: 2, yays: { honk: 'Hype!', grab: 'Swag!' },
              hint: { grab: 'Snag the goodie bags!' }, praise: { honk: ['Junie: Listen to them! We have fans!'], grab: ['Junie: Free pens. People go wild for free pens.'] },
              cheers: ['Lost & Found! Lost & Found!', 'See you at the table!', 'Go, Gerald, go!'],
              intro: { honk: 'Junie: Fans on the kerb! Honk and they’ll keep the line busy.', grab: 'Junie: Our goodie bags! Swerve by and snag them.' } }, text: 'Rush to Arlo and Sal',
            lines: ['Junie: Go, go, go! This is our moment!'],
            enter: (st) => {
            const p = st.get('chip'); if (p && !p.seat) { st.leave('chip'); for (const f of st.followers) f.car.unoccupied = false; }
            st.sound('race_start', 0.6); st.feel(0.3);
            if (st.s.data.fund === TIRES) { st.grant(6); st.s.hud.toast('Gerald’s new tires: +6 seconds', 4); st.carry(['Junie: Feel those new tires? Best twenty-eight dollars we ever spent.']); }
          },
            calls: [[0.2, ['Junie: Between us? I almost shut the club down last spring.', 'Junie: I’m really glad you walked past.']], [0.7, ['Text from Chip: Right behind you! My SUV has lane assist. Gerald has vibes.']]],
            then: ['Arlo: Sir Acorn is buckled in.', 'Sal: I got here early. I’m as shocked as you.'] }),
          checkpoint({ car: home.from, crew: ['junie', 'arlo', 'sal'], setup: shadowAgain }, drive({ to: home.to, rush: true, par: driveRate(home), stunts: { curb: ['Sal: Shortcut. I respect a shortcut.'], close: ['Arlo: For once, I approve of the risk.'], slide: [about('Sir Acorn', 'Sal: Sir Acorn sends {his} regards.')], air: ['Sal: Oh look. Altitude.'] },
            way: { title: 'Confetti run', label: 'Hype', cues: ['smash', 'honk'], prop: 'parcel', bonus: 2, yays: { smash: 'Confetti!', honk: 'Crowd goes wild!' },
              hint: { smash: 'Pop cardboard Chip!' },
              intro: { smash: 'Text from Chip: Leftover cutouts, stuffed with confetti! Drive through them!', honk: 'Arlo: Honk for the crowd. Hype is an asset now.' },
              praise: { smash: ['Sal: Most fun I’ve had with cardboard.', 'Junie: Best use of Chip’s face yet!'], honk: ['Junie: They know who we are!'] },
              cheers: ['Saved you a spot!', 'Long live Gerald!'] }, text: `Floor it to ${fair}`,
            lines: ['Text from Bea: They’re about to open! Make an entrance!'],
            enter: (st) => {
            st.load('rider');
            if (st.s.data.fund === TIRES) st.grant(6);
            if (st.s.data.fund === PARTY) st.carry(['Text from Bea: Your balloon arch is a hit. There’s a line!']);
          },
            calls: [[0.3, ['Arlo: Statistically we are going to make it.', 'Sal: What are the stats?', 'Arlo: Vibes. Junie taught me.']]],
            then: ['Junie: Everybody out! Grab Sir Acorn!'] })),
          checkpoint({ car: home.to, walk: A.sites.open(waitingSpot(home.to, [home.to.dx, home.to.dz], 0, 1, 3), 14, 1), crew: ['junie', 'arlo', 'sal', 'chip'] }, go({ to: 'bea', at: lawn, with: ['junie', 'arlo', 'sal', 'chip'], radius: 5, par: footRate(dist(home.to.lane, lawn), 1), text: 'Rush to your table with the crew', icon: 'delivery',
            lines: ['Sal: Last one there carries the tuba!'],
            enter: (st) => { st.parkFollowers(); chipJoins(st); } })),
          coda({ text: `Open for ${fair}`, at: lawn, around: lawn, people: crew, skip: true, piece: () => ({ at: back, facing, room: 1.1, guests: fans, prop: loser ? 'tuba' : undefined }),
            enter: (st) => {
              loser = lastPlace(st, crew, lawn);
              st.sound('applause', 0.8);
              if (st.s.data.fund === PARTY) { st.s.bonus += 75; st.s.hud.toast('Tips from the crowd: +$75', 4); st.burst(lawn, 60); st.carry(['Bea: Behold the arch! Whoever voted for balloons is a genius!']); }
              else if (st.s.data.fund === TIRES) st.carry([about('Gerald', 'Junie: And Gerald, in {his} racing flag, takes a bow!')]);
              closing.splice(0, closing.length, ...(loser ? [loser.line] : []), ...farewell);
              if (loser) st.sound('bowl_brass', 0.7);
            },
            lines: closing }),
        ],
      };
    },
  },
];

rework(CHAPTERS, otherRoutes);
