import { genderDraw, type Gender } from './core.ts';
import { genderedWord } from './words.ts';

const FEMALE = `Abby Abigail Ada Adele Adriana Agnes Aisha Alana Alice Alicia Alma Alyssa Ama Amanda Amara Amber Amelia Amina Amy Ana Andrea Angela Anika Anita Anna Annie Anouk Aria Audrey Ava
Barbara Bea Beatrice Becca Bella Beth Betty Bianca Bonnie Brenda Brianna Brooke
Camila Carla Carmen Carol Caroline Cassandra Catalina Catherine Cecilia Celia Charlotte Chloe Christina Claire Clara Claudia Cleo Cora
Daisy Daniela Daphne Daria Dawn Deborah Deja Delia Denise Diana Dina Divya Dolores Donna Dora Dorothy
Edith Eileen Elena Elif Elise Eliza Elizabeth Ella Ellie Eloise Elsa Emily Emma Erica Erin Esme Esther Eva Evelyn
Farah Fatima Fiona Florence Fran Freya
Gabriela Gemma Georgia Gina Gloria Grace Greta Gwen
Hailey Hana Hannah Harriet Hazel Heather Helen Helena Holly
Ida Imani Imogen Ines Ingrid Irene Iris Isabel Isabella Isha Ivy
Jade Jasmine Janet Jane Janie Jennifer Jessica Jill Joan Joanna Josephine Joy Joyce Judith Julia June Junie
Karen Kate Katherine Katie Kavya Kayla Keisha Kelly Kim Kimberly Kira
Laila Laura Lauren Layla Leah Leilani Lena Lila Lily Linda Linh Lisa Lola Lorraine Louise Lucia Lucía Lucy Luna Lydia
Mabel Madeleine Maggie Maisie Malaya Mara Margaret Maria Marisol Marta Martha Mary Maya Megan Mei Melissa Mia Michelle Mila Millie Mina Miriam Molly Monica
Nadia Nancy Naomi Natalie Nia Nicole Nina Nora
Odalys Olive Olivia Opal
Paloma Pam Patricia Paula Pearl Penny Phoebe Polly Priya
Rachel Rebecca Regina Rita Roberta Rosa Rosalind Rose Rosie Ruby Ruth
Sadie Sally Samantha Sandra Sanjana Sara Sarah Seoyeon Sharon Sheila Shirin Sofia Sonia Sophia Sophie Stella Sue Sunita Susan Sylvia
Tala Talia Tamara Tara Teresa Tess Thea Tina Trisha
Uma Ursula
Valentina Vanessa Vera Veronica Victoria Violet Vivian
Wanda Wendy Whitney Willow
Ximena
Yasmin Yolanda Yvonne
Zara Zoe Zuri`;

const MALE = `Aaron Abe Adam Adrian Ahmed Aiden Alan Albert Alec Alejandro Alfred Ali Amir Andre Andrew Andy Anthony Arjun Arthur Austin
Ben Benjamin Bernard Bill Bob Bobby Brad Bradley Bram Brandon Brian Bruce
Caleb Callum Carlos Carl Charles Chidi Christopher Clarence Clark Cody Cole Colin Connor Craig Cyrus
Dale Dan Daniel Darius David Dean Dennis Derek Desmond Dev Diego Dominic Don Doug Dylan
Earl Ed Eddie Edgar Eduardo Eli Elias Elliot Eero Eric Ethan Eugene Evan Ezra
Faris Felix Fernando Frank Fred
Gabe Gabriel Gael Gary Gavin George Gerald Glen Gordon Grant Greg Gus
Hal Hank Harold Harry Hector Henry Hiro Hugo
Ian Isaac Ivan Ivo Imran
Jabari Jack Jacob Jake Jamal James Jason Javier Jay Jeff Jeremy Jerome Jerry Jesse Jim Joe Joel John Jonah Jonathan Jorge Jose Joseph Josh Juan Julian
Karl Keith Ken Kevin Khoa Kofi Kwame Kyle
Larry Leo Leon Lewis Liam Logan Louis Lucas Luke Luis Luca
Makoa Malcolm Marco Marcus Mark Martin Mateo Matt Matthew Max Michael Miguel Mike Miles Milo Minjun Mitchell
Nate Nathan Ned Neel Neil Nick Nico Noah Norman
Oliver Omar Oscar Otis Owen
Pablo Patrick Paul Pedro Pete Peter Phil
Rafael Ralph Rami Ray Ravi Raymond Reggie Richard Rob Robert Roger Rohan Ron Roy Russell Ryan
Samir Sami Samuel Sanjay Scott Sean Seth Shane Shawn Simon Soren Stan Steve Steven
Tariq Ted Terrence Theo Thomas Thiago Tim Toby Tom Tomasz Tony Travis Trevor Troy Tyler
Umar
Victor Vince Vincent
Walt Walter Wayne Wes Will William Wyatt
Xavier
Yusuf
Zach Zane`;

