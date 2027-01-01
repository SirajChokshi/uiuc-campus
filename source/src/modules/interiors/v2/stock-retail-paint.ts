import { makeRng } from '../../../core/load.ts';
import { Art, BOLD, SANS, SCRIPT, SERIF, THIN, dk, lt, luma, mix, on } from './stock-paint.ts';
import { paintWear } from './stock-wear-paint.ts';
import { RETAIL, type Cat, type Form, type Group } from './stock-retail.ts';

type G = CanvasRenderingContext2D;
type Motif = 'none' | 'wave' | 'leaf' | 'drop' | 'dots' | 'stripes' | 'food' | 'gear' | 'device' | 'flower' | 'photo' | 'heart' | 'disc' | 'grid' | 'rotor';
interface Style { cols: number[]; white: number; dark?: number; motifs: Motif[]; brands: string[]; says: string[]; fonts?: string[] }

const PHARMA = [0x1f5fa8, 0xc8322e, 0x2e8a4e, 0x6a3d9a, 0xe07a1f, 0x168c9a, 0xd9a514, 0x1c2f5e, 0xb8326a, 0x5aa832];
const CARE = [0x2f6fb0, 0x3aa0a0, 0xd86a8a, 0x8a6ab8, 0xe8a83a, 0x5a9a5a, 0x1e3a5e, 0xe87a5a, 0x7ab8d8, 0x4a5a6a, 0xc8a878];
const SOFT = [0xe0a0a8, 0xa8c8b8, 0xb8b0d8, 0xe8c0a0, 0x9ab8d0, 0xc86a78, 0x2a2628, 0xc8a060, 0x6a8a70, 0xf0d8c8];
const LOUD = [0xc8281e, 0x1f4fa0, 0xe8a818, 0x2e7a34, 0x5a2a80, 0xe06a18, 0x5a2e1e, 0x1a1a1e, 0xd84a7a, 0x1a8aa0];
const WORK = [0xe8b418, 0xc02a22, 0x1f4a8a, 0x2a2a2e, 0xe06a1a, 0x2a6a6a, 0x3a7a3a, 0x8a8e94];
const MEDS = ['Allevra', 'Novafen', 'Calmex', 'Relieva', 'Medora', 'Sanitol', 'Veridin', 'Optiva', 'Claritec', 'Somnex', 'Duralin', 'Zefrin', 'Karevia', 'Lumitrol', 'Benadex', 'Provalin'];
const WASH = ['Avela', 'Pure & Co', 'Silkline', 'Maren', 'Botanica', 'Freshwell', 'Ovelle', 'Kindred', 'Solace', 'Nativa', 'Everdew', 'Hollis', 'Verve', 'Coastal'];

