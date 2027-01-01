import type { Demand, Shape } from './board.ts';

export const nth = <T>(l: readonly T[], n: number) => l[Math.abs(Math.floor(n)) % l.length];
const SHORT: [RegExp, string][] = [[/Campus Recreation Center East/, 'CRCE'], [/Agricultural Engineering Sciences/, 'Ag Engineering'], [/National Soybean Research Center/, 'Soybean Center'],
  [/Edward R\. Madigan Laboratory/, 'Madigan Lab'], [/Doris Kelley Christopher Hall/, 'Christopher Hall'], [/Temple Hoyne Buell Hall/, 'Buell Hall'], [/Natural Resources Building/, 'Natural Resources'],
  [/Foellinger Auditorium/, 'Foellinger'], [/Smith Memorial Hall/, 'Smith Hall'], [/Gregory Place West/, 'Gregory Place'], [/Business Instructional Facility/, 'BIF'], [/ Building$/, ' Bldg'], [/ Laboratory$/, ' Lab']];
export const short = (n: string) => SHORT.reduce((t, [re, to]) => t.replace(re, to), n);
export const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

export function opener(shape: Shape, d: Demand[], safe: number[], bold: number[]) {
  const [x, y, z] = safe.map((i) => d[i]), [X, Y, Z] = [x, y, z].map((q) => short(q.stop.name));
  switch (shape) {
    case 'bell': return `${cap(x.event)} soon at ${X}! Or ${y.who} tips $${y.tip} if you hit ${Y} first.`;
    case 'peak': return `${X} needs a bike now. After that, watch for surge pay at ${Z}.`;
    case 'twin': return `Two rushes! ${X} is first, but ${Y} pays $${y.tip} if you dare swap them.`;
    case 'chain': return `Three rushes in a row, ${X} first. Or chase ${d[bold[0]].who}’s $${z.tip} tip at ${Z}.`;
    default: { const never: never = shape; return never; }
  }
}

export const missed = (d: Demand) => d.kind === 'rush' ? `Uh oh, the crowd at ${short(d.stop.name)} beat us there.`
  : d.kind === 'order' ? `${d.who} is tapping a foot at ${short(d.stop.name)}. Loudly.` : `The last riders at ${short(d.stop.name)} are checking bus times.`;

export const GOOD = ['Parked and pretty. Next!', 'Textbook. I’m putting that in the newsletter.', 'One more hub off life support.', 'Smooth. Suspiciously smooth.', 'That’s the stuff. Keep rolling!'];
export const LATE = ['It got there. That’s the headline.', 'Fashionably late. Mostly late.', 'Well, the next crowd will love it.'];
export const TIPPED = ['Look at that tip! Buy yourself a sandwich.', 'Cha-ching. Don’t spend it all on spokes.'];
export const WOBBLE = ['You okay? The bike looks fine. You also look fine!', 'Bold dismount. Let’s try the normal one next.'];
export const FINALE = {
  gold: ['Flawless shift. I’m framing this spreadsheet.', 'Every hub stocked, every crowd happy. Take a bow!'],
  silver: ['Solid shift! The bikes are mostly where bikes belong.', 'Good hustle. Campus rolls on thanks to you.'],
  bronze: ['They’re all moved. Eventually counts!', 'Long shift, huh? The bikes forgive you.'],
};
export const THANKS = ['You’re a lifesaver!', 'Perfect timing!', 'My hero on two wheels!'];
export const GRUMBLE = ['I could’ve walked. Twice.', 'Oh good, it’s here. Finally.'];
export const CROWD = ['Any bikes left?', 'Is that one for us?', 'Please be charged…'];