const UNISEX = `Akira Alex Alexis Amari Anh Ari Ash Avery Ayo
Bailey Bao Blair Bo
Cameron Casey Charlie Chris
Dana Dani Dara Dayo Deniz Devin Dominique Drew
Eden Ellis Emery
Finley Frankie
Haru Hikari Hollis
Inti
Jamie Jayden Jessie Jiwoo Jo Jordan Jules Jun
Kai Kalani Kamari Kavi Kendall Kiran Kit Kris
Lane Lee Leslie Lian
Mackenzie Marley Mika Milan Morgan
Nalu Nima Noa Noel Noor Nuru
Parker Pat Pip
Quinn
Reese Remy Ren Riley Robin Rory Rowan
Sage Sam Sasha Shay Sidney Sky Skyler Sol Sora
Tatum Tavi Taylor Tendai Tenzin Toni
Wei Wren
Yael Yuki
Zip`;

const MORE_FEMALE = `Aiyana Ann Bessie Bev Bree Brittany Deb Doris Dot Dottie Fern Fernanda Geraldine Ifeoma Juliet Juniper Kavita Keiko Kendra Luz Madison Maren Marge Nell Odessa Odette Odile Ophelia Renata Tamsin Tasha Tessa Trixie Viola`;
const MORE_MALE = `Abraham Arlo Barnaby Basil Benny Brayden Brett Chad Chip Clint Cornelius Dave Edward Everett Gordy Hamlet Ike Jimmy Joaquín Kenji Kip Lalit Lorado Malik Marv Mikko Otto Ozzie Philip Rafa Reginald Rocco Romeo Ruben Silas Sven Teddy Teo Trent Vic Wally`;
const MORE_UNISEX = `Blake Dee Devon Dez Dusty Harper Jess Lou Marlo Mo Ollie Sal Skye Wen`;
const ODD_FEMALE = `Doughlores Velvet`, ODD_MALE = `Brick Duke Spike`, ODD_UNISEX = `Dash Dex Kota Vance Biscuit`;

const split = (s: string) => s.split(/\s+/).filter(Boolean);
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');

export const UNISEX_NAMES: readonly string[] = [...new Set(split(`${UNISEX} ${MORE_UNISEX} ${ODD_UNISEX}`))];
const unisex = new Set(UNISEX_NAMES.map(fold));
const only = (s: string) => [...new Map(split(s).filter((n) => !unisex.has(fold(n))).map((n) => [fold(n), n])).values()];
export const FEMALE_NAMES: readonly string[] = only(`${FEMALE} ${MORE_FEMALE} ${ODD_FEMALE}`);
export const MALE_NAMES: readonly string[] = only(`${MALE} ${MORE_MALE} ${ODD_MALE}`);
const known = new Map<string, Gender | 'unisex'>([
  ...FEMALE_NAMES.map((n) => [fold(n), 'female'] as const), ...MALE_NAMES.map((n) => [fold(n), 'male'] as const), ...UNISEX_NAMES.map((n) => [fold(n), 'unisex'] as const),
]);
const odd = new Set(split(`${ODD_FEMALE} ${ODD_MALE} ${ODD_UNISEX}`).map(fold));
const drawn = (l: readonly string[]) => l.filter((n) => !odd.has(fold(n)));
const DRAWN_FEMALE = drawn(FEMALE_NAMES), DRAWN_MALE = drawn(MALE_NAMES), DRAWN_UNISEX = drawn(UNISEX_NAMES);

export const SURNAMES: readonly string[] = split(`Adams Baker Brooks Carter Chen Cruz Diaz Ellis Fischer Garcia Gomez Hall Hayes Hughes Ito Jensen Khan Kim Kowalski Lee Lopez
Martin Mensah Miller Nguyen Novak Ortiz Patel Park Reed Reyes Rivera Rossi Shah Silva Singh Smith Torres Tran Walsh Ward Wilson Wright Young`);
const BOTH = new Set([...SURNAMES, ...split('Allen Clark Dean Elliot Grant James Lewis Marshall Mitchell Parker Taylor Thomas Vincent Washington')].map(fold));