const STYLE: Record<Cat, Style> = {
  pain: { cols: PHARMA, white: 0.6, motifs: ['wave', 'disc', 'none', 'stripes'], brands: MEDS, says: ['Ibuprofen 200 mg', 'Pain Relief', 'Acetaminophen', 'Extra Strength', 'Aspirin', 'Naproxen 220 mg', 'Migraine', 'Arthritis Pain'] },
  cold: { cols: PHARMA, white: 0.4, dark: 0.15, motifs: ['wave', 'drop', 'leaf', 'disc'], brands: MEDS, says: ['Cold & Flu', 'Allergy Relief', 'Cough Syrup', 'Nighttime', 'Sinus', '24 Hour', 'Nasal Spray', 'Sore Throat'] },
  vitamins: { cols: [0x3a7a3a, 0xd88a1a, 0x8a2a3a, 0x2a5a8a, 0xc8a040, 0x6a3a7a, 0x1e6a6a, 0xe06a2a], white: 0.45, dark: 0.1, motifs: ['leaf', 'disc', 'dots', 'none'], brands: ['NatureWell', 'Vita Grove', 'PureLife', 'Nutriva', 'Sunroot', 'Vitalis', 'Greenleaf', 'Optimum'], says: ['Vitamin D3', 'Multivitamin', 'Omega-3', 'Vitamin C', 'Magnesium', 'Biotin', 'Probiotic', 'Calcium'], fonts: [SERIF, SANS] },
  aid: { cols: [0x1f5fa8, 0xc8322e, 0x168c9a, 0x2e8a4e, 0x1c2f5e, 0xe07a1f], white: 0.65, motifs: ['stripes', 'grid', 'none', 'wave'], brands: ['MediSure', 'Bandwell', 'Curaflex', 'HealPro', 'Safecare', 'Flexaid'], says: ['Bandages', 'Gauze Pads', 'Antiseptic', 'Elastic Wrap', 'Alcohol Wipes', 'Hydrocortisone', 'Medical Tape'] },
  stomach: { cols: [0xd8608a, 0x6a3d9a, 0x2e8a4e, 0x1f5fa8, 0xe8a818, 0x168c9a], white: 0.45, motifs: ['wave', 'leaf', 'disc'], brands: MEDS.slice(4), says: ['Antacid', 'Acid Reducer', 'Fiber', 'Digestive Relief', 'Sleep Aid', 'Eye Drops'] },
  rx: { cols: [0x2a5a9a, 0x7a4a9a, 0x2a8a6a, 0xd8702a, 0xb83a4a, 0x3a8ab0, 0xc8a020, 0x1e3a6a], white: 0.7, motifs: ['none', 'none', 'stripes'], brands: ['Lisinopril', 'Metformin', 'Atorvastatin', 'Sertraline', 'Amlodipine', 'Omeprazole', 'Losartan', 'Gabapentin', 'Levothyroxine', 'Montelukast'], says: ['10 mg Tablets', '500 mg', '20 mg Tablets', 'USP', '100 Tablets', '5 mg'] },
  hair: { cols: CARE, white: 0.35, dark: 0.1, motifs: ['wave', 'leaf', 'none', 'drop'], brands: WASH, says: ['Shampoo', 'Conditioner', 'Repair', 'Volume', 'Moisture', 'Argan Oil', 'Dry Shampoo'], fonts: [SANS, SERIF, THIN] },
  oral: { cols: [0x1f6ac0, 0xc82a2a, 0x1a9a8a, 0x3a9a4a, 0x6a4ab0, 0x2aa0d8], white: 0.6, motifs: ['wave', 'stripes', 'none'], brands: ['Dentiva', 'Brightsmile', 'Oralyn', 'Mintwell', 'Enamix'], says: ['Whitening', 'Fresh Mint', 'Sensitive', 'Total Care', 'Floss'] },
  rinse: { cols: [0x2a8ad0, 0x2ab08a, 0x8a5ac8, 0xd8a030, 0x3ac0c8, 0x5a8a3a], white: 0.1, motifs: ['wave', 'leaf'], brands: ['Freshrinse', 'Oralyn', 'Dentiva', 'Mintwell'], says: ['Mouthwash', 'Antiseptic', 'Cool Mint', 'Alcohol Free'] },
  body: { cols: CARE, white: 0.45, dark: 0.1, motifs: ['drop', 'leaf', 'wave', 'none'], brands: WASH, says: ['Body Wash', 'Daily Lotion', 'Shea Butter', 'Hand Soap', 'Oat & Honey', 'Lavender'], fonts: [SANS, SERIF, SCRIPT] },
  deo: { cols: [0x1e3a6a, 0x2a2a2e, 0x3a8ac8, 0xd88aa8, 0x3a9a6a, 0xc83a2a, 0x8a8e98, 0x7a5ab0], white: 0.25, dark: 0.2, motifs: ['stripes', 'wave', 'none'], brands: ['Shield', 'Drywell', 'Avela', 'Northline', 'Glide', 'Edgeway'], says: ['48H', 'Sport', 'Fresh', 'Sensitive', '5 Blade'] },
  skin: { cols: SOFT, white: 0.5, dark: 0.08, motifs: ['none', 'leaf', 'drop', 'none'], brands: ['Lumea', 'Derma Co', 'Aube', 'Cera Skin', 'Mizu', 'Roselle', 'Kindred', 'Elan', 'Sora'], says: ['Serum', 'Cleanser', 'SPF 50', 'Hydrating', 'Retinol', 'Sheet Mask', 'Eye Cream'], fonts: [THIN, SERIF, SANS] },
  makeup: { cols: [0x2a2426, 0xc8506a, 0xd8a8a0, 0x8a2a3a, 0xc8a060, 0xe8c8b8, 0x6a3a5a, 0xb87a5a], white: 0.3, dark: 0.3, motifs: ['none', 'disc', 'none'], brands: ['VELA', 'ROUGE', 'NOIR', 'MAISON', 'BLOOM', 'LUXE', 'AURA'], says: ['Mascara', 'Lip Color', 'Liner', 'Foundation', 'Brow'], fonts: [THIN, SERIF, SANS] },
  tissue: { cols: [0x2a6ab8, 0x3a9a6a, 0x8a5ab0, 0xe87a8a, 0x1e9aa8, 0xe8a020, 0x3a4a8a], white: 0.4, motifs: ['wave', 'flower', 'dots'], brands: ['Cloudsoft', 'Plushwell', 'Eversoft', 'Homely', 'Breezeway'], says: ['Ultra Soft', '6 Rolls', '2-Ply', 'Paper Towels', 'Facial Tissue'], fonts: [SCRIPT, SANS] },
  clean: { cols: [0x1f6ac8, 0x3aa04a, 0xe87a1a, 0x7a4ab8, 0xe8c020, 0xd83a3a, 0x1aa8b8, 0xe86a9a], white: 0.2, motifs: ['wave', 'flower', 'drop', 'disc'], brands: ['Sparkle', 'Brightwash', 'CleanCo', 'Freshway', 'Sudsy', 'Gleam'], says: ['Multi-Surface', 'Laundry', 'Dish Soap', 'Glass Cleaner', 'Disinfecting'] },
  kitchen: { cols: [0x2a5aa8, 0xc83a3a, 0x3a8a4a, 0xe8a020, 0x5a3a8a, 0x2a2a2e, 0x1e8a9a], white: 0.3, dark: 0.15, motifs: ['stripes', 'grid', 'photo'], brands: ['Wrapwell', 'KitchenPro', 'Homely', 'SealTight', 'Toughbag'], says: ['Aluminum Foil', 'Trash Bags', 'Storage Bags', 'Sponges', 'Plastic Wrap'] },
  cards: { cols: [0xe8a0a8, 0x8ab0d0, 0xe8c870, 0x9ac0a0, 0xc8a8d8, 0xd86a5a, 0x3a5a7a, 0xf0e0c8], white: 0.25, motifs: ['flower', 'heart', 'photo', 'dots', 'stripes'], brands: ['Happy Birthday', 'Thank You', 'Congrats', 'Love You', 'Get Well', 'Hello', 'Cheers'], says: ['', ''], fonts: [SCRIPT, SERIF] },
  school: { cols: [0x2a4a8a, 0xc83a3a, 0x3a8a5a, 0x2a2a2e, 0xe8a020, 0x7a4a9a, 0x3aa0c0, 0xe87aa0], white: 0.1, motifs: ['stripes', 'dots', 'none', 'grid'], brands: ['Notebook', 'Folio', 'Notes', 'Journal', 'Binder'], says: ['College Ruled', '1 Subject', '100 Sheets'] },
  office: { cols: [0x2a5aa8, 0xc83a3a, 0x3a8a4a, 0xe8b020, 0x2a2a2e, 0x7a4a9a], white: 0.45, motifs: ['stripes', 'grid'], brands: ['Inkwell', 'Scribo', 'Deskline', 'Markwell'], says: ['Gel Pens', 'Markers', 'Copy Paper', 'Sticky Notes', '12 Count'] },
  chips: { cols: LOUD, white: 0.08, dark: 0.1, motifs: ['food'], brands: ['Crispa', 'Kettle Co', 'Munchos', 'Ridgeway', 'Tortilla Sol', 'Popwell', 'Salty Dog', 'Crunchies'], says: ['Sea Salt', 'Barbecue', 'Sour Cream', 'Nacho', 'Original', 'Jalapeño'], fonts: [BOLD, SANS, SCRIPT] },
  candy: { cols: LOUD, white: 0.05, motifs: ['food', 'dots'], brands: ['Gummo', 'Cocoa Bar', 'Sours', 'Nutty', 'Caramello', 'Fizzpop', 'Trail Mix', 'Choco Chunk'], says: ['Share Size', 'Chewy', 'Peanut', 'Berry', 'Milk Chocolate'], fonts: [BOLD, SANS] },
  sweets: { cols: [0x5a1e2a, 0x3a2418, 0x1e3a3a, 0xc8a060, 0x8a2a3a, 0xe8d0c0, 0x2a2a4a], white: 0.15, dark: 0.2, motifs: ['food', 'none', 'stripes'], brands: ['Maison Cacao', 'Truffles', 'Praline', 'Assorted', 'Noir'], says: ['Fine Chocolates', 'Dark 70%', 'Sea Salt Caramel'], fonts: [SCRIPT, SERIF] },
  parts: { cols: [0xe8b418, 0xc02a22, 0x1f4a8a, 0x2a2a2e, 0xe06a1a, 0xb8a080], white: 0.25, dark: 0.3, motifs: ['rotor', 'gear', 'rotor', 'stripes'], brands: ['FILTREX', 'ROTORMAX', 'IGNITEK', 'DRIVELINE', 'TORQ', 'AXIOM', 'BELTPRO'], says: ['Oil Filter', 'Brake Pads', 'Spark Plugs', 'Air Filter', 'Serpentine Belt', 'Headlamp'], fonts: [BOLD, SANS] },
  heavy: { cols: [0xc02a22, 0xe8b418, 0x1f4a8a, 0xe06a1a, 0x2a2a2e], white: 0.1, dark: 0.4, motifs: ['rotor', 'gear'], brands: ['VOLTMAX', 'CRANKPRO', 'DRIVELINE', 'ROTORMAX'], says: ['12V 650 CCA', 'Brake Rotor', 'Alternator', 'Starter'], fonts: [BOLD] },
  fluids: { cols: [0x2a2a2e, 0xc8a030, 0x8a8e94, 0x1f4a8a, 0xc02a22, 0xe06a1a, 0x2a2a2e], white: 0.05, dark: 0.35, motifs: ['stripes', 'none'], brands: ['LUBRIMAX', 'SYNTHEX', 'TORQ', 'COOLFLO', 'SHINEPRO', 'ROADGUARD'], says: ['5W-30', 'Full Synthetic', 'Coolant', 'Brake Cleaner', 'Car Wash', '0W-20'], fonts: [BOLD, SANS] },
  tools: { cols: WORK, white: 0.1, dark: 0.3, motifs: ['photo', 'gear', 'stripes'], brands: ['IRONHAND', 'FORGEPRO', 'MAXDRIVE', 'TRUEBUILT', 'KRAFTON'], says: ['20V Drill', 'Socket Set', 'Circular Saw', 'Tool Kit', 'Impact Driver'], fonts: [BOLD] },
  fixings: { cols: WORK, white: 0.3, dark: 0.15, motifs: ['grid', 'gear', 'stripes'], brands: ['ANCHOR', 'SEALPRO', 'FASTEN', 'PIPEWORK', 'GRIPTITE'], says: ['Wood Screws', 'Silicone', 'Anchors', 'PVC Fittings', 'Hinges'] },
  bulbs: { cols: [0x1f5aa8, 0xe8b020, 0x2a8a5a, 0x2a2a2e, 0xe06a1a], white: 0.4, dark: 0.15, motifs: ['disc', 'grid', 'photo'], brands: ['LUMORA', 'BRIGHTWAY', 'VOLTEX', 'GLOWCO'], says: ['LED 60W', 'Soft White', '4 Pack', 'Extension Cord', 'Daylight'] },
  garden: { cols: [0x2e6a2a, 0x6a4a2a, 0x1e5a4a, 0xc8a030, 0x3a5a8a, 0x8a3a2a, 0x5a8a2a], white: 0.15, motifs: ['flower', 'leaf', 'photo'], brands: ['Greenacre', 'Rootwell', 'Bloomfield', 'Earthgrow', 'Meadow'], says: ['Potting Mix', 'Plant Food', 'Grass Seed', 'Weed Control', 'Mulch'], fonts: [SERIF, BOLD, SANS] },
  tech: { cols: [0x2a6ad0, 0x1e1e22, 0xd83a3a, 0x3aa0a0, 0x8a8e98, 0x6a4ac0], white: 0.55, dark: 0.3, motifs: ['device'], brands: ['voltix', 'nexa', 'linko', 'aura', 'pulse', 'orbit'], says: ['USB-C Cable', 'Fast Charger', 'Earbuds', 'Phone Case', 'Power Bank'], fonts: [THIN, SANS] },
  techbig: { cols: [0x2a6ad0, 0x1e1e22, 0x3aa0a0, 0xd85a2a, 0x6a4ac0], white: 0.4, dark: 0.4, motifs: ['device'], brands: ['voltix', 'nexa', 'sonora', 'pulse', 'orbit'], says: ['Headphones', 'Wi-Fi Router', 'Speaker', 'Keyboard', 'Smart Home'], fonts: [THIN, SANS] },
  herb: { cols: [0x4a6a4a, 0xc8a878, 0x2a2e2a, 0x8a6a9a, 0xd88a5a, 0x6a8a8a, 0xe0c060, 0xa84a4a], white: 0.25, dark: 0.2, motifs: ['leaf', 'none', 'disc'], brands: ['Grove', 'High Meadow', 'Ember', 'Fernway', 'Sundial', 'Moss'], says: ['Flower 3.5g', 'Gummies', 'Pre-Roll', 'Hybrid'], fonts: [SERIF, THIN, SANS] },
  holiday: { cols: [0xb01e28, 0x1e6a3a, 0xc8a040, 0x8a1420, 0x2a4a7a, 0x3a7a4a], white: 0.15, motifs: ['dots', 'stripes', 'heart', 'grid'], brands: ['Merry', 'Joy', 'Noel', 'Winter', 'Cheer', 'Snowfall'], says: ['Gift Wrap', 'Ornaments', 'Holiday Lights', 'Candy Canes', 'Gift Set'], fonts: [SCRIPT, SERIF, SANS] },
  smokes: { cols: [0xc02a22, 0x1f4a8a, 0x2a7a4a, 0xc8a040, 0x2a2a2e, 0x8a8e94, 0xd8702a], white: 0.5, dark: 0.15, motifs: ['none', 'stripes'], brands: ['RIDGE', 'VALE', 'NORTH', 'CREST', 'FIELD'], says: ['Gold', 'Blue', 'Red'] },
  pantry: { cols: [0xc83a2a, 0x2a5aa8, 0xe8a820, 0x3a8a4a, 0x7a4a2a, 0xe0702a], white: 0.2, motifs: ['food', 'disc'], brands: ['Hearth', 'Sunny Oats', 'Kettle', 'Farmhouse', 'Noodle Co', 'Golden'], says: ['Cereal', 'Soup', 'Crackers', 'Pasta', 'Peanut Butter'], fonts: [BOLD, SANS, SERIF] },
  drinks: { cols: [0xc81e1e, 0x1e4aa8, 0x2a9a3a, 0x1a1a1e, 0x3aa0e0, 0xe87a1a, 0xc8a040], white: 0.1, dark: 0.15, motifs: ['wave', 'stripes'], brands: ['FIZZ', 'COLA', 'SPRING', 'LAGER', 'VOLT', 'CITRA'], says: ['12 Pack', '24 Pack', '12 Cans'], fonts: [BOLD, SCRIPT] },
  lube: { cols: [0x2a2a2e, 0xc8a030, 0xc02a22, 0x1f4a8a, 0xe06a1a], white: 0.15, dark: 0.3, motifs: ['stripes', 'none'], brands: ['LUBRIMAX', 'SYNTHEX', 'TORQ', 'COOLFLO'], says: ['5W-30 6 QT', '0W-20 Case', 'Antifreeze', 'Washer Fluid'], fonts: [BOLD] },
  moving: { cols: [0xe06a1a, 0x2a5a9a], white: 0.2, motifs: ['stripes', 'grid'], brands: ['MOVEWELL', 'PACKRIGHT', 'HAULSAFE', 'WRAPCO'], says: ['Packing Tape', 'Bubble Wrap', 'Moving Kit', 'Stretch Wrap', 'Fragile Labels'], fonts: [BOLD, SANS] },
};

