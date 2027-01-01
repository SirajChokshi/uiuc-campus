
type G = CanvasRenderingContext2D;

interface Board { title: string; cols: [string, string[]][]; chalk?: boolean }

export const HOSTS = ['house', 'school', 'church', 'hotel', 'hall', 'bistro', 'grill', 'prep', 'dish', 'kosher'] as const;
export type Host = (typeof HOSTS)[number];
const ALL = [...HOSTS, 'meals', 'any'] as const;
export type Wording = (typeof ALL)[number];

const BOARDS: Record<Wording, Board[]> = {
  house: [
    { title: "This Week's Menu", cols: [['Lunch 11:30', ['Mon  Taco bar', 'Tue  Grilled cheese', 'Wed  Chicken bowls', 'Thu  Pasta bake']], ['Dinner 5:30', ['Mon  Roast chicken', 'Tue  Lasagna', 'Wed  Stir fry', 'Thu  Pot roast']]] },
    { title: 'House Dinner Tonight', cols: [['Dinner 6:00', ['Herb roast chicken', 'Garlic potatoes', 'Green beans', 'Garden salad']], ['Prep List', ['Marinate chicken', 'Peel potatoes', 'Bake rolls', 'Late plates x6']]] },
  ],
  school: [
    { title: 'School Lunch Menu', cols: [['This Week', ['Mon  Cheese pizza', 'Tue  Chicken tacos', 'Wed  Spaghetti', 'Thu  Turkey wrap']], ['Served Daily', ['Fresh fruit', 'Garden salad', 'Steamed veggies', 'Milk']]] },
    { title: "Today's Lunch", cols: [['Main Line', ['Baked chicken', 'Brown rice', 'Steamed carrots', 'Apple slices']], ['Service', ['11:00  Grades 1-2', '11:40  Grades 3-4', '12:20  Grade 5', 'Count: 320']]] },
  ],
  church: [
    { title: 'Fellowship Supper', cols: [['Menu', ['Baked ziti', 'Green salad', 'Dinner rolls', 'Apple crisp']], ['Volunteers', ['Setup  4:30', 'Serving  5:30', 'Coffee  6:00', 'Cleanup  7:00']]] },
    { title: 'Community Meal', cols: [['On the Menu', ['Chicken noodle soup', 'Sandwiches', 'Fruit salad', 'Cookies']], ['Reminders', ['Brew coffee early', 'Label allergens', 'Return pans', 'Thank you!']]] },
  ],
  hotel: [
    { title: 'Banquet Orders', cols: [['Ballroom A', ['180 guests', 'Plated dinner 6:30', 'Braised short rib', 'Herb risotto']], ['Ballroom B', ['90 guests', 'Buffet 12:00', 'Chicken piccata', 'Seasonal veg']]] },
    { title: 'Breakfast & Events', cols: [['Breakfast 6:30', ['Scrambled eggs', 'Roast potatoes', 'Oatmeal', 'Fresh fruit']], ['Events', ['Coffee break 10:00', 'Luncheon 12:15', 'Reception 5:30', 'Dinner 7:00']]] },
  ],
  hall: [
    { title: "Today's Production", cols: [['Hot Line', ['Roast turkey  200', 'Mashed potatoes', 'Vegetable curry', 'Steamed broccoli']], ['Service', ['Lunch 11:00-2:00', 'Dinner 4:30-7:30', 'Check temps hourly', 'Allergen labels']]] },
    { title: 'Daily Prep List', cols: [['Morning', ['Dice onions  20 lb', 'Chicken stock', 'Marinara  10 gal', 'Roast squash']], ['Afternoon', ['Portion chicken', 'Cook rice', 'Toss salads', 'Stock the line']]] },
  ],
  bistro: [
    { title: "Tonight's Specials", chalk: true, cols: [['Specials', ['Roast half chicken', 'Mushroom risotto', 'Seared trout', 'Pear tart']], ['Prep', ['Reduce stock', 'Pick herbs', 'Make vinaigrette', '86: short rib']]] },
    { title: 'Prep List', cols: [['Garde Manger', ['Wash greens', 'Vinaigrette', 'Cut tomatoes', 'Dress salads']], ['Hot Line', ['Portion steaks', 'Pan sauce', 'Blanch veg', 'Family meal 4:00']]] },
  ],
  grill: [
    { title: 'Grill Station', chalk: true, cols: [['Specials', ['Smoked brisket', 'Grilled ribeye', 'Spicy wings', 'Loaded fries']], ['Prep', ['Form patties', 'Slice onions', 'Fry oil change', 'Restock sauces']]] },
    { title: 'Line Check', cols: [['Grill', ['Burgers  80', 'Chicken  40', 'Buns  8 doz', 'Fries  6 cases']], ['Cold Side', ['Slaw', 'Pickles', 'Ranch', 'Sliced tomato']]] },
  ],
  prep: [
    { title: 'Prep & Packing', cols: [['Orders', ['Event 1  120 pax', 'Event 2  60 pax', 'Pickup 10:30', 'Load van 11:00']], ['To Prep', ['Slice vegetables', 'Mix dressings', 'Portion salads', 'Label all pans']]] },
    { title: 'Production Sheet', cols: [['Batch', ['Tomato soup', 'Grain salad', 'Roast vegetables', 'Cookie trays']], ['Holding', ['Hot above 135°F', 'Cold below 41°F', 'Date every pan', 'First in, first out']]] },
  ],
  dish: [
    { title: 'Dish Room', cols: [['Temperatures', ['Wash  150°F', 'Rinse  180°F', 'Check each hour', 'Log results']], ['Closing', ['Drain machine', 'Clean screens', 'Restock racks', 'Mop floors']]] },
  ],
  meals: [
    { title: 'Community Meal', cols: [['On the Menu', ['Vegetable soup', 'Baked chicken', 'Rice and beans', 'Fresh fruit']], ['Service', ['Prep starts 9:00', 'Lunch 11:30', 'Dinner 5:00', 'Label allergens']]] },
    { title: "Today's Kitchen", cols: [['To Prepare', ['Chop vegetables', 'Simmer stock', 'Bake bread', 'Portion meals']], ['Reminders', ['Wash hands', 'Check temperatures', 'Date every pan', 'Clean as you go']]] },
  ],
  any: [
    { title: 'Prep List', cols: [['Morning', ['Wash produce', 'Chop onions', 'Simmer stock', 'Cook rice']], ['Before Service', ['Portion proteins', 'Mix sauces', 'Stock the line', 'Check temperatures']]] },
    { title: 'Kitchen Notes', cols: [['Today', ['Delivery 8:00', 'Staff meal 3:30', 'Service 5:00', 'Close 10:00']], ['Reminders', ['Date every pan', 'First in, first out', 'Label allergens', 'Clean as you go']]] },
  ],
  kosher: [
    { title: "Today's Menu", cols: [['Menu', ['Roast chicken', 'Potato kugel', 'Vegetable soup', 'Challah']], ['Reminders', ['Use marked boards', 'Separate utensils', 'Check labels', 'Shabbat prep 2:00']]] },
  ],
};