const TITLES: Record<string, Gender> = { mr: 'male', mister: 'male', sir: 'male', uncle: 'male', dad: 'male', daddy: 'male', papa: 'male', grandpa: 'male', grandfather: 'male', brother: 'male', father: 'male', lord: 'male',
  king: 'male', prince: 'male', baron: 'male',
  mrs: 'female', ms: 'female', miss: 'female', madam: 'female', madame: 'female', maam: 'female', aunt: 'female', auntie: 'female', mom: 'female', mommy: 'female', mama: 'female', grandma: 'female', grandmother: 'female', granny: 'female',
  sister: 'female', mother: 'female', lady: 'female', queen: 'female', princess: 'female', duchess: 'female' };
const OTHER: Record<string, string> = { mr: 'Ms.', mister: 'Ms.', mrs: 'Mr.', ms: 'Mr.', miss: 'Mr.', sir: 'Madam', madam: 'Sir', madame: 'Sir', maam: 'Sir', lady: 'Lord', lord: 'Lady',
  auntie: 'Uncle', grandfather: 'Grandmother', grandmother: 'Grandfather', granny: 'Grandpa', daddy: 'Mommy', mommy: 'Daddy', mama: 'Papa', papa: 'Mama',
  king: 'Queen', queen: 'King', prince: 'Princess', princess: 'Prince', duchess: 'Duke', baron: 'Baroness' };
const NEUTRAL = new Set(split(`dr doctor prof professor coach officer captain capt sgt sarge sergeant detective det chief nurse chef agent deputy lieutenant lt inspector
  marshal marshall dean director manager foreman president chancellor mayor judge commissioner commander colonel general admiral corporal trooper ranger warden
  ta ra tutor teacher instructor trainer referee librarian clerk cashier barista bartender server cook baker driver courier guide host guard medic paramedic emt firefighter
  mechanic valet porter janitor custodian landlord neighbor neighbour roommate classmate student alum
  crew head lead assistant associate vice acting former retired visiting guest grand
  the old big little lil young sleepy nosy clipboard megaphone copycat grainger classic`));
const FORMAL = new Set(split('dr doctor prof professor coach officer sgt sarge sergeant detective det chief deputy lieutenant lt inspector dean chancellor mayor judge commissioner commander colonel general admiral corporal trooper'));
const LABEL = new Set(split(`guide buddy kid member driver rider courier thief jogger runner student teacher assistant manager worker clerk cashier barista bartender server cook chef baker
  guard medic nurse doctor officer cop coach professor tutor librarian mechanic valet porter janitor custodian landlord neighbor neighbour roommate classmate alum graduate grad freshman sophomore senior
  host guest fan superfan stranger bystander witness suspect victim helper mentor friend partner rival opponent player athlete skater dancer singer drummer musician artist actor critic judge scout raider prankster bandit
  captain chief leader lead boss owner tenant resident parent tourist visitor commuter customer client passenger pedestrian walker seller buyer mover tech technician coder major
  street st avenue ave road rd drive dr boulevard blvd lane ln way court ct place pl park square circle terrace trail bridge underpass overpass ramp
  hall house building center centre library museum theater theatre auditorium stadium arena field gym pool lab laboratory office station stop terminal
  shop store market cafe coffee bar grill pub tavern restaurant diner pizza bakery kitchen food truck auto garage motors works bank church chapel
  mater statue sculpture memorial fountain monument tower club society team crew group squad band union association council league fair party weekend week
  kit box bag ball car van bus bike scooter grey gray blue green red white black pink orange purple yellow light lights stand table desk room
  of and the in on at for to with from as admin administration brewery burritos tacos tours marvels chips suv pickup hauling`));
const NOT_NAMES = /^(will call|mark (down|up|spot)|jack of|bill (pay|board)|penny (pincher|wise)|ruby red|amber alert|rose bowl|olive oil|ivy league|grace period|joy ride|dawn patrol|max (speed|level|out)|dash (cam|board|to|for)|chip (shot|shop|dip)|brick (wall|road|layer)|kit (kat|bag)|sky (blue|line|view)|lane (change|marker|closed)|sage green|heather grey|hazel (nut|eyes)|fern (bar|garden)|dot (matrix|com)|velvet (rope|curtain)|spike (strip|ball|trap)|zip (line|tie|code|up)|pip (squeak)|pearl (white|necklace)|jade green|violet (blue|light)|mia zas?|deja vu|miss (chance|rate|count|shot)|near miss|king (bed|size|suite|sized)|queen (bed|size|sized|anne)|princess (theater|theatre)|papa (del|dels|johns?|murphys?)|sister (city|station|school)|mother (board|ship|nature)|lady (chapel|bug)|ms (in|degree|program|office)|mr scan)\b/;