interface Design { bg: number; ac: number; ac2: number; body: number; cap: number; lay: number; motif: Motif; brand: string; say: string; font: string; count: number }

function design(cat: Cat, i: number, form: Form): Design {
  const S = STYLE[cat];
  const fam = Math.floor((i + 1) / 3), F = makeRng(fam + 11, cat + 'f'), R = makeRng(i + 5, cat + 'p');
  const pick = <T>(l: readonly T[], r = F) => l[Math.floor(r() * l.length)];
  const own = R() < 0.45 ? R : F;
  const c = pick(S.cols, own), c2 = pick(S.cols, R), t = own();
  let bg: number, ac: number;
  if (t < S.white) { bg = 0xf3f2ee; ac = luma(c) > 0.75 ? dk(c, 0.3) : c; }
  else if (t < S.white + (S.dark ?? 0)) { bg = mix(0x1c1d22, c, 0.15); ac = luma(c) < 0.3 ? (luma(c2) < 0.3 ? 0xd8b860 : c2) : c; }
  else { bg = c; ac = c2 === c || Math.abs(luma(c2) - luma(c)) < 0.15 ? on(c) : c2; }
  const liquid = cat === 'rinse' || (cat === 'aid' && form === 'bottle') || (cat === 'cold' && form === 'bottle');
  const body = cat === 'rx' ? (form === 'bottle' || R() < 0.4 ? 0xc8701a : 0xf0f0ec) : cat === 'fluids' || cat === 'heavy' ? pick([0x2a2a2e, 0x8a8e94, 0xc8a030, c, 0x2a2a2e], own) : cat === 'aid' && form === 'bottle' ? pick([0x6a3a1a, 0xe8ecec, 0x5a2e18], R) : cat === 'vitamins' && R() < 0.4 ? 0x6a3a16 : liquid && cat === 'cold' ? 0x5a2a1a : cat === 'rinse' ? c : own() < 0.5 ? bg : pick([c, 0xf0f0ec, c, lt(c, 0.5)], own);
  return { bg, ac, ac2: c2 === ac ? lt(ac, 0.4) : c2, body, cap: cat === 'pain' || cat === 'vitamins' ? 0xf4f4f0 : cat === 'rx' ? pick([0xf4f4f0, c, 0xf4f4f0], R) : cat === 'fluids' || cat === 'heavy' ? pick([0x26262a, 0xc02a22, 0xe8b418], own) : pick([0xf2f2ee, 0xf2f2ee, 0x26262a, c, 0xc0c4c8, c], own), lay: Math.floor(F() * 6), motif: pick(S.motifs), brand: pick(S.brands), say: pick(S.says, R), font: pick(S.fonts ?? [SANS, SANS, BOLD]), count: pick([24, 30, 50, 60, 100, 120, 200], R) };
}

