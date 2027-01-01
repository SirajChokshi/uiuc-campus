import type { ActivityInfo } from '../api.ts';
import type { Lore } from '../lore.ts';

const TOLD: Record<string, [string, string]> = {
  'homecoming-origin': ['dates its first', 'Illinois held its first official Homecoming in 1910. Other schools say they thought of it first, but Illinois points out it has never stopped.'],
  'senior-100': ['application window', 'Each spring the Student Alumni Ambassadors honor 100 graduating seniors for their grades and everything they did around campus.'],
  'dads-weekend': ['described by a board member', 'Families come to town for a fall weekend built around a home football game. The Illini Dads Association goes back to 1922 and is said to be the oldest of its kind.'],
  hackillinois: ['2026 edition', 'Every late winter, hundreds of students spend a weekend building projects at HackIllinois, the big student hackathon on campus.'],
  pygmalion: ['2026 festival', 'In late September, PYGMALION fills Champaign-Urbana with dozens of music, comedy and literature shows.'],
  'holiday-glow': ['In 2026', 'In December the gardens of Allerton Park, out past the edge of town, light up for evening visits.'],
  'oskee-wow-wow': ['nonsense syllables', 'Students wrote this fight song in 1910. It races along at about 160 beats a minute, lasts barely a minute, and is full of made-up words.'],
  famillly: ['official accounts', 'Fans write "famILLy" to tuck the first half of the I-L-L chant into the word. You will see it all over athletics and alumni posts.'],
  'say-illini': ['student guide', '"Illini" ends with a long "eye" sound. Say "Illinee" and someone will kindly set you straight.'],
  'campus-acronyms': ['Daily talk runs', 'Around here a NetID is your login, the i-card is your ID, Illini Cash is money on that card and an RSO is a student club. Buildings get initials too, like ISR and SDRP.'],
  'the-turn': ['large shares', 'Landlords call the two weeks around August 1 "the Turn," when crowds of tenants move out and in at once. Crews race to fix, haul and clean.'],
  jarlings: ["map's west edge", 'Out west on Kirby Avenue, Jarling’s has served custard since 1983 from a 1949 recipe. Locals swear by the Snowstorms and the cold fudge.'],
  'h-mart': ['east of the map', 'H Mart opened east of campus on North Broadway Avenue in 2025 with a lion and dragon dance. Its food court is full of Korean spots.'],
  'mtd-free': ['student guide', 'Flash your i-card and you ride Champaign-Urbana MTD buses for free. For plenty of students that pass is the whole point of the Illinois app.'],
  'mtd-colors': ['In fall 2026', 'Buses go by a number and a color or name, like 5 Green, 12 Teal and 22 Illini. In the evening most numbers grow tenfold, so the 22 becomes the 220.'],
  veo: ['spring 2025', 'Hundreds of shared Veo e-bikes wait around campus day and night. You pay by the minute in an app and have to park inside the service area.'],
  cbtf: ['proctored lab', 'About 65 courses hold exams in the Computer-Based Testing Facility, open 12 hours a day, all week. You book a slot in a three-day window and get your own mix of questions.'],
  'gpa-shopping': ['public-records', 'Past grades for Illinois courses are public. Students use homemade planners to compare professors and hunt for friendly gen eds.'],
  'early-leases': ['2027-28', 'Students sign for next fall’s apartment almost a year ahead. By mid-October some big landlords have half their places taken.'],
  'daily-illini': ['March 2026', 'The independent student newspaper has been around since 1871. Each spring its readers vote for the "Best of CU."'],
  'fall-semester': ['In 2026', 'Fall classes start in late August and pause for Thanksgiving week. After one last Reading Day, finals arrive in December.'],
  'spring-break': ['in 2026', 'Spring break is a week off in mid-March. After it comes the final stretch of the semester.'],
  'october-flip': ['2026', 'Sunny early fall turns gray and cold around October, just as the leaves start to change.'],
  'wind-cold': ['familiar complaint', 'With nothing but flat country around, winter wind cuts straight across campus. It has hit minus 25 degrees Fahrenheit here four times.'],
  'corn-sweat': ['Moisture released', 'In July the cornfields all around town breathe out moisture and make the air even heavier. People call it corn sweat.'],
  'storm-season': ['storm chaser', 'Spring and summer bring severe storms, and now and then a tornado warning for Champaign County.'],
  'illini-orange': ['#FF5F05', 'The school colors are Illini Orange and Illini Blue. For some football games the whole crowd dresses in one of them, and for others each section gets its own.'],
  'illinois-loyalty': ['2013 video', '"Illinois Loyalty" has words and music by one writer. The football team sings it after wins, and the Altgeld Chimes have played it for generations.'],
  'illini-comeback': ['2026 winner', 'Since 1980 the Alumni Association has honored an alum with the Illini Comeback Award and welcomed them back for Homecoming.'],
  'reflections-projections': ['2026', 'R|P is a fall tech conference with talks, workshops and panels. Its organizers call it the biggest student-run one in the Midwest.'],
  'illini-alert': ['notification system', 'When something urgent happens on campus, Illini-Alert emails everyone and texts those who signed up.'],
  'bike-theft-roundup': ['theft-deterrent', 'Lock the frame and both wheels, or your bike may walk off. Over the summer, crews round up the bikes left behind.'],
  'reading-day-finals': ['2027 finals', 'Reading Day is a day without classes to get ready for finals. Around campus you will find free cookies and cocoa, therapy dogs and even miniature horses.'],
  'shampoo-banana': ['Commenters', 'Some people fondly call Champaign-Urbana "Shampoo-Banana."'],
  'building-nicknames': ['Mappers record', 'The Honors House is "Ho Ho" and the Business Instructional Facility is "BIF." The Honors Lounge in the Illinois Street Residence Halls goes by "the Dungeon."'],
  'best-band': ['recap', 'Fans call the Marching Illini "The Best Band in the Land."'],
  'alma-grad-photos': ['In May 2026', 'Graduates traditionally pose in front of Alma Mater. Around commencement the statue is dressed up for the pictures.'],
  'eternal-flame': ['Alumni Association notes', 'Legend says couples who kiss under the Eternal Flame on the Main Quad will stay together forever. In truth the monument, a gift of the Class of 1912, is a lamp on a timer.'],
  'quad-day': ['university figures', 'On the Sunday before fall classes, hundreds of student groups line the Main Quad and thousands of students come to browse.'],
  'three-in-one': ['Footage shows', 'The Marching Illini have played their signature Three In One since 1926, and they call it incomparable.'],
  'pc-shorthand': ['student guide', 'Students call the Peoria Charter bus "PC." Chinese students have their own name for the corner of Green and Sixth: Liudaokou.'],
  legends: ['social app', 'Legends, about a block from the Illini Union, serves food and drinks, including one called the BIG Cup. It is one of the busiest places to meet up.'],
  'regional-chinese': ['New York Times', 'More than 6,000 students from China helped make Campustown a home for regional Chinese cooking. Look for Sichuan bullfrog hot pot and Xi’an lamb soup.'],
  cocomero: ['campus video', 'Cocomero, across Wright Street from campus, serves 16 kinds of frozen yogurt and bubble tea. It is a fan favorite that outlasted the froyo craze.'],
  groceries: ['One guide suggests', 'Students without a car shop at the Target on Green Street and other nearby stores. Before a winter storm, keep three days of groceries on hand.'],
  squishy: ['Local television', 'The Block I Squishy became such a campus craze in late 2026 that its return to the shelves of the Illini Union Bookstore made the news.'],
  cracked: ['local headline', 'This Green Street breakfast shop runs on eggs, cheese and bacon, mostly in sandwiches and burritos. It is the original Cracked.'],
  'dp-dough': ['listed closing', 'D.P. Dough bakes calzones, vegetarian and vegan ones too, on the west end of Green Street. It stays open until 1 a.m., and until 3 on weekends.'],
  'fat-sandwich': ['local outlet', 'This John Street shop serves oversized sandwiches until 2 a.m. every night, and once held a "Big Fat Ugly" eating contest.'],
  'burrito-king': ['mapped hours', 'Burrito King on Green Street is open every day from 11 a.m. to 3 a.m. Come hungry, or catch its food truck.'],
  'insomnia-cookies': ['Hours mapped', 'Insomnia Cookies on John Street has been feeding late-night cravings for years. It stays open until midnight, and until 1 a.m. Thursday through Saturday.'],
  'jurassic-grill': ['mapped hours', 'Jurassic Grill has served burgers on campus since 2014. Ask about the hidden empanada menu. It is open until 3 a.m. Monday through Saturday.'],
  'emergency-phones': ['OpenStreetMap', 'Dozens of emergency phones stand around campus, including posts near the Main Quad and on north and south campus.'],
  'grange-grove': ['local guides', 'Grange Grove, west of the stadium, is the place to tailgate on game days. Some groups start three hours before kickoff, and families feel at home here.'],
  'spring-jam': ['gathered views', 'Spring Jam brings a big concert to campus in late April, run with help from the Illini Union Board.'],
};