const isLower = (w: string) => /^\p{Ll}/u.test(w);
const clean = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']s\b/g, '').replace(/[’']/g, '').replace(/[^a-z]+/g, ' ').trim();

interface Read { gender: Gender | 'unisex' | null; title: number; first: number }
const NONE: Read = { gender: null, title: -1, first: -1 };

function read(name: string): Read {
  const words = name.split(/\s+/);
  const bare = name.replace(/\([^)]*\)/g, ' ').split(/[,:;|/]/)[0];
  const t = clean(bare);
  if (!t || NOT_NAMES.test(t) || /[0-9_&{}!?]/.test(bare)) return NONE;
  const parts = bare.trim().split(/\s+/), folded = parts.map((w) => fold(w.replace(/[’']s$/i, ''))), at = words.findIndex((w) => w !== '');
  const last = folded.length - 1;
  if (last > 0 && /^(king|queen|prince|princess|baron|duchess)$/.test(folded[last]) && !/(burger|burrito|pawn|smoothie|dairy|martin luther|march) (king|queen)$/.test(t)) return { gender: TITLES[folded[last]], title: at + last, first: -1 };
  let title = -1, formal = false, i = 0;
  for (; i < folded.length; i++) {
    const w = folded[i];
    if (Object.hasOwn(TITLES, w)) { if (title < 0) title = i; continue; }
    if (!NEUTRAL.has(w) || (w === 'dean' && folded.length === 1)) break;
    if (FORMAL.has(w)) formal = true;
  }
  const rest = folded.slice(i + 1);
  if (rest.some((w) => LABEL.has(w) && !known.has(w))) return NONE;
  if (rest.length && /[’']s$/i.test(parts[i])) return NONE;
  if (i < folded.length && LABEL.has(folded[i]) && !known.has(folded[i])) return NONE;
  if (rest.length && parts.slice(i + 1).every(isLower)) return NONE;
  const gender = title >= 0 ? TITLES[folded[title]] : null;
  if (i < folded.length && !(formal && BOTH.has(folded[i])) && !(i > 0 && isLower(parts[i]))) {
    const g = known.get(folded[i]) ?? known.get(fold(parts[i].split('-')[0]));
    if (g) return { gender: gender ?? g, title: title < 0 ? -1 : at + title, first: at + i };
  }
  return gender ? { gender, title: at + title, first: -1 } : NONE;
}

export function nameGender(name: string | null | undefined): Gender | 'unisex' | null {
  return name ? read(name).gender : null;
}

export function nameFits(name: string, gender: Gender) {
  const g = nameGender(name);
  return g === null || g === 'unisex' || g === gender;
}

export const isFirstName = (name: string) => known.has(fold(name));

const UNISEX_SHARE = 0.15;

export function firstName(gender: Gender, seed: string | number, from?: readonly string[]) {
  const r = genderDraw(seed, 'name');
  const at = (l: readonly string[]) => l[Math.floor(r * l.length)];
  if (from) {
    const fit = from.filter((n) => { const g = nameGender(n); return g === gender || g === 'unisex'; });
    if (fit.length) return at(fit);
  }
  return at(genderDraw(seed, 'unisex') < UNISEX_SHARE ? DRAWN_UNISEX : gender === 'female' ? DRAWN_FEMALE : DRAWN_MALE);
}

export const surname = (seed: string | number) => SURNAMES[Math.floor(genderDraw(seed, 'surname') * SURNAMES.length)];

export function nameFor(gender: Gender, seed: string | number, name?: string, from?: readonly string[]) {
  if (!name) return firstName(gender, seed, from);
  if (nameFits(name, gender)) return name;
  const { title, first } = read(name), words = name.split(/\s+/);
  if (title >= 0) {
    const w = fold(words[title]);
    const o = OTHER[w] ?? genderedWord(gender, w) ?? (gender === 'female' ? 'Ms.' : 'Mr.');
    words[title] = isLower(words[title]) ? o : o[0].toUpperCase() + o.slice(1);
  }
  if (first >= 0) {
    const end = /([’']s)?[,:]?$/.exec(words[first])![0], w = words[first].slice(0, words[first].length - end.length);
    if (!nameFits(w, gender)) words[first] = firstName(gender, seed, from) + end;
  }
  return words.join(' ');
}