function motif(a: Art, d: Design, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2, cy = y + h / 2, r = Math.min(w, h) / 2, c = d.ac;
  switch (d.motif) {
    case 'none': a.print(on(d.bg), x + w * 0.15, cy - h * 0.2, w * 0.7, 3, Math.max(4, h * 0.16), 0.4); break;
    case 'wave': for (let k = 0; k < 3; k++) { const pts: number[] = []; for (let t = 0; t <= 8; t++) pts.push(x + (w * t) / 8, cy + (k - 1) * h * 0.2 + Math.sin(t * 0.7 + k) * h * 0.14); a.line(k === 1 ? d.ac2 : c, Math.max(2, h * (k ? 0.07 : 0.14)), ...pts); } break;
    case 'leaf': for (const e of [-1, 1]) a.dot(e > 0 ? 0x5a9a4a : 0x3e7a3e, cx + e * r * 0.35, cy, r * 0.55, r * 0.25, e * -0.6); break;
    case 'drop': a.dot(c, cx, cy + r * 0.2, r * 0.5); a.poly(c, [cx - r * 0.45, cy, cx, cy - r * 0.9, cx + r * 0.45, cy]); break;
    case 'disc': a.dot(c, cx, cy, r * 0.6); a.ring(on(c), cx, cy, r * 0.45, Math.max(1.5, r * 0.06)); a.rect(on(c), cx - r * 0.25, cy - r * 0.06, r * 0.5, r * 0.12); break;
    case 'dots': for (let k = 0; k < 9; k++) a.dot(k % 2 ? c : d.ac2, x + a.r(0.1, 0.9) * w, y + a.r(0.1, 0.9) * h, r * a.r(0.1, 0.22)); break;
    case 'stripes': for (let k = 0; k < 3; k++) a.poly(k === 1 ? d.ac2 : c, [x + w * (0.2 + k * 0.16), y + h, x + w * (0.4 + k * 0.16), y, x + w * (0.47 + k * 0.16), y, x + w * (0.27 + k * 0.16), y + h]); break;
    case 'grid': for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) a.round(c, x + w * (0.12 + i * 0.2), y + h * (0.15 + j * 0.4), w * 0.15, h * 0.3, 3); break;
    case 'heart': a.dot(c, cx - r * 0.3, cy - r * 0.15, r * 0.38); a.dot(c, cx + r * 0.3, cy - r * 0.15, r * 0.38); a.poly(c, [cx - r * 0.66, cy, cx + r * 0.66, cy, cx, cy + r * 0.8]); break;
    case 'flower':
      for (let f = 0; f < 3; f++) {
        const fx = cx + (f - 1) * w * 0.25, fy = cy + (f % 2 ? -0.2 : 0.2) * r, col = [c, 0xe8b830, d.ac2][f];
        a.dot(0x4a8a3a, fx, fy + r * 0.5, r * 0.3, r * 0.14, 0.5);
        for (let k = 0; k < 5; k++) a.dot(col, fx + Math.cos(k * 1.26) * r * 0.25, fy + Math.sin(k * 1.26) * r * 0.25, r * 0.2);
        a.dot(0xf0d060, fx, fy, r * 0.13);
      }
      break;
    case 'food': {
      const base = d.font === SCRIPT || d.font === SERIF ? 0x5a3020 : a.of([0xd8a040, 0xc8802a, 0x6a3a22, 0xe0b860, 0xd86a2a]);
      a.dot('rgba(0,0,0,.25)', cx, cy + r * 0.55, w * 0.4, r * 0.35);
      for (let k = 0; k < 9; k++) { const col = base !== 0x5a3020 && d.lay % 3 === 2 && a.i % 2 ? a.of(LOUD) : mix(base, 0x3a1a0a, a.r(0, 0.3)); a.ball(col, cx + a.r(-0.32, 0.32) * w, cy + a.r(-0.1, 0.5) * r, r * a.r(0.25, 0.4), r * a.r(0.18, 0.3)); }
      break;
    }
    case 'rotor': a.dot(0x2a2c30, cx, cy, r * 0.98); a.dot(0xa8acb2, cx, cy, r * 0.88); a.ring(0x7a7e84, cx, cy, r * 0.66, r * 0.08); a.dot(0x5a5e64, cx, cy, r * 0.4); a.dot(0x1a1a1c, cx, cy, r * 0.16); for (let k = 0; k < 5; k++) a.dot(0x1a1a1c, cx + Math.cos(k * 1.257) * r * 0.28, cy + Math.sin(k * 1.257) * r * 0.28, r * 0.06); break;
    case 'gear': a.round(0x2a2c30, x + w * 0.1, y, w * 0.8, h, 4); a.ring(0xb8bcc2, cx, cy, r * 0.55, r * 0.3); a.dot(0x8a8e94, cx, cy, r * 0.2); break;
    case 'device': {
      const k = a.i % 3, ink = luma(d.bg) > 0.5 ? 0x2a2c32 : 0xd8dce2;
      if (k === 0) { a.round(ink, cx - r * 0.45, cy - r * 0.9, r * 0.9, r * 1.8, r * 0.15); a.fade(cx - r * 0.38, cy - r * 0.8, r * 0.76, r * 1.6, false, c, dk(c, 0.5)); }
      else if (k === 1) { a.ring(ink, cx, cy, r * 0.65, r * 0.14, r * 0.7, Math.PI, 0); for (const e of [-1, 1]) a.round(ink, cx + e * r * 0.65 - r * 0.18, cy - r * 0.05, r * 0.36, r * 0.7, r * 0.15); }
      else { a.round(ink, cx - r * 0.8, cy - r * 0.5, r * 1.6, r, r * 0.3); a.dot(c, cx + r * 0.5, cy, r * 0.08); }
      break;
    }
    case 'photo': {
      a.fade(x + w * 0.08, y, w * 0.84, h, false, lt(d.ac2, 0.3), dk(d.ac2, 0.35));
      a.round(mix(0x30343a, c, 0.3), cx - w * 0.25, cy - h * 0.15, w * 0.5, h * 0.4, 5); a.round(0x9aa0a8, cx - w * 0.05, cy - h * 0.35, w * 0.3, h * 0.22, 4);
      break;
    }
    default: { const never: never = d.motif; return never; }
  }
}

