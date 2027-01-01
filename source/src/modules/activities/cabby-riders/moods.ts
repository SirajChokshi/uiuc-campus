import type { RiderMood } from '../cabby-core/api.ts';
import type { Cue, Look } from './story.ts';
import { LOOKS } from './story.ts';

export interface Temper {
  hints: string[];
  looks: Look[];
  rating: [number, number];
  trips: [number, number];
  say: Record<Cue, string[]>;
}

export const TEMPERS: Record<RiderMood, Temper> = {
  regular: {
    hints: ['Easygoing rider. Just get {him} there', 'No special demands. A normal drive is fine', 'Relaxed rider. Avoid crashes and big detours'],
    looks: [LOOKS.student, LOOKS.casual, LOOKS.light], rating: [4.6, 5], trips: [8, 420],
    say: {
      ouch: ['Whoa! Everything okay up there?', 'Hey! I was mid-yawn.', 'Did we just hit a plot twist?', 'I’ll pretend that was a speed bump.'],
      late: ['Are we taking the scenic route?', 'No rush. Some rush. A little rush.', 'I think we passed my childhood.'],
      slow: ['You can go a bit faster. I trust you.', 'Is this a parade?', 'A cyclist just waved at us. Twice.'],
      idle: ['Are we waiting for a sign?', 'Is this a thinking stop?', 'Nice parking. Very bold.'],
      lost: ['I think it’s the other way?', 'Bold route. Curious route.', 'Is this a shortcut I don’t know?'],
      horn: ['Who are we honking at?', 'Yes. Tell them.', 'Honk! Sorry, I got excited.'],
      stunt: ['Ooh. Fancy.', 'Didn’t know this car did that.', 'Look at you go.'],
      near: ['Right up here!', 'This is me!', 'Anywhere here works!'],
    },
  },
  hurry: {
    hints: ['Running late. Speed matters most', 'Get there fast. Every second counts', 'In a rush. Drive fast and don’t dawdle'],
    looks: [LOOKS.student, LOOKS.casual], rating: [4.5, 4.95], trips: [15, 600],
    say: {
      ouch: ['Keep going, keep going!', 'We don’t have time for dents!', 'Leave a note! A fast note!'],
      late: ['I’m going to be so late!', 'I can feel them checking the time!', 'Please. I’m composing excuses.'],
      slow: ['Faster! I’m begging politely!', 'Can we go faster? Even a little?', 'I could jog faster. I can’t. But still!'],
      idle: ['Why are we stopped?!', 'Green means go! Most colors mean go!', 'I can hear the clock!'],
      lost: ['Wrong way! Wrong way!', 'That’s the opposite of there!', 'Are you helping or hindering?'],
      horn: ['Yes! Clear a path!', 'Honk again! Louder!', 'Make way for lateness!'],
      stunt: ['Yes! More of that!', 'Shortcut energy!', 'Now we’re cooking!'],
      near: ['Here! Stop here!', 'Close enough! Almost!', 'Pull over, pull over!'],
    },
  },
  gentle: {
    hints: ['Drive smoothly and stay under 40 mph', 'Gentle rider. No bumps, and keep below 40 mph', 'Easy on the pedals. Stay under 40 mph'],
    looks: [LOOKS.casual, LOOKS.light], rating: [4.7, 5], trips: [5, 250],
    say: {
      ouch: ['I said gently!', 'Oh no oh no oh no!', 'Was that necessary?!'],
      late: ['Take your time. Mostly.', 'Slow is fine. This is very slow.', 'Gently doesn’t mean never.'],
      slow: ['Could we slow down? Please?', 'Too fast! Mercy!', 'This is brisk. I dislike brisk.'],
      idle: ['Honestly? I like this pace.', 'Stopped is a very safe speed.', 'Lovely. We can go now. Gently.'],
      lost: ['Is this the way? No rush. Is it?', 'I trust you. Somewhat.', 'New route? Is it a smooth one?'],
      horn: ['Eep! Warn me first!', 'Must we honk?', 'Inside honk, please.'],
      stunt: ['Please never do that again!', 'No tricks! No tricks!', 'I’m closing my eyes now.'],
      near: ['Gently now. Aaand stop.', 'Ease in. Like a duck landing.', 'Almost there. Softly.'],
    },
  },
  errand: {
    hints: ['Make the optional stop for extra pay', 'Has a quick errand. The extra stop pays more', 'Add {his} stop on the way for a bonus'],
    looks: [LOOKS.student, LOOKS.casual], rating: [4.55, 4.98], trips: [20, 700],
    say: {
      ouch: ['Oof! Watch it.', 'That one rattled my list.', 'Ow. Anyway.'],
      late: ['This is taking a while.', 'My errands have errands now.', 'I had a whole schedule.'],
      slow: ['Can we pick it up a little?', 'Bit more pep? I have things to do.', 'My to-do list is getting longer.'],
      idle: ['This isn’t the stop.', 'Are we... resting?', 'I love a pause. Not now, though.'],
      lost: ['Scenic! But no.', 'I think we overshot.', 'This wasn’t on my list.'],
      horn: ['Ooh, authoritative.', 'That honk meant business.', 'Very official.'],
      stunt: ['Efficient! Terrifying!', 'Multitasking AND drifting?', 'Okay, that was something.'],
      near: ['Here’s good!', 'This is the place!', 'Last stop! For me, anyway.'],
    },
  },
  thrill: {
    hints: ['Wants speed and drifts. Show off', 'Drive fast and throw in some drifts', 'Thrill seeker. Keep it fast and slide the corners'],
    looks: [LOOKS.athlete, LOOKS.light], rating: [4.4, 4.95], trips: [10, 500],
    say: {
      ouch: ['Ha! Okay, slightly less excitement.', 'That one cost extra. For you.', 'I want thrills, not repairs!'],
      late: ['Are we there yet? Go the fast way!', 'This is the director’s cut.', 'Even adventures have endings!'],
      slow: ['Come on, give it some gas!', 'Is the parking brake on?', 'I’ve seen faster glaciers.'],
      idle: ['Why aren’t we zooming?', 'The zoom! Where is the zoom?', 'Idling is the enemy of fun!'],
      lost: ['Detour! Make it a fast one!', 'Where are we going? Who cares! Go!', 'Bonus track!'],
      horn: ['HONK HORN SYMPHONY!', 'Announce us!', 'Louder!'],
      stunt: ['WOOOO! Again!', 'That’s what I pay for!', 'Poetry in rubber!', 'I’m telling everyone!'],
      near: ['Aww, already?', 'Stop fast! Dramatically!', 'One more drift? Fine. Here.'],
    },
  },
  vip: {
    hints: ['Expects a prompt and smooth ride', 'Be on time and keep it smooth', 'Important rider. Be quick and keep it smooth'],
    looks: [LOOKS.sharp, LOOKS.visitor], rating: [4.75, 5], trips: [150, 1800],
    say: {
      ouch: ['I beg your pardon!', 'Was that strictly necessary?', 'My dentist will hear of this.'],
      late: ['I do have a schedule.', 'Time, driver, is a finite resource.', 'Punctuality is a courtesy.'],
      slow: ['Temper your enthusiasm.', 'Prompt, I said. Not reckless.', 'Gently. I have a reputation to keep seated.'],
      idle: ['Is there a reason we’ve paused?', 'I don’t pay for stillness.', 'Shall I get out and push?'],
      lost: ['An unorthodox route.', 'I question this trajectory.', 'Are we exploring?'],
      horn: ['Must you?', 'How very tuneful.', 'Charming.'],
      stunt: ['Restrain yourself.', 'This is not a rodeo.', 'Highly irregular!'],
      near: ['This will do.', 'A gentle stop, if you please.', 'Here. Smoothly.'],
    },
  },
  star: {
    hints: ['Be quick and smooth for a big tip', 'Star rider. Fast and smooth earns a huge tip', 'Impress {him}: quick, smooth, and a big tip follows'],
    looks: [LOOKS.star], rating: [4.8, 5], trips: [60, 1200],
    say: {
      ouch: ['Easy! I’m a national treasure!', 'My glamour!', 'That nearly smudged me!'],
      late: ['My fans are waiting!', 'Encores are shorter than this.', 'Fashionably late has a limit!'],
      slow: ['Slower, darling! Precious cargo!', 'Fast is good. Flung is not.', 'Gently! This face is insured!'],
      idle: ['Is this an intermission?', 'Darling, why have we stopped?', 'The show must go on. So must we.'],
      lost: ['Wrong turn, superstar.', 'Love the improv. Turn around.', 'Is this the scenic tour of my regrets?'],
      horn: ['They recognized me!', 'Yes, announce my arrival!', 'A fanfare! How sweet.'],
      stunt: ['Save it for my stunt double!', 'Careful! I’m not insured for this!', 'Too much choreography!'],
      near: ['Stop where the light hits me.', 'Here, darling!', 'My public awaits!'],
    },
  },
};

export const WILD: Partial<Record<Cue, string[]>> = {
  ouch: ['That one’s going on my podcast!', 'Do it again. For legal reasons, don’t.'],
  horn: ['Let me try! Can I try?', 'Honk my name in Morse!'],
  idle: ['Pit stop? I’m reorganizing your glovebox.', 'Great, time for my car yoga.'],
  lost: ['Lost? I prefer “discovered.”', 'Ooh, let’s keep going forever.'],
};