export function told(l: Pick<Lore, 'id' | 'text'>) {
  const t = TOLD[l.id];
  return t && l.text.includes(t[0]) ? t[1] : l.text;
}

const FITS: [RegExp, RegExp][] = [
  [/dash|late for class|lecture|exam|study|class/, /cbtf|reading-day|gpa-shopping|campus-acronyms|semester|spring-break|building-nicknames/],
  [/deliver|food|pizza|courier|errand|parcel|grocer|coffee/, /jarlings|h-mart|curtis-orchard|the-turn|early-leases|par-far-lar/],
  [/taxi|cab|ride|bus|transit|shuttle|passenger/, /mtd|saferides|winter-break/],
  [/bike|veo|cycl|scooter|thief|chase/, /veo|bike-theft|illini-alert/],
  [/race|racing|road|drive|stunt|garage|car\b/, /sea-of-fields|chambana|which-comes-first|wind-cold|corn-sweat/],
  [/pastimes|sport|hoops|kicks|volley|disc|field goal|basketball|football/, /illini-orange|say-illini|famillly|oskee|hail-to-the-orange|illinois-loyalty/],
  [/drum|band|music|parade|quadlife|fair/, /best-band|hail-to-the-orange|wpgu|pygmalion|homecoming|campus-acronyms/],
  [/tour|photo|explore|guide|hunt|treasure|collect/, /homecoming-origin|which-comes-first|chambana|say-illini|shampoo|october-flip/],
  [/hack|tech|engineer|code/, /hackillinois|reflections|cbtf/],
];

export function fitFor(a: Pick<ActivityInfo, 'id' | 'kind' | 'name'> | null): (l: Pick<Lore, 'id'>) => number {
  if (!a) return () => 0;
  const what = `${a.id} ${a.kind} ${a.name}`.toLowerCase(), fits = FITS.filter(([k]) => k.test(what)).map(([, v]) => v);
  return (l) => { const i = fits.findIndex((f) => f.test(l.id)); return i < 0 ? 0 : i ? -2.5 : -4; };
}