function label(a: Art, d: Design, cat: Cat, x: number, y: number, w: number, h: number) {
  const ink = on(d.bg), wide = w > h * 1.5, name = d.bg === d.ac ? ink : luma(d.bg) > 0.6 ? dk(d.ac, 0.15) : ink;
  a.clip(x, y, w, h, () => {
    a.rect(d.bg, x, y, w, h);
    const small = (s: string, sx: number, sy: number, m: number, z: number, c = ink) => { if (s) a.say(s, sx, sy, m, z, c, THIN); };
    if (cat === 'cards') {
      motif(a, d, x + w * 0.1, y + h * 0.35, w * 0.8, h * 0.5);
      a.say(d.brand, x + w / 2, y + h * 0.2, w * 0.8, h * 0.13, name, d.font);
      return;
    }
    if (cat === 'school') {
      if (d.lay % 2) { a.g.globalAlpha = 0.5; motif(a, d, x, y, w, h); a.g.globalAlpha = 1; }
      a.rect('rgba(0,0,0,.35)', x, y, w * 0.07, h);
      a.rect(0xf6f4ee, x + w * 0.25, y + h * 0.18, w * 0.55, h * 0.16);
      a.say(d.brand, x + w * 0.525, y + h * 0.24, w * 0.48, h * 0.07, 0x222222);
      small(d.say, x + w * 0.525, y + h * 0.3, w * 0.45, h * 0.035, 0x444444);
      return;
    }
    if (cat === 'rx' && luma(d.bg) < 0.85) {
      a.rect(0xf4f4f0, x + w * 0.08, y + h * 0.15, w * 0.84, h * 0.5);
      a.say(d.brand, x + w / 2, y + h * 0.33, w * 0.76, Math.min(h * 0.2, 18), dk(d.bg, 0.3));
      a.print(0x333333, x + w * 0.16, y + h * 0.48, w * 0.6, 2, 5, 0.5);
      a.say(d.say, x + w / 2, y + h * 0.82, w * 0.7, Math.min(h * 0.14, 12), ink);
      return;
    }
    if (cat === 'rx') {
      a.rect(d.ac, x, y + h * (wide ? 0.56 : 0.5), w, h * (wide ? 0.3 : 0.28)); if (d.lay > 3) a.rect(lt(d.ac, 0.6), x, y, w, h * 0.1);
      if (d.lay % 2) a.rect(d.ac, x, y, w * 0.08, h);
      a.say(d.brand, x + w / 2, y + h * 0.25, w * 0.8, Math.min(h * 0.2, 16), 0x22262c);
      a.say(d.say, x + w / 2, y + h * (wide ? 0.7 : 0.62), w * 0.7, h * 0.1, 0xffffff);
      a.print(0x333333, x + w * 0.14, y + h * (wide ? 0.42 : 0.38), w * 0.5, 2, 5, 0.5);
      a.print(0x333333, x + w * 0.14, y + h * 0.9, w * 0.4, 1, 5, 0.5);
      return;
    }
    if (wide) {
      const L = d.lay % 3;
      if (L === 0) { a.rect(d.ac, x, y + h * 0.72, w, h * 0.28); motif(a, d, x + w * 0.68, y + h * 0.1, w * 0.28, h * 0.58); }
      else if (L === 1) { a.poly(d.ac, [x + w * 0.7, y, x + w, y, x + w, y + h, x + w * 0.6, y + h]); a.rect(d.ac2, x, y, w, h * 0.08); }
      else { a.rect(d.ac, x, y, w * 0.12, h); a.rect(d.ac, x, y + h * 0.86, w, h * 0.14); }
      const tx = x + w * (L === 2 ? 0.55 : 0.36), tw = w * (L === 2 ? 0.75 : 0.58);
      a.say(d.brand, tx, y + h * 0.36, tw, h * 0.32, name, d.font);
      small(d.say, tx, y + h * 0.62, tw * 0.9, h * 0.17);
      if (L === 0) a.print(on(d.ac), x + w * 0.08, y + h * 0.82, w * 0.4, 1, 6, 0.6);
      return;
    }
    const cx = x + w / 2, big = Math.min(h * 0.15, w * 0.3), sm = Math.min(h * 0.075, w * 0.14);
    switch (d.lay) {
      case 0:
        a.rect(d.ac, x, y, w, h * 0.3); a.say(d.brand, cx, y + h * 0.16, w * 0.84, big, on(d.ac), d.font);
        small(d.say, cx, y + h * 0.4, w * 0.84, sm); motif(a, d, x + w * 0.15, y + h * 0.5, w * 0.7, h * 0.32);
        break;
      case 1:
        motif(a, d, x, y + h * 0.55, w, h * 0.45);
        a.say(d.brand, cx, y + h * 0.24, w * 0.86, big, name, d.font); small(d.say, cx, y + h * 0.4, w * 0.84, sm);
        a.rect(d.ac, x, y, w, h * 0.06);
        break;
      case 2:
        a.fade(x, y, w, h, false, d.bg, mix(d.bg, d.ac, 0.55));
        a.say(d.brand, cx, y + h * 0.2, w * 0.86, big, name, d.font); small(d.say, cx, y + h * 0.33, w * 0.84, sm);
        motif(a, d, x + w * 0.1, y + h * 0.45, w * 0.8, h * 0.4);
        break;
      case 3:
        a.rect(d.ac, x, y, w * 0.14, h);
        a.say(d.brand, cx + w * 0.06, y + h * 0.3, w * 0.74, big, name, d.font); small(d.say, cx + w * 0.06, y + h * 0.44, w * 0.72, sm);
        a.print(ink, x + w * 0.24, y + h * 0.58, w * 0.55, 4, Math.max(4, h * 0.05), 0.45);
        a.rect(d.ac2, x + w * 0.14, y + h * 0.84, w, h * 0.16);
        break;
      case 4:
        motif(a, d, x + w * 0.12, y + h * 0.08, w * 0.76, h * 0.38);
        a.round(d.ac, x + w * 0.06, y + h * 0.52, w * 0.88, h * 0.2, 4); a.say(d.brand, cx, y + h * 0.62, w * 0.8, big, on(d.ac), d.font);
        small(d.say, cx, y + h * 0.82, w * 0.84, sm);
        break;
      default:
        a.say(d.brand, cx, y + h * 0.3, w * 0.8, big, name, d.font);
        a.rect(d.ac, x + w * 0.3, y + h * 0.42, w * 0.4, Math.max(2, h * 0.02));
        small(d.say, cx, y + h * 0.52, w * 0.8, sm);
        a.print(ink, x + w * 0.25, y + h * 0.66, w * 0.5, 3, Math.max(4, h * 0.045), 0.4);
        a.rect(d.ac, x, y + h * 0.9, w, h * 0.1);
    }
    if (h > 80 && d.lay !== 1) small(`${d.count} ct`, x + w * 0.78, y + h * 0.93, w * 0.3, sm * 0.8, d.lay >= 3 && d.lay !== 4 ? on(d.ac) : ink);
  });
}