export const boardId = (host: Wording, v: number) => ALL.indexOf(host) * 4 + (v % BOARDS[host].length);

function text(g: G, s: string, x: number, y: number, size: number, c: string, max: number, weight = 600, align: CanvasTextAlign = 'left') {
  g.font = `${weight} ${size}px "Trebuchet MS", Helvetica, Arial, sans-serif`;
  const k = Math.min(1, max / (g.measureText(s).width || 1));
  if (k < 1) g.font = `${weight} ${Math.floor(size * k)}px "Trebuchet MS", Helvetica, Arial, sans-serif`;
  g.fillStyle = c; g.textAlign = align; g.textBaseline = 'middle';
  g.fillText(s, x, y);
}

export function paintBoard(g: G, id: number) {
  const list = BOARDS[ALL[Math.floor(id / 4)] ?? 'hall'], b = list[id % 4 % list.length];
  const ink = b.chalk ? '#ffffff' : '#101820', heads = b.chalk ? ['#ffd060', '#a8e8b0'] : ['#a81e18', '#123e90'];
  g.fillStyle = b.chalk ? '#1e2824' : '#f4f4f0'; g.fillRect(-4, -4, 648, 348);
  g.fillStyle = b.chalk ? '#1e2824' : '#1e3a5a'; g.fillRect(-4, -4, 648, 86);
  text(g, b.title, 320, 42, 50, '#ffffff', 600, 700, 'center');
  if (b.chalk) { g.fillStyle = heads[0]; g.fillRect(40, 78, 560, 4); }
  b.cols.forEach(([head, rows], i) => {
    const x = 24 + i * 312;
    text(g, head, x, 118, 36, heads[i], 288, 700);
    rows.forEach((r, j) => text(g, r, x, 168 + j * 46, 31, ink, 290, 700));
  });
}

export type Notice = 'wash' | 'fire' | 'chart';

export function paintNotice(g: G, n: Notice) {
  switch (n) {
    case 'wash':
      g.fillStyle = '#1f5aa8'; g.fillRect(-4, -4, 240, 110);
      text(g, 'WASH HANDS', 115, 38, 34, '#fff', 210, 700, 'center');
      text(g, 'Before returning to work', 115, 74, 18, '#fff', 210, 500, 'center');
      break;
    case 'fire':
      g.fillStyle = '#c0241c'; g.fillRect(-4, -4, 130, 112);
      text(g, 'FIRE', 60, 36, 34, '#fff', 104, 700, 'center');
      text(g, 'EXTINGUISHER', 60, 74, 16, '#fff', 108, 700, 'center');
      break;
    case 'chart': {
      g.fillStyle = '#f6f4ec'; g.fillRect(-4, -4, 270, 350);
      g.fillStyle = '#2e7a44'; g.fillRect(0, 0, 260, 64);
      text(g, 'FOOD SAFETY', 130, 33, 30, '#fff', 236, 700, 'center');
      [['#c83a30', 'Raw meat'], ['#e0b020', 'Poultry'], ['#2f6ab0', 'Seafood'], ['#3e9a48', 'Produce'], ['#8a5a34', 'Cooked meat']].forEach(([c, s], i) => {
        g.fillStyle = c; g.fillRect(20, 84 + i * 50, 70, 38);
        text(g, s, 104, 104 + i * 50, 24, '#222', 140);
      });
      break;
    }
    default: { const never: never = n; return never; }
  }
}