function inside(a: Art, cat: Cat, d: Design, x: number, y: number, w: number, h: number) {
  const cx = x + w / 2, c = d.ac2 === d.bg ? 0x3a3a40 : d.ac2, n = w > 70 ? 3 : 1;
  a.round(mix(d.bg, 0xdfe6ea, 0.6), x, y, w, h, 6);
  for (let k = 0; k < n; k++) {
    const px = x + (w * (k + 0.5)) / n, s = Math.min(w / n, 30);
    switch (cat) {
      case 'oral': a.round(k % 2 ? c : 0x3a9ad0, px - s * 0.14, y + h * 0.05, s * 0.28, h * 0.9, s * 0.14); a.rect(0xffffff, px - s * 0.14, y + h * 0.08, s * 0.28, h * 0.16); break;
      case 'makeup': a.round(0x1e1c1e, px - s * 0.18, y + h * 0.1, s * 0.36, h * 0.8, 3); a.rect(k % 2 ? 0xc8a060 : 0xb83a50, px - s * 0.18, y + h * 0.1, s * 0.36, h * 0.3); break;
      case 'office': case 'school': for (const e of [-1, 1]) a.round(a.of(LOUD), px + e * s * 0.2 - s * 0.12, y + h * 0.08, s * 0.24, h * 0.84, 2); break;
      case 'tech': a.ring(0x2a2c30, cx, y + h / 2, Math.min(w, h) * 0.3, 5); a.round(0x2a2c30, cx - 8, y + h * 0.75, 16, h * 0.15, 2); return;
      case 'bulbs': a.dot(0xfaf6e8, px, y + h * 0.4, s * 0.4, h * 0.25); a.rect(0x9a9ea4, px - s * 0.18, y + h * 0.62, s * 0.36, h * 0.18); break;
      case 'moving': a.ring(0xc8a878, cx, y + h / 2, Math.min(w, h) * 0.3, Math.min(w, h) * 0.2); return;
      case 'deo': a.round(0x3a4a6a, px - s * 0.12, y + h * 0.25, s * 0.24, h * 0.68, 4); a.round(0x8a9098, px - s * 0.38, y + h * 0.1, s * 0.76, h * 0.16, 3); break;
      case 'aid': case 'kitchen': a.round(cat === 'aid' ? 0xe0c0a0 : 0xe8c840, x + w * 0.1, y + h * 0.15, w * 0.8, h * 0.7, 8); a.rect(cat === 'aid' ? 0xf4ece0 : 0x3a8a4a, x + w * 0.1, y + h * 0.4, w * 0.8, h * 0.2); return;
      default: for (let j = 0; j < 4; j++) a.round(j % 2 ? 0x8a8e94 : 0x5a5e64, px - s * 0.3, y + h * (0.1 + j * 0.22), s * 0.6, h * 0.12, 3);
    }
  }
  a.poly('rgba(255,255,255,.3)', [x, y + h * 0.5, x + w, y + h * 0.1, x + w, y + h * 0.25, x, y + h * 0.65]);
}

function item(a: Art, cat: Cat, form: Form, d: Design) {
  const { w, h, g } = a, cx = w / 2;
  const vessel = (top: number, neck: number, shoulder: number, l0 = 0.18, l1 = 0.9) => {
    g.save(); g.beginPath();
    g.moveTo(1, h); g.lineTo(1, top + shoulder); g.quadraticCurveTo(1, top, cx - neck / 2, top); g.lineTo(cx + neck / 2, top); g.quadraticCurveTo(w - 1, top, w - 1, top + shoulder); g.lineTo(w - 1, h); g.closePath(); g.clip();
    a.rect(d.body, 0, top, w, h - top);
    const bh = h - top; label(a, d, cat, 0, top + bh * l0, w, bh * (l1 - l0));
    a.cyl(0, top, w, bh, 0.8);
    g.restore();
  };
  const cap = (cw: number, y: number, ch: number, c = d.cap) => { a.round(c, cx - cw / 2, y, cw, ch, Math.min(4, cw * 0.2)); a.cyl(cx - cw / 2, y, cw, ch, 0.6); };
  const edge = () => { g.strokeStyle = 'rgba(0,0,0,.4)'; g.lineWidth = 3; g.strokeRect(0, 0, w, h); };
  switch (form) {
    case 'battery':
      a.rect(0x1e1f22, 0, 0, w, h); a.rect(0x34363a, 0, 0, w, h * 0.2); a.rect(0xc02a22, w * 0.08, 0, w * 0.14, h * 0.1); a.rect(0x8a8e94, w * 0.78, 0, w * 0.14, h * 0.1);
      a.rect(d.ac === d.bg ? 0xe8b418 : luma(d.bg) < 0.2 ? d.ac : d.bg, w * 0.1, h * 0.32, w * 0.8, h * 0.5);
      a.rect(0x1e1f22, w * 0.14, h * 0.38, w * 0.72, h * 0.38);
      a.say(d.brand, cx, h * 0.52, w * 0.66, h * 0.16, 0xf0f0f0, BOLD); a.say('12V 650 CCA', cx, h * 0.68, w * 0.6, h * 0.09, 0xe8b418); edge(); break;
    case 'filter':
      g.save(); g.beginPath(); g.roundRect(1, 0, w - 2, h, w * 0.15); g.clip();
      a.rect(a.at([0xe06a1a, 0x1f4a8a, 0x2a2a2e, 0xe8e8e4, 0xc02a22]), 0, 0, w, h); a.rect(0x9a9ea4, 0, 0, w, h * 0.1);
      a.say(d.brand, cx, h * 0.45, w * 0.8, h * 0.16, a.i % 5 === 3 ? 0x222222 : 0xffffff, BOLD); a.print(0xffffff, w * 0.2, h * 0.62, w * 0.6, 3, 7, 0.6);
      a.cyl(0, 0, w, h, 0.9); g.restore(); break;
    case 'toolcase': {
      const c = a.at([0xc02a22, 0x2a2a2e, 0xe8b418, 0x2a6a6a, 0x3a3c40]);
      a.rect(c, 0, 0, w, h); a.rect(dk(c, 0.35), 0, h * 0.46, w, h * 0.06);
      for (const e of [0.18, 0.74]) a.rect(0xb8bcc0, w * e, h * 0.4, w * 0.08, h * 0.18);
      a.round(0x1a1a1c, w * 0.36, h * 0.08, w * 0.28, h * 0.1, 5);
      a.say(d.brand, cx, h * 0.75, w * 0.6, h * 0.16, on(c), BOLD);
      for (let k = 1; k < 8; k++) a.rect('rgba(0,0,0,.12)', (w * k) / 8, 0, 4, h);
      edge(); break;
    }
    case 'carton':
      a.rect(a.at([0xb48c5c, 0xa8804e, 0xc09a68]), 0, 0, w, h); a.grain(120, 0.08, 5);
      a.rect('rgba(230,210,170,.5)', w * 0.42, 0, w * 0.16, h * 0.25);
      a.round(0x3a2a1a, w * 0.38, h * 0.3, w * 0.24, Math.min(30, h * 0.12), 12);
      a.say(a.at(['MEDIUM', 'SMALL', 'BOOK BOX', 'FRAGILE']), cx, h * 0.62, w * 0.7, Math.min(50, h * 0.2), 0x4a3420, BOLD);
      a.rect(0xe06a1a, 0, h * 0.82, w, h * 0.08); edge(); break;
    case 'blanket':
      a.rect(a.at([0x2e3e5e, 0x3a4a6a, 0x5a5a60, 0x6a2e2e]), 0, 0, w, h);
      for (let j = 0; j < 4; j++) { a.fade(0, (j * h) / 4, w, h / 4, false, 'rgba(255,255,255,.12)', 'rgba(0,0,0,.35)'); for (let x = 0; x < w; x += 24) a.line('rgba(255,255,255,.15)', 2, x, (j * h) / 4 + 6, x + 12, ((j + 1) * h) / 4 - 6, x + 24, (j * h) / 4 + 6); }
      a.rect(0xe06a1a, w * 0.4, 0, w * 0.2, h); break;
    case 'bin': {
      const c = a.at([0x2a5a9a, 0xc8ccd0, 0xb83a3a, 0xd8a820, 0x3a7a5a]);
      a.rect(dk(c, 0.5), 0, 0, w, h);
      for (let k = 0; k < 4; k++) { a.rect(k % 2 ? 0xf0f0ec : d.ac, 8 + (k * (w - 16)) / 4, 8 + (k % 2) * 8, (w - 16) / 4 - 4, h * 0.5); }
      a.rect(c, 0, h * 0.4, w, h * 0.6); a.rect(0xf6f6f2, w * 0.25, h * 0.55, w * 0.5, h * 0.28); a.say(d.brand, cx, h * 0.69, w * 0.44, 14, 0x222222); edge(); break;
    }
    case 'box': label(a, d, cat, 0, 0, w, h); a.fade(0, 0, w, h, true, 'rgba(0,0,0,.12)', 'rgba(255,255,255,.06)', 'rgba(0,0,0,.14)'); edge(); break;
    case 'tray':
      a.rect(dk(d.bg, 0.55), 0, 0, w, h);
      for (let k = 0; k < 6; k++) { a.round(k % 2 ? d.bg : mix(d.bg, d.ac, 0.3), 4 + (k * (w - 8)) / 6, 6 + (k % 3) * 3, (w - 8) / 6 - 3, h * 0.6, 3); a.rect(d.ac, 8 + (k * (w - 8)) / 6, h * 0.25, (w - 8) / 6 - 11, h * 0.1); }
      label(a, d, cat, 0, h * 0.5, w, h * 0.5); edge(); break;
    case 'card':
      a.rect(d.bg, 0, 0, w, h); a.rect(d.ac, 0, 0, w, h * 0.24);
      a.round(0x2a2a2a, cx - Math.min(10, w * 0.15), h * 0.03, Math.min(20, w * 0.3), 5, 2.5);
      a.say(d.brand, cx, h * 0.15, w * 0.86, Math.min(h * 0.1, 20), on(d.ac), d.font);
      inside(a, cat, d, w * 0.12, h * 0.3, w * 0.76, h * 0.56);
      a.say(d.say, cx, h * 0.93, w * 0.86, h * 0.06, on(d.bg), THIN); edge(); break;
    case 'bag':
      label(a, { ...d, lay: d.lay === 3 || d.lay === 5 ? 2 : d.lay }, cat, 0, 0, w, h);
      for (const y of [0, h * 0.94]) { a.rect('rgba(0,0,0,.18)', 0, y, w, h * 0.06); for (let x = 0; x < w; x += 6) a.rect('rgba(255,255,255,.12)', x, y, 2, h * 0.06); }
      a.fade(0, 0, w, h, true, 'rgba(0,0,0,.4)', 'rgba(255,255,255,.18)', 'rgba(0,0,0,0)', 'rgba(0,0,0,.05)', 'rgba(0,0,0,.42)');
      a.poly('rgba(255,255,255,.12)', [w * 0.1, h * 0.1, w * 0.3, h * 0.08, w * 0.18, h * 0.7]); break;
    case 'rolls': {
      const n = Math.max(2, Math.round(w / 105)), rows = h > 180 && cat === 'tissue' && w > 280 ? 2 : 1, c = cat === 'moving' ? 0xd8e0e4 : 0xf6f6f2;
      a.rect(dk(c, 0.2), 0, 0, w, h);
      for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) { a.rect(c, (i * w) / n + 1, (j * h) / rows + 1, w / n - 2, h / rows - 2); a.cyl((i * w) / n, (j * h) / rows, w / n, h / rows, 0.45); }
      label(a, { ...d, bg: luma(d.bg) > 0.85 ? d.ac : d.bg, ac: luma(d.bg) > 0.85 ? 0xffffff : d.ac }, cat, 0, h * 0.3, w, h * 0.42);
      a.fade(0, 0, w, h, true, 'rgba(0,0,0,.15)', 'rgba(255,255,255,.15)', 'rgba(0,0,0,.15)'); break;
    }
    case 'pill': cap(w * 0.72, 0, h * 0.17); vessel(h * 0.15, w * 0.66, h * 0.12, 0.2, 0.9); break;
    case 'jar': vessel(h * 0.28, w, 2, 0.15, 0.88); cap(w, 0, h * 0.32); break;
    case 'bottle': cap(w * 0.42, 0, h * 0.13); vessel(h * 0.12, w * 0.4, h * (d.lay % 2 ? 0.2 : 0.1), d.lay % 2 ? 0.28 : 0.18, 0.9); break;
    case 'pump': a.rect(d.cap, cx - 4, h * 0.04, 8, h * 0.12); a.round(d.cap, cx - w * 0.15, 0, w * 0.55, h * 0.05, 3); cap(w * 0.4, h * 0.13, h * 0.08); vessel(h * 0.2, w * 0.4, h * 0.08); break;
    case 'aerosol': cap(w * 0.86, 0, h * 0.2, d.cap); vessel(h * 0.18, w * 0.86, h * 0.05, 0.06, 0.97); break;
    case 'can': vessel(h * 0.08, w, 6, 0.12, 0.95); cap(w, 0, h * (cat === 'deo' ? 0.28 : 0.1)); break;
    case 'tube':
      g.save(); g.beginPath(); g.moveTo(0, 0); g.lineTo(w, 0); g.lineTo(w * 0.84, h * 0.86); g.lineTo(w * 0.16, h * 0.86); g.closePath(); g.clip();
      label(a, d, cat, 0, 0, w, h * 0.86); a.rect('rgba(0,0,0,.15)', 0, 0, w, h * 0.05); a.cyl(0, 0, w, h, 0.6); g.restore();
      cap(w * 0.66, h * 0.85, h * 0.15); break;
    case 'spray':
      a.round(d.cap, cx - w * 0.2, 0, w * 0.62, h * 0.09, 6); a.poly(d.cap, [cx + w * 0.15, h * 0.08, cx + w * 0.3, h * 0.08, cx + w * 0.36, h * 0.2, cx + w * 0.26, h * 0.2]);
      cap(w * 0.3, h * 0.08, h * 0.1); vessel(h * 0.17, w * 0.3, h * 0.25, 0.35, 0.93); break;
    case 'jug':
      g.save(); g.beginPath(); g.moveTo(1, h); g.lineTo(1, h * 0.3); g.lineTo(w * 0.12, h * 0.1); g.lineTo(w * 0.45, h * 0.1); g.lineTo(w - 1, h * 0.22); g.lineTo(w - 1, h); g.closePath();
      g.rect(w * 0.68, h * 0.27, w * 0.16, h * 0.16); g.clip('evenodd');
      a.rect(d.body, 0, 0, w, h); label(a, d, cat, w * 0.06, h * 0.47, w * 0.88, h * 0.46); a.cyl(0, 0, w, h, 0.6); g.restore();
      a.round(d.cap, w * 0.14, 0, w * 0.26, h * 0.11, 3); break;
    default: { const never: never = form; return never; }
  }
}

function group(g: G, cat: Cat, q: Group, px: number, x0: number, foot: number, stamp?: G) {
  const d = design(cat, q.i, q.form), W = q.w * 1000, H = q.h * 1000, s = px / 1000;
  const one = (c: G, x: number, y: number) => {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.beginPath(); c.rect(0, 0, W, H); c.clip();
    item(new Art(c, W, H, q.i, makeRng(q.i + 1, cat)), cat, q.form, d);
    c.restore();
  };
  const pw = q.w * px, ph = q.h * px, many = stamp && q.n * q.up > 1 && pw <= 256 && ph <= 256;
  if (many) { stamp.clearRect(0, 0, 256, 256); one(stamp, 0, 0); }
  for (let i = 0; i < q.n; i++) for (let j = 0; j < q.up; j++) {
    const x = x0 + (q.x + i * q.w) * px, y = foot - (j + 1) * ph;
    if (many) g.drawImage(stamp.canvas, 0, 0, pw, ph, x, y, pw, ph); else one(g, x, y);
  }
}

export function paintRetail(g: G, spare?: G): void { const it = paintRetailSteps(g, spare); for (;;) { const s = it.next(); if (s.done) return s.value; } }
export function* paintRetailSteps(g: G, spare?: G): Generator<void, void> {
  const c = spare || typeof document === 'undefined' ? undefined : document.createElement('canvas');
  if (c) c.width = c.height = 256;
  const stamp = spare ?? c?.getContext('2d') ?? undefined;
  for (let t = 0; t < 2; t++) {
    g.save(); g.translate(t * 1024 + 3, RETAIL.tagY);
    const a = new Art(g, 1000, 32, t, makeRng(t + 2, 'tags'));
    a.rect(0xd8d8d4, 0, 0, 1000, 32);
    for (let k = 0; k < 6; k++) { const x = 20 + k * 165; a.rect(t && k % 3 === 1 ? 0xf0d040 : 0xffffff, x, 4, 90, 24); a.say(`$${Math.floor(a.r(1, 16))}.99`, x + 45, 17, 80, 18, 0x111111); }
    g.restore();
  }
  yield;
  paintWear(g);
  yield;
  for (const r of RETAIL.runs) for (const q of r.groups) { group(g, r.cat, q, r.px, r.x, r.y + r.h * r.px, stamp); yield; }
}
