import type { Branded } from './brand-logos/apply.ts';
import type { MarkKey } from './brand-logos/marks.ts';
import type { BrandLayout } from './brand-logos/sign.ts';
import type { FontKey, IconKey, Kind, SignKind } from './style.ts';

export { applyBrand } from './brand-logos/apply.ts';
export { drawBrandMark, drawBrandSign } from './brand-logos/sign.ts';

export interface BrandLook {
  fg: string; bg: string; accent?: string; font?: FontKey; kind?: Kind;
  sign?: SignKind; casing?: 'upper' | 'lower' | 'asis'; icon?: IconKey; track?: number;
  text?: string; sub?: string;
  mark?: MarkKey;   spelled?: string; layout?: BrandLayout;
}

type Row = [pattern: string, fg: string, bg: string, font: FontKey, opts?: string, extra?: { mark?: MarkKey; spelled?: string; text?: string; sub?: string; look?: BrandLayout }];


function options(o: string): Partial<BrandLook> {
  const r: Partial<BrandLook> = {};
  for (const p of o.split(' ')) {
    const [k, v] = [p[0], p.slice(2)];
    if (!v) continue;
    if (k === 'k') r.kind = v as Kind; else if (k === 's') r.sign = v as SignKind; else if (k === 'a') r.accent = v;
    else if (k === 'c') r.casing = v as BrandLook['casing']; else if (k === 'i') r.icon = v as IconKey; else if (k === 't') r.track = +v;
  }
  return r;
}

const ROWS: Row[] = [
  ['starbucks', '#ffffff', '#006241', 'geo', 'k:cafe c:upper t:0.08 a:#1e3932 s:channel', { mark: 'starbucks' }],
  ['dunkin', '#ff671f', '#ffffff', 'round', 'k:cafe a:#da1884 c:upper s:channel', { text: "DUNKIN'" }],
  ['7 brew|seven brew', '#e91d2d', '#ffffff', 'black', 'k:cafe c:upper s:channel a:#2d78b3', { text: 'SEVEN BREW', sub: 'Drive Thru Coffee', look: { parts: [['SEVEN ', ''], ['BREW', '#111111|#ffffff']], between: ['sevenbrew', '7B'] } }],
  ['dutch bros', '#ffffff', '#006098', 'geo', 'k:cafe c:upper t:0.02 a:#f6b21a s:channel', { mark: 'windmill', text: 'DUTCH BROS', sub: 'Coffee', look: { subFont: 'script', stripes: ['#f6b21a', '#d2232a', '#f4f4f4'] } }],
  ['cotti( coffee)?', '#ffffff', '#a32236', 'geo', 'k:cafe c:upper t:0.04 a:#111111 s:channel', { mark: 'cotti', text: 'COTTI', sub: 'Coffee' }],
  ['espresso royale', '#4a1f10', '#edeae5', 'slab', 'k:cafe c:upper t:0.03 a:#e8821a s:painted'],
  ['caffe bene', '#f1e6cf', '#5a3a26', 'serif', 'k:cafe c:lower a:#1b1b1d s:channel'],
  ['mad goat( coffee)?', '#ffffff', '#221e1f', 'fat', 'k:cafe c:upper s:lightbox', { mark: 'goat', text: 'MAD GOAT COFFEE' }],
  ['sinclaires coffee', '#f1eae4', '#515b52', 'vintage', 'k:cafe c:asis a:#a76d61 s:letters b:1', { text: "Sinclaire's Coffee" }],
  ['yummy future', '#24456e', '#e9ecef', 'geo', 'k:cafe a:#2f5f9a c:upper s:channel'],
  ['caribou coffee', '#f3e9d2', '#3e2a20', 'slab', 'k:cafe c:upper a:#0072bc', { mark: 'antlers' }],
  ['kung fu tea', '#ffffff', '#111111', 'bebas', 'k:boba c:upper t:0.03 a:#ea0b42 s:channel', { mark: 'kungfu', text: 'KUNG FU TEA', look: { parts: [['KUNG FU ', '#ea0b42'], ['TEA', '']], after: true } }],
  ['chatime', '#ffffff', '#5c2d91', 'hand', 'k:boba c:asis a:#ffcc00', { mark: 'sun' }],
  ['latea', '#ffffff', '#502d1a', 'round', 'k:boba c:lower a:#91d443 s:channel', { mark: 'latea', text: 'latea', sub: 'Bubble Lounge' }],
  ['sticky rice', '#4f5859', '#c9c4ae', 'serif', 'k:asian c:asis s:channel b:1'],
  ['thai fusion', '#ffffff', '#1a1a1c', 'round', 'k:asian c:upper a:#fd0002 s:painted b:1'],
  ['moge tee', '#b5845a', '#ffffff', 'round', 'k:boba c:upper t:0.06 s:channel', { text: 'MÖGE TEE', sub: '愿茶' }],
  ['matcha en', '#6aa335', '#ffffff', 'vintage', 'k:boba c:asis a:#4f8a3c s:channel', { text: 'Matcha En', sub: '抹茶の縁' }],
  ['smoothie king', '#e31c24', '#ffffff', 'italic', 'k:cafe c:upper a:#111111 s:channel', { mark: 'crown' }],
  ['tropical smoothie', '#ffffff', '#1f7a4d', 'round', 'k:cafe c:asis a:#f7941d s:channel', { mark: 'palm' }],
  ['insomnia cookies', '#f0e9e0', '#3b0055', 'round', 'k:bakery c:lower a:#bd99fb s:channel', { mark: 'cookiemoon' }],
  ['crumbl( cookies)?', '#111111', '#f6c0cf', 'round', 'k:bakery c:lower a:#ffffff s:channel', { text: 'crumbl' }],
  ['baskin robbins', '#ffffff', '#4a2c2a', 'geo', 'k:dessert c:upper a:#e2457f s:channel', { mark: 'br', text: 'BASKIN ROBBINS' }],
  ['dairy queen|dq grill|dq', '#ffffff', '#ee3e42', 'serif', 'k:dessert c:upper a:#0079c1 s:lightbox x:1', { text: 'DQ', look: { arcs: ['#f8a94f', '#0079c1'] } }],
  ['cold stone', '#f5e6c8', '#b5121b', 'fat', 'k:dessert c:upper a:#111111', { text: 'COLD STONE', sub: 'Creamery' }],
  ['orange leaf', '#ffffff', '#f47920', 'round', 'k:dessert c:lower a:#8dc63f i:leaf'],
  ['meet fresh', '#ffffff', '#b5654a', 'geo', 'k:dessert c:asis a:#f2d6d0'],
  ['main scoop', '#ffffff', '#000000', 'serif', 'k:dessert c:asis a:#d39f5c s:painted'],
  ['fannie may', '#ac1a2d', '#ffffff', 'vintage', 'k:dessert c:asis s:channel'],
  ['einstein br(o|other)?s|einstein bagels', '#493628', '#f1b511', 'cond', 'k:bakery c:upper a:#1a1a1a s:channel', { mark: 'einstein' }],
  ['auntie annes', '#ffc72c', '#005596', 'round', 'k:fastfood c:asis a:#ffc72c', { mark: 'pretzel' }],
  ['edible arrangements|edible', '#ffffff', '#e31837', 'round', 'k:store c:lower x:1', { text: 'edible' }],
  ['mcdonalds', '#ffffff', '#2b2b2b', 'soft', 'k:fastfood c:asis a:#ffbc0d s:channel', { mark: 'arches', text: "McDonald's" }],
  ['burger king', '#d62300', '#f5ebdc', 'fat', 'k:fastfood c:upper a:#ff8732 s:lightbox', { mark: 'buns' }],
  ['wendys', '#e2203d', '#ffffff', 'hand', 'k:fastfood c:asis a:#199fda', { text: "Wendy's" }],
  ['taco bell', '#ffffff', '#702082', 'soft', 'k:fastfood c:upper t:0.06 a:#38096c s:channel', { mark: 'tacobell' }],
  ['kfc|kentucky fried', '#ffffff', '#e4002b', 'serif', 'k:fastfood c:upper t:0 a:#111111 s:channel', { text: 'KFC', look: { skew: 0.14, bars: '#ffffff' } }],
  ['arbys', '#d71921', '#ffffff', 'fat', 'k:fastfood c:asis s:channel', { mark: 'hat', text: "Arby's" }],
  ['culvers', '#ffffff', '#155195', 'vintage', 'k:fastfood c:asis a:#a9c6e6 s:lightbox', { text: "Culver's" }],
  ['steak n shake|steak and shake', '#c8102e', '#f2f2ee', 'vintage', 'k:fastfood c:asis a:#151515 s:channel', { mark: 'winged', text: "Steak 'n Shake" }],
  ['chick fil a', '#dd0033', '#ffffff', 'vintage', 'k:fastfood c:asis a:#000000 s:channel', { text: 'Chick-fil-A' }],
  ['raising canes', '#ffffff', '#d71c2e', 'script', 'k:fastfood c:asis a:#ffdd00 s:channel', { text: "Raising Cane's", sub: 'Chicken Fingers', look: { parts: [['Raising ', '#ffdd00'], ["Cane's", '']], shadow: '#111111' } }],
  ['daves hot chicken', '#111111', '#ffffff', 'slab', 'k:fastfood c:upper a:#d81f26 s:channel', { mark: 'daves' }],
  ['atomic wings', '#ef5021', '#ffffff', 'italic', 'k:fastfood c:upper a:#044f7c s:channel', { mark: 'atom' }],
  ['wingstop', '#ffffff', '#006938', 'cond', 'k:fastfood c:upper a:#c0c0c0 s:channel', { mark: 'wings', text: 'WING·STOP' }],
  ['harolds chicken', '#ffffff', '#d2232a', 'marker', 'k:fastfood c:upper a:#ffd100 s:lightbox', { text: "HAROLD'S CHICKEN" }],
  ['panda express', '#ffffff', '#111111', 'geo', 'k:fastfood c:upper t:0.03 a:#c8102e s:lightbox', { mark: 'panda', text: 'PANDA EXPRESS' }],
  ['sarku japan', '#ee3032', '#ffffff', 'round', 'k:fastfood c:asis a:#111111', { mark: 'sarku', text: 'Sarku japan', look: { parts: [['Sarku ', ''], ['japan', '', 'thin']] } }],
  ['teriyaki madness|tmad', '#d71920', '#111111', 'black', 'k:fastfood c:upper a:#ecaf23', { mark: 'flame', text: 'TERIYAKI', sub: 'Madness' }],
  ['subway', '#009743', '#ffffff', 'round', 'k:fastfood c:upper t:-0.01 a:#ffcb08 s:channel', { text: 'SUBWAY', look: { parts: [['SUB', '#ffcb08'], ['WAY', '#009743|#ffffff']], arrows: true } }],
  ['jimmy johns', '#ffffff', '#111111', 'fat', 'k:fastfood c:upper a:#ef1530 s:channel', { mark: 'jj', spelled: 'JJ', text: "JIMMY JOHN'S", sub: 'Sandwiches' }],
  ['jersey mikes', '#ee2e24', '#15487c', 'script', 'k:fastfood c:asis a:#ffffff s:channel', { text: "Jersey Mike's", sub: 'Subs', look: { outline: '#ffffff' } }],
  ['potbelly', '#111111', '#f5b21e', 'fat', 'k:fastfood c:upper a:#456654 s:channel', { mark: 'stove', text: 'POTBELLY', sub: 'Sandwich Shop' }],
  ['quiznos', '#b4ee2a', '#1c1f24', 'fat', 'k:fastfood c:upper a:#ffffff', { text: 'QUIZNOS' }],
  ['mcalisters', '#ffffff', '#8c1d24', 'slab', 'k:fastfood c:asis a:#d4a017', { text: "McAlister's", sub: 'Deli' }],
  ['blimpie', '#ffd100', '#00a650', 'round', 'k:fastfood c:asis', { text: 'Blimpie' }],
  ['pita pit', '#ffffff', '#0e5265', 'black', 'k:fastfood c:asis a:#c8d339', { text: 'Pita Pit' }],
  ['fat sandwich company', '#1a346b', '#ffffff', 'slab', 'k:fastfood c:upper a:#dc512c s:painted', { mark: 'fatf' }],
  ['chipotle', '#ffffff', '#a81612', 'soft', 'k:fastfood c:upper t:0.06 a:#451400 s:lightbox', { mark: 'chipotle', text: 'CHIPOTLE' }],
  ['qdoba', '#ef9600', '#ffffff', 'black', 'k:fastfood c:upper a:#005671 s:channel', { text: 'QDOBA', sub: 'Mexican Eats' }],
  ['moes southwest|moes', '#242021', '#ffffff', 'round', 'k:fastfood c:asis a:#d54006 s:channel x:1', { text: 'MOEs', sub: 'Southwest Grill' }],
  ['noodles (and|n) company', '#ffffff', '#c41230', 'round', 'k:fastfood c:asis a:#f7b41a s:channel', { mark: 'noodle', text: 'noodles & COMPANY' }],
  ['dominos', '#ffffff', '#006491', 'round', 'k:pizza c:asis a:#e31837 s:channel', { mark: 'domino', text: "Domino's" }],
  ['papa johns', '#e60000', '#ffffff', 'round', 'k:pizza c:upper t:-0.02 a:#214b2e s:channel', { text: 'PAPA JOHNS', look: { skew: 0.08 } }],
  ['papa murphys', '#e4002b', '#ffffff', 'geo', 'k:pizza c:upper a:#2d5d2a'],
  ['little caesars', '#ffffff', '#ff6000', 'slab', 'k:pizza c:asis a:#111111 s:channel'],
  ['jets pizza', '#000000', '#ffffff', 'black', 'k:pizza c:upper a:#ed2024 s:channel', { text: "JET'S PIZZA", look: { parts: [["JET'S ", '#ed2024'], ['PIZZA', '']], stripes: ['#00a550', '#ed2024'] } }],
  ['rosatis', '#d3262c', '#ffffff', 'fat', 'k:pizza c:upper a:#1a9447 s:channel', { text: "ROSATI'S", sub: 'Authentic Chicago Pizza' }],
  ['papa dels', '#111111', '#ffffff', 'fat', 'k:pizza c:upper a:#f2cf1d s:channel', { mark: 'papadel', text: "PAPA DEL'S", sub: 'Pizza Factory' }],
  ['monicals', '#a56fc0', '#ffffff', 'round', 'k:pizza c:upper a:#3c9a4a', { mark: 'tomato', text: "MONICAL'S PIZZA", look: { outline: '#4a2466' } }],
  ['donatos', '#ffffff', '#d71921', 'slab', 'k:pizza c:upper a:#111111', { text: 'DONATOS' }],
  ['sbarro', '#fbf3e4', '#bc1e2d', 'geo', 'k:pizza c:upper a:#111111', { mark: 'slice' }],
  ['blaze pizza', '#ffffff', '#f26522', 'cond', 'k:pizza c:upper a:#ffc20e', { mark: 'flame' }],
  ['mod pizza', '#ffffff', '#c1272d', 'cond', 'k:pizza c:upper'],
  ['d p dough', '#ffffff', '#231f20', 'slab', 'k:fastfood c:upper a:#db272a s:channel', { text: 'D.P. DOUGH' }],
  ['panera', '#f4efe1', '#4c8b2b', 'serif', 'k:cafe c:asis a:#3c2f1f', { text: 'Panera', sub: 'Bread' }],
  ['perkins', '#ffffff', '#2b544b', 'vintage', 'k:restaurant c:asis a:#efda17 s:channel x:1', { text: 'Perkins', sub: 'American Food Co.' }],
  ['houlihans', '#c8102e', '#ffffff', 'serif', 'k:restaurant c:asis a:#8a4a38 s:channel', { sub: 'Restaurant & Bar' }],
  ['tgi fridays', '#ffffff', '#d2232a', 'black', 'k:restaurant c:upper', { look: { bars: '#b01a22' } }],
  ['biaggis', '#ffffff', '#3e1707', 'classic', 'k:restaurant c:upper t:0.12 a:#bd985f s:channel', { text: "BIAGGI'S", sub: 'Ristorante Italiano' }],
  ['mia zas', '#e4c16a', '#1d1c1c', 'serif', 'k:restaurant c:asis a:#8b5b48 s:channel', { text: "Mia Za's" }],
  ['nando milano', '#ffffff', '#1a1a1a', 'serif', 'k:restaurant c:asis t:0.06 a:#ec2430 s:painted', { text: 'NANDO milano', sub: 'Trattoria', look: { parts: [['NANDO ', ''], ['milano', '', 'script']] } }],
  ['baxters american grille', '#ffffff', '#141418', 'vintage', 'k:restaurant c:asis a:#d4b42a s:lightbox', { text: 'Baxters', sub: 'American Grille', look: { subFont: 'vintage' } }],
  ['merry anns', '#ffffff', '#243f9e', 'serif', 'k:restaurant c:asis a:#e8322e s:lightbox', { text: "MERRY ANN'S Diner", look: { parts: [["MERRY ANN'S ", ''], ['Diner', '', 'script']], rules: '#e8322e' } }],
  ['smith burger', '#2e2e30', '#ffffff', 'slab', 'k:fastfood c:upper a:#2f6b35 s:lightbox', { text: 'SMITH BURGER CO.' }],
  ['black dog', '#3a1a10', '#f5a623', 'marker', 'k:restaurant c:upper a:#d8261c s:painted x:1', { text: 'BLACK DOG', sub: 'Smoke & Ale House' }],
  ['brothers bar( and grill)?|its brothers( bar and grill)?', '#f0d04c', '#262424', 'fat', 'k:bar c:upper a:#d9a04a s:channel', { text: 'BROTHERS', sub: 'Bar & Grill' }],
  ['dottys', '#ef3e33', '#ffffff', 'vintage', 'k:bar c:asis a:#231f20 s:channel x:1', { text: "Dotty's" }],
  ['cracked', '#f2eee4', '#b89a72', 'geo', 'k:restaurant c:asis a:#e3b53f s:channel x:1'],
  ['forage kitchen', '#ffffff', '#111111', 'thin', 'k:fastfood c:upper t:0.14 s:channel', { mark: 'forage' }],
  ['burrito king', '#e9c25a', '#1e1b19', 'slab', 'k:fastfood c:upper a:#6d4a3a s:lightbox', { text: 'BURRITO KING' }],
  ['maize mexican grill|maize at the station|maize food truck|maize', '#ffffff', '#121212', 'serif', 'k:fastfood c:asis a:#dbaf42 s:channel x:1', { mark: 'maize', text: 'Maize', sub: 'Mexican Grill' }],
  ['bb q( olive)? chicken', '#111111', '#ffffff', 'italic', 'k:asian c:asis a:#e31837 s:channel', { text: 'bb.q CHICKEN', look: { parts: [['bb.q', '#e31837', 'black'], [' CHICKEN', '', 'serif']] } }],
  ['cm chicken|choong man chicken', '#ffffff', '#111111', 'black', 'k:asian c:upper a:#cd0021 s:channel', { mark: 'seal', text: 'CM CHICKEN' }],
  ['so gong dong|sgd tofu|sgd korean', '#ffffff', '#231f20', 'geo', 'k:asian c:asis a:#db3a32 s:channel', { mark: 'sgd', text: 'So Gong Dong', sub: 'Korean Tofu' }],
  ['yangguofu|ygf malatang', '#ffffff', '#f27b0b', 'geo', 'k:asian c:upper a:#31b17c s:channel', { text: 'YGF MALATANG' }],
  ['zhang liang', '#ffffff', '#33363a', 'italic', 'k:asian c:upper a:#ef5922 s:channel', { text: 'ZHANG LIANG MALATANG', sub: '张亮麻辣烫', look: { parts: [['ZHANG LIANG ', ''], ['MALATANG', '#ef5922']] } }],
  ['shi miao dao|ten seconds yunnan', '#111111', '#ffffff', 'geo', 'k:asian c:asis a:#d6092a s:channel', { mark: 'tenseconds', text: 'Ten Seconds', sub: 'Yunnan Rice Noodle' }],
  ['kajiken', '#ffffff', '#111111', 'soft', 'k:asian c:upper t:0.14 a:#b3203a s:channel', { text: 'KAJIKEN', sub: '歌志軒' }],
  ['target', '#cc0000', '#ffffff', 'geo', 'k:grocery c:lower t:0 s:channel x:1', { mark: 'bullseye' }],
  ['walgreens', '#e31837', '#ffffff', 'script', 'k:pharmacy c:asis a:#35393d s:channel'],
  ['cvs', '#cc0000', '#ffffff', 'black', 'k:pharmacy c:asis s:channel', { mark: 'heart', text: 'CVS pharmacy', look: { parts: [['CVS ', ''], ['pharmacy', '', 'soft']] } }],
  ['county market', '#ffffff', '#d2232a', 'black', 'k:grocery c:upper a:#3a8a3f'],
  ['niemanns', '#c8352a', '#ffffff', 'vintage', 'k:grocery c:asis a:#4f4a4c s:channel', { text: 'Niemanns' }],
  ['fresh international market', '#ffffff', '#a8806a', 'cond', 'k:grocery c:lower a:#6faa45 s:channel', { mark: 'sprout', text: 'fresh international market', sub: '華夏超市' }],
  ['dollar general', '#111111', '#fff200', 'black', 'k:store c:upper a:#111111 s:lightbox'],
  ['circle k', '#ffffff', '#da291c', 'geo', 'k:convenience c:upper a:#f58220 s:lightbox', { mark: 'circlek', spelled: 'K', text: 'CIRCLE', look: { after: true, stripes: ['#f58220'] } }],
  ['mobil', '#0066b3', '#ffffff', 'geo', 'k:fuel c:asis a:#ed1b2d s:lightbox x:1', { text: 'Mobil', look: { parts: [['M', '#0066b3'], ['o', '#ed1b2d'], ['bil', '#0066b3']] } }],
  ['exxon', '#e31837', '#ffffff', 'geo', 'k:fuel a:#0c479d'],
  ['marathon', '#ee193a', '#ffffff', 'geo', 'k:fuel c:upper a:#14479e s:lightbox x:1', { mark: 'marathon', text: 'MARATHON' }],
  ['at and t', '#000000', '#ffffff', 'geo', 'k:electronics c:asis a:#00a8e0 s:channel', { mark: 'att', text: 'AT&T' }],
  ['total wireless|total by verizon', '#ffffff', '#0b2e3a', 'geo', 'k:electronics c:asis a:#00b5ad', { text: 'Total Wireless' }],
  ['verizon', '#ee0000', '#ffffff', 'geo', 'k:electronics c:lower a:#f8c300 s:channel', { text: 'verizon', look: { glow: '#f8c300' } }],
  ['metro by t mobile|metropcs', '#ffffff', '#46196e', 'geo', 'k:electronics'],
  ['t mobile', '#e20074', '#ffffff', 'geo', 'k:electronics c:asis a:#414042', { mark: 'tmobile' }],
  ['h and m|hennes and mauritz', '#e50010', '#ffffff', 'marker', 'k:apparel c:upper x:1', { text: 'H&M' }],
  ['jack wills', '#ffffff', '#2b3340', 'soft', 'k:apparel c:upper t:0.14 s:channel'],
  ['dicks sporting goods', '#ffffff', '#006554', 'black', 'k:apparel c:upper a:#f47920', { mark: 'ball', text: "DICK'S", sub: 'Sporting Goods' }],
  ['gameday spirit', '#1c222e', '#c3c6c8', 'geo', 'k:apparel c:asis a:#ff5f05 s:channel', { text: 'Gameday Spirit' }],
  ['underground printing', '#ece8df', '#19191b', 'serif', 'k:service c:asis a:#7d5344 s:channel'],
  ['do it best', '#ffffff', '#e02826', 'fat', 'k:store c:asis a:#ffcf01 s:lightbox', { text: 'Do it Best', look: { parts: [['Do it ', ''], ['Best', '#ffcf01|#b8860b']] } }],
  ['habitat( for humanity)? restore|habitat for humanity|restore', '#2560b2', '#ffffff', 'cond', 'k:store c:asis a:#57a84a x:1 s:channel', { mark: 'habitat', text: 'ReStore', sub: 'Habitat for Humanity', look: { parts: [['ReSt', ''], ['o', '#57a84a'], ['re', '']] } }],
  ['ten thousand villages', '#f5ecd8', '#6b2c5f', 'serif', 'k:store c:asis a:#e07b39'],
  ['cash america', '#ffffff', '#1b3f8b', 'geo', 'k:store c:upper a:#f2b705 s:lightbox', { text: 'CASH AMERICA PAWN' }],
  ['pawn king', '#c0262d', '#ffffff', 'serif', 'k:store c:upper a:#2b4f8c s:lightbox', { mark: 'goldcrown' }],
  ['nuera', '#c9793a', '#19191b', 'geo', 'k:smoke c:asis a:#a89878 s:channel', { text: 'nuEra' }],
  ['sunnyside( cannabis)?( dispensary)?', '#e8692a', '#ffffff', 'soft', 'k:smoke c:asis a:#3a332e s:channel x:1', { text: 'Sunnyside*' }],
  ['j ?b hawks', '#f90c14', '#000000', 'black', 'k:smoke c:upper a:#ffffff s:channel', { text: 'JB HAWKS', sub: 'Discount Tobacco and Vape', look: { outline: '#ffffff' } }],
  ['digiso', '#ffffff', '#c8517a', 'soft', 'k:store c:upper s:channel i:bag', { text: 'DIGISO' }],
  ['ebisu', '#b02e3d', '#ffffff', 'black', 'k:store c:upper s:channel x:1', { text: 'EBISU', sub: 'Life Store' }],
  ['patricias', '#f40012', '#ffffff', 'serif', 'k:store c:asis a:#8c8c8c s:channel x:1', { text: "Patricia's", look: { shadow: '#8c8c8c' } }],
  ['lovers playground', '#e12b40', '#ffffff', 'cond', 'k:store c:asis a:#222222 s:lightbox', { mark: 'lovers', text: 'lovers PLAYGROUND', look: { parts: [['lovers ', '', 'script'], ['PLAYGROUND', '']] } }],
  ['usps|u s postal|us post office|post office|united states post(al| office)', '#ffffff', '#004b87', 'geo', 'k:service c:asis a:#e71921 s:letters', { mark: 'usps' }],
  ['u haul', '#000000', '#ffffff', 'black', 'k:service c:upper t:0.02 a:#f06d26 s:channel', { text: 'U-HAUL', look: { stripes: ['#f06d26'] } }],
  ['amtrak', '#327394', '#ffffff', 'soft', 'k:service c:upper t:0.12 s:letters', { mark: 'amtrak' }],
  ['auto ?zone', '#d52b1e', '#ffffff', 'italic', 'k:auto c:asis a:#f37f00 s:channel', { mark: 'speed', text: 'AutoZone' }],
  ['car ?x', '#111111', '#ffd100', 'black', 'k:auto c:asis s:channel', { text: 'carX', sub: 'Tire & Auto' }],
  ['midas', '#000000', '#f5ec07', 'italic', 'k:auto c:upper s:channel x:1 a:#c11329'],
  ['napa', '#ffc72c', '#002d72', 'italic', 'k:auto c:upper x:1', { text: 'NAPA', sub: 'Auto Parts' }],
  ['jiffy lube', '#ffffff', '#71032a', 'soft', 'k:auto c:lower s:channel a:#98999a', { mark: 'jiffy', text: 'jiffy lube', look: { parts: [['jiffy ', ''], ['lube', '', 'thin']] } }],
  ['speed lube', '#111111', '#f8c813', 'black', 'k:auto c:upper a:#d50308 s:lightbox', { text: 'SPEED LUBE', look: { parts: [['SPEED ', '', 'italic'], ['LUBE', '']] } }],
  ['safelite', '#ffffff', '#c80021', 'black', 'k:auto c:asis a:#2b2b2d s:channel', { text: 'Safelite' }],
  ['smittys car wash', '#d95a22', '#ffffff', 'vintage', 'k:auto c:asis a:#39525e s:channel', { text: "Smitty's", sub: 'Car Wash' }],
  ['signarama', '#af1e2d', '#ffffff', 'italic', 'k:service c:asis a:#929496 s:channel', { mark: 'signarama' }],
  ['simplified computers', '#231f20', '#ffffff', 'geo', 'k:service c:asis a:#c84347 s:lightbox', { text: 'SiMPLIFIED COMPUTERS' }],
  ['starcrest', '#ffffff', '#1e4586', 'classic', 'k:laundry c:upper a:#e3c96b s:channel i:star', { text: 'STARCREST', sub: 'Cleaners' }],
  ['coach house garages', '#111111', '#ffffff', 'italic', 'k:service c:asis a:#8c0a14 s:letters'],
  ['memorial traditions', '#3a3530', '#ece6da', 'serif', 'k:service c:asis a:#8a7a62 s:letters'],
  ['mathnasium', '#222222', '#ffffff', 'geo', 'k:civic c:upper a:#ee3b34 s:channel t:0.1', { mark: 'aplus', text: 'MATHNASIUM', sub: 'The Math Learning Center' }],
  ['chesterbrook', '#111111', '#ffffff', 'slab', 'k:civic c:asis a:#00703c s:channel', { mark: 'crest' }],
  ['hq', '#ffffff', '#2f7ad0', 'black', 'k:office c:upper t:0.02 s:letters x:1', { text: 'HQ' }],
  ['cost cutters', '#cb0231', '#ffffff', 'thin', 'k:salon c:upper s:channel t:0.06', { mark: 'cutters', text: 'COST CUTTERS', sub: 'Hair Salon' }],
  ['hair cuttery', '#ffffff', '#111111', 'soft', 'k:salon c:upper t:0.08 a:#9e9e9e'],
  ['anytime fitness', '#ffffff', '#5a4594', 'geo', 'k:gym c:upper s:channel', { mark: 'runner' }],
  ['orangetheory', '#ffffff', '#ed700f', 'round', 'k:gym c:asis a:#111111 s:channel', { mark: 'splat', text: 'Orangetheory', sub: 'Fitness', look: { parts: [['Orange', ''], ['theory', '', 'thin']] } }],
  ['crossfit', '#ffffff', '#000000', 'cond', 'k:gym c:asis s:channel'],
  ['gracie barra', '#ffffff', '#ec2c24', 'geo', 'k:gym c:upper a:#1f4fa8 s:channel', { mark: 'gracie', text: 'GRACIE BARRA', sub: 'Brazilian Jiu-Jitsu' }],
  ['chase', '#ffffff', '#005eb8', 'geo', 'k:bank c:upper t:0.04 a:#9cc3e8 s:channel x:1', { mark: 'chase', text: 'CHASE', look: { after: true } }],
  ['pnc', '#ffffff', '#0069aa', 'geo', 'k:bank c:upper a:#f58025 s:channel', { mark: 'pnc', text: 'PNC BANK' }],
  ['busey', '#ffffff', '#003863', 'serif', 'k:bank c:asis a:#6888a4 s:channel', { mark: 'busey', text: 'BuseyBANK', look: { parts: [['Busey', ''], ['BANK', '', 'classic']] } }],
  ['first mid', '#111111', '#ffffff', 'serif', 'k:bank c:asis a:#1e51a3 s:channel', { mark: 'firstmid', text: 'First Mid', sub: 'Bank & Trust' }],
  ['first financial', '#f0dc2a', '#111111', 'vintage', 'k:bank c:asis a:#d4b02c s:lightbox', { mark: 'shield', text: 'First Financial', sub: 'Bank' }],
  ['first federal', '#7f838a', '#ffffff', 'geo', 'k:bank c:upper a:#105670 s:channel', { mark: 'chevrons', text: 'FIRSTFEDERAL', sub: 'Savings Bank', look: { parts: [['FIRST', '', 'black'], ['FEDERAL', '', 'soft']] } }],
  ['inb', '#ffffff', '#149fba', 'fat', 'k:bank c:upper a:#0a64a8 s:lightbox x:1'],
  ['navy federal', '#ffffff', '#003865', 'geo', 'k:bank c:upper a:#f7941d i:globe', { text: 'NAVY FEDERAL', sub: 'Credit Union' }],
  ['(university of illinois|u of i)( community)? credit union|uiccu', '#e56a2c', '#ffffff', 'soft', 'k:bank c:asis a:#21304f s:channel', { text: 'U of I Community Credit Union', look: { lead: ['U of I', 'fat'] } }],
  ['tower loan', '#08804f', '#ffffff', 'serif', 'k:bank c:asis s:lightbox', { mark: 'tl' }],
  ['edward jones', '#3b3d3f', '#fcc81c', 'serif', 'k:office c:asis a:#183028 s:channel', { text: 'EdwardJones', look: { parts: [['Edward', ''], ['Jones', '', 'black']] } }],
  ['state farm', '#ffffff', '#e1261c', 'soft', 'k:office c:asis s:lightbox', { mark: 'statefarm' }],
  ['allstate', '#ffffff', '#0033a0', 'geo', 'k:office c:asis a:#45bce5 s:channel', { mark: 'hands' }],
  ['freeway insurance', '#0047bb', '#ffffff', 'soft', 'k:office c:asis a:#78be21 s:channel', { mark: 'freeway', text: 'Freeway', sub: 'Insurance' }],
  ['northwestern mutual', '#0e497b', '#ffffff', 'serif', 'k:office c:asis s:channel', { mark: 'capital' }],
  ['country financial', '#ffffff', '#005c3e', 'serif', 'k:office c:upper', { text: 'COUNTRY', sub: 'Financial' }],
  ['coldwell banker', '#ffffff', '#012169', 'geo', 'k:office c:upper s:letters', { mark: 'cb' }],
  ['carle|carlerx|convenient care plus', '#c42a38', '#ffffff', 'geo', 'k:clinic c:asis a:#5f6066 s:channel x:1', { mark: 'carle' }],
  ['osf', '#ffffff', '#4a332c', 'serif', 'k:clinic c:asis a:#b5232c s:letters x:1', { mark: 'osf' }],
  ['christie clinic', '#ffffff', '#002e6c', 'serif', 'k:clinic c:upper t:0.03 a:#0094ce s:channel', { mark: 'christie' }],
  ['athletico', '#005c9b', '#ffffff', 'italic', 'k:clinic c:upper s:channel', { text: 'ATHLETICO', sub: 'Physical Therapy' }],
  ['impact physical therapy', '#ffffff', '#4c2480', 'black', 'k:clinic c:upper s:lightbox a:#ee8f3b', { text: 'IMPACT', sub: 'Physical Therapy & Sports Recovery' }],
  ['kedplas?ma', '#0b2a52', '#ffffff', 'thin', 'k:clinic c:upper t:0.08 a:#808080 s:channel', { text: 'KEDPLASMA', sub: 'United States' }],
  ['impact ?life', '#002947', '#ffffff', 'geo', 'k:clinic c:asis a:#c42032 s:lightbox', { mark: 'impactlife', text: 'ImpactLife' }],
  ['planned parenthood', '#1574c4', '#ffffff', 'soft', 'k:clinic c:asis a:#a3306a s:channel', { mark: 'pp' }],
  ['hyatt place', '#1a1919', '#ffffff', 'thin', 'k:hotel c:upper t:0.1 a:#6f78ab s:channel', { mark: 'hyattplace' }],
  ['hampton inn|hampton by hilton', '#ffffff', '#0047b5', 'vintage', 'k:hotel c:asis a:#e53036 s:channel', { text: 'Hampton', sub: 'by Hilton' }],
  ['hilton garden inn', '#56565b', '#ffffff', 'serif', 'k:hotel c:asis a:#bf2c37 s:channel', { mark: 'bloom' }],
  ['homewood suites', '#4e5c74', '#ffffff', 'thin', 'k:hotel c:upper t:0.06 s:channel', { text: 'HOMEWOOD SUITES', sub: 'by Hilton' }],
  ['towneplace', '#d22530', '#ffffff', 'geo', 'k:hotel c:upper s:channel', { text: 'TOWNEPLACE SUITES', sub: 'by Marriott' }],
  ['holiday inn', '#216245', '#ffffff', 'italic', 'k:hotel c:asis s:channel', { mark: 'holidayinn', text: 'Holiday Inn', sub: 'by IHG' }],
  ['illini union|illini student union', '#ffffff', '#1a2350', 'black', 'k:hotel c:upper a:#d9542f s:painted o:1 b:1'],
  ['green st(reet)? realty', '#8ac33d', '#036738', 'vintage', 'k:office c:asis a:#ffffff s:channel o:1', { text: 'GreenStreet', sub: 'Realty' }],
  ['university group|ugroup', '#183971', '#ffffff', 'geo', 'k:office c:upper s:letters o:1', { mark: 'skyline', text: 'UNIVERSITY GROUP' }],
  ['jsm|john stewart', '#ffffff', '#a1c75e', 'serif', 'k:office c:upper a:#3a3a3a s:letters o:1', { text: 'JSM', sub: 'Living' }],
  ['smile student living|smile urbana', '#ec008b', '#ffffff', 'round', 'k:office c:lower a:#28aae1 s:letters o:1', { text: 'smile', sub: 'Student Living', look: { parts: [['s', '#28aae1'], ['m', '#f5a61e'], ['i', '#84bd45'], ['l', '#2a5caa'], ['e', '#ec008b']] } }],
  ['yugo', '#ffffff', '#3f2e51', 'round', 'k:housing c:lower t:0 a:#fc564a s:letters o:1', { text: 'yugo' }],
  ['bankier', '#2b6b61', '#ffffff', 'thin', 'k:office c:asis t:0.04 s:channel o:1', { text: 'Bankier', sub: 'Apartments' }],
  ['royse (and )?brinkmeyer', '#e1643a', '#ffffff', 'cond', 'k:office c:upper t:0.08 s:letters o:1', { mark: 'rb', text: 'ROYSE + BRINKMEYER' }],
  ['roland realty', '#ffffff', '#283442', 'soft', 'k:office c:upper a:#a9b3bf s:letters o:1', { mark: 'roland' }],
  ['hub( champaign| on campus| by core spaces)?', '#ffffff', '#111111', 'black', 'c:upper o:1', { text: 'HUB' }],
  ['core spaces', '#ffffff', '#111111', 'geo', 'k:office c:asis a:#b0b0b0 s:letters o:1'],
  ['abbott', '#111111', '#ffffff', 'serif', 'k:office c:asis a:#009cde s:letters x:1', { mark: 'abbott' }],
  ['adm|archer daniels midland', '#27245f', '#ffffff', 'black', 'k:office c:upper a:#16b14a s:letters x:1', { mark: 'adm', text: 'ADM' }],
  ['agco', '#000000', '#ffffff', 'black', 'k:office c:upper a:#a20611 s:letters', { mark: 'agco', text: 'AGCO' }],
  ['ameren', '#231f20', '#ffffff', 'italic', 'k:office c:asis a:#498c3d s:letters', { mark: 'ameren', text: 'Ameren' }],
  ['axis capital|axis research', '#221e1f', '#ffffff', 'classic', 'k:office c:upper t:0.06 a:#00adef s:letters', { text: 'AXIS', look: { swoosh: '#00adef' } }],
  ['bayer', '#10384f', '#ffffff', 'geo', 'k:office c:upper a:#00bcff s:letters', { mark: 'bayer' }],
  ['brunswick', '#0f0f19', '#ffffff', 'thin', 'k:office c:upper t:0.14 s:letters x:1'],
  ['capital one', '#004977', '#ffffff', 'italic', 'k:office c:asis a:#d03027 s:letters', { text: 'Capital One' }],
  ['caterpillar', '#000000', '#ffcb11', 'bebas', 'k:office c:upper s:letters'],
  ['cloudflare', '#404041', '#ffffff', 'geo', 'k:office c:upper a:#f38020 s:letters t:0.08', { mark: 'cloud' }],
  ['dow', '#ffffff', '#e80033', 'black', 'k:office c:asis a:#415364 s:letters x:1'],
  ['john deere|deere and company', '#367c2b', '#ffffff', 'geo', 'k:office c:upper a:#ffde00 s:letters'],
  ['johnson controls', '#083390', '#ffffff', 'soft', 'k:office c:asis a:#55b841 s:letters', { mark: 'jci' }],
  ['mondelez', '#ffffff', '#4f2170', 'serif', 'k:office c:asis s:letters', { text: 'Mondelēz', sub: 'International' }],
  ['nvidia', '#000000', '#ffffff', 'black', 'k:office c:asis a:#76b900 s:letters', { mark: 'nvidia', text: 'nVIDIA' }],
  ['rivian', '#000000', '#ffffff', 'geo', 'k:office c:upper t:0.14 a:#ffb500 s:letters', { mark: 'rivian' }],
  ['synchrony', '#3b3d49', '#ffffff', 'thin', 'k:office c:lower a:#fbc600 s:letters', { mark: 'synchrony', text: 'synchrony' }],
  ['yahoo', '#5f01d1', '#ffffff', 'black', 'k:office c:lower s:letters', { text: 'yahoo!' }],
  ['university of illinois|uiuc', '#ffffff', '#13294b', 'geo', 'c:upper a:#ff5f05 s:letters b:1', { mark: 'blocki' }],
  ['marriott|courtyard by|residence inn|fairfield inn|springhill suites|moxy|ac hotel', '#ffffff', '#1f2430', 'geo', 'k:hotel c:upper t:0.06'],
  ['candlewood|staybridge', '#ffffff', '#4d8a2a', 'geo', 'k:hotel'],
  ['hilton|home2|embassy suites', '#ffffff', '#104c97', 'geo', 'k:hotel'],
  ['scooters coffee', '#e2231a', '#ffffff', 'round', 'k:cafe'],
  ['biggby', '#ff6a13', '#1c1c1c', 'black', 'k:cafe'],
  ['gong cha', '#ffffff', '#c8102e', 'serif', 'k:boba i:boba'],
  ['tiger sugar', '#ffffff', '#151515', 'black', 'k:boba c:upper a:#e8a33d'],
  ['ding tea', '#f5c518', '#1b1b1b', 'serif', 'k:boba i:boba'],
  ['sharetea', '#ffffff', '#d7262e', 'round', 'k:boba'],
  ['coco fresh', '#ff7a00', '#ffffff', 'round', 'k:boba'],
  ['yi fang', '#ffffff', '#b3202a', 'serif', 'k:boba'],
  ['happy lemon', '#3b2a1a', '#ffd200', 'round', 'k:boba'],
  ['tealicious', '#ffffff', '#1d1d1d', 'round', 'k:boba a:#e8337f'],
  ['cinnabon', '#ffffff', '#00539b', 'round', 'k:bakery'],
  ['krispy kreme', '#e31837', '#ffffff', 'vintage', 'k:bakery a:#046a38'],
  ['paris baguette', '#ffffff', '#1b2a5e', 'serif', 'k:bakery c:upper'],
  ['tous les jours', '#ffffff', '#0f4c3a', 'serif', 'k:bakery c:upper'],
  ['85 ?c bakery', '#ffffff', '#a6192e', 'serif', 'k:bakery'],
  ['nothing bundt cakes', '#5a3a2a', '#f6e7c1', 'vintage', 'k:bakery'],
  ['oberweis', '#ffffff', '#c8102e', 'vintage', 'k:dessert'],
  ['yogurtland', '#ffffff', '#7ab648', 'round', 'k:dessert'],
  ['menchies', '#ffffff', '#e83e8c', 'round', 'k:dessert'],
  ['andys frozen custard', '#d71920', '#ffd100', 'vintage', 'k:dessert'],
  ['sprinkles', '#ffffff', '#5c3a2e', 'thin', 'k:bakery'],
  ['popeyes', '#ffffff', '#f37022', 'fat', 'k:fastfood c:upper'],
  ['firehouse subs', '#ffffff', '#d2232a', 'slab', 'k:fastfood c:upper'],
  ['penn station', '#d71920', '#ffd200', 'black', 'k:fastfood c:upper'],
  ['five guys', '#e2203c', '#ffffff', 'black', 'k:fastfood c:upper'],
  ['shake shack', '#ffffff', '#4f8f3a', 'geo', 'k:fastfood'],
  ['smashburger', '#ffffff', '#1d1d1d', 'cond', 'k:fastfood c:upper a:#d71920'],
  ['white castle', '#ffffff', '#00529b', 'slab', 'k:fastfood'],
  ['sonic drive', '#ffd100', '#1b4fa0', 'italic', 'k:fastfood a:#e31837'],
  ['hardees', '#ffffff', '#d71920', 'italic', 'k:fastfood'],
  ['whataburger', '#ffffff', '#fe7800', 'black', 'k:fastfood c:upper'],
  ['el pollo loco', '#ffffff', '#005eb8', 'black', 'k:fastfood a:#ffcd00'],
  ['cava', '#f4c430', '#1f1f1f', 'geo', 'k:fastfood'],
  ['sweetgreen', '#e8d5b5', '#00473c', 'round', 'k:fastfood c:lower'],
  ['buffalo wild wings', '#ffc72c', '#151515', 'black', 'k:bar c:upper'],
  ['pizza hut', '#ffffff', '#ee3124', 'italic', 'k:pizza'],
  ['marcos pizza', '#ffffff', '#c8102e', 'geo', 'k:pizza c:upper'],
  ['hungry howies', '#d71920', '#ffd100', 'round', 'k:pizza'],
  ['jamba', '#ffffff', '#f26f21', 'round', 'k:cafe c:lower'],
  ['ihop', '#ffffff', '#0066b3', 'round', 'k:restaurant c:upper'],
  ['dennys', '#d71920', '#ffd100', 'geo', 'k:restaurant'],
  ['applebees', '#ffffff', '#1c1c1c', 'geo', 'k:restaurant a:#c8102e'],
  ['chilis', '#e31837', '#1c1c1c', 'round', 'k:restaurant c:lower'],
  ['olive garden', '#ffffff', '#54402f', 'serif', 'k:restaurant'],
  ['red lobster', '#ffffff', '#c8102e', 'geo', 'k:restaurant'],
  ['red robin', '#ffffff', '#c8102e', 'geo', 'k:restaurant'],
  ['texas roadhouse', '#ffd100', '#1c1c1c', 'fat', 'k:restaurant'],
  ['cracker barrel', '#5a3a1a', '#f4b223', 'slab', 'k:restaurant'],
  ['first watch', '#ffffff', '#1f1f1f', 'geo', 'k:restaurant c:upper'],
  ['bibibop', '#ffffff', '#1c1c1c', 'black', 'k:fastfood c:upper a:#e31837'],
  ['bonchon', '#ffffff', '#d71920', 'black', 'k:restaurant'],
  ['pei wei', '#ffffff', '#1c1c1c', 'geo', 'k:fastfood c:upper a:#e31837'],
  ['kura (revolving )?sushi', '#d71920', '#ffffff', 'geo', 'k:asian'],
  ['maple street biscuit', '#ffffff', '#9c3b1e', 'slab', 'k:restaurant'],
  ['portillos', '#d71920', '#ffffff', 'vintage', 'k:fastfood'],
  ['walmart', '#ffffff', '#0071ce', 'geo', 'k:grocery a:#ffc220'],
  ['schnucks', '#ffffff', '#c8102e', 'geo', 'k:grocery'],
  ['meijer', '#ffffff', '#e4002b', 'round', 'k:grocery c:lower'],
  ['aldi', '#ffffff', '#00005f', 'geo', 'k:grocery c:upper a:#f58220'],
  ['kroger', '#00539f', '#ffffff', 'round', 'k:grocery'],
  ['jewel osco', '#e31837', '#ffffff', 'vintage', 'k:grocery'],
  ['whole foods', '#00674b', '#f4f1ea', 'geo', 'k:grocery c:upper'],
  ['trader joes', '#c8102e', '#ffffff', 'slab', 'k:grocery c:upper'],
  ['dollar tree', '#ffffff', '#00843d', 'geo', 'k:store c:upper'],
  ['family dollar', '#e31837', '#ffffff', 'black', 'k:store c:upper'],
  ['five below', '#ffffff', '#0066ff', 'round', 'k:store c:lower'],
  ['7 eleven|seven eleven', '#ffffff', '#008163', 'black', 'k:convenience a:#f58220 s:lightbox'],
  ['caseys', '#ffffff', '#ce0e2d', 'geo', 'k:fuel c:upper'],
  ['shell', '#dd1d21', '#fbce07', 'geo', 'k:fuel'],
  ['bp', '#ffffff', '#009a44', 'geo', 'k:fuel c:lower a:#fff200'],
  ['speedway', '#e31837', '#ffffff', 'italic', 'k:fuel'],
  ['barnes (and|n) noble', '#ffffff', '#2a5934', 'classic', 'k:books c:upper'],
  ['follett', '#ffffff', '#003b5c', 'geo', 'k:books'],
  ['gamestop', '#ffffff', '#151515', 'black', 'k:electronics a:#e31837'],
  ['best buy', '#0046be', '#fff200', 'black', 'k:electronics c:upper'],
  ['cricket wireless', '#ffffff', '#5aa02c', 'round', 'k:electronics'],
  ['xfinity', '#ffffff', '#6138f5', 'geo', 'k:electronics'],
  ['the ups store|ups', '#ffb500', '#351c15', 'geo', 'k:service'],
  ['fedex', '#4d148c', '#ffffff', 'black', 'k:service a:#ff6600'],
  ['dhl', '#d40511', '#ffcc00', 'italic', 'k:service c:upper'],
  ['nike', '#ffffff', '#111111', 'italic', 'k:apparel c:upper'],
  ['adidas', '#ffffff', '#111111', 'geo', 'k:apparel c:lower'],
  ['lululemon', '#ffffff', '#d31334', 'geo', 'k:apparel c:lower'],
  ['old navy', '#ffffff', '#003764', 'cond', 'k:apparel c:upper'],
  ['goodwill', '#ffffff', '#00539f', 'round', 'k:apparel'],
  ['tj ?maxx|t j maxx', '#e31837', '#ffffff', 'geo', 'k:apparel'],
  ['ace hardware', '#ffffff', '#d40029', 'black', 'k:store'],
  ['homegoods', '#d71920', '#ffffff', 'geo', 'k:store'],
  ['petsmart', '#ffffff', '#0068b2', 'geo', 'k:store'],
  ['petco', '#ffffff', '#001952', 'geo', 'k:store c:lower'],
  ['sherwin williams', '#ffffff', '#0067b1', 'geo', 'k:store c:upper'],
  ['binnys', '#ffffff', '#1c1c1c', 'slab', 'k:liquor'],
  ['bank of america', '#ffffff', '#012169', 'geo', 'k:bank a:#e31837'],
  ['wells fargo', '#ffcd41', '#d71e28', 'classic', 'k:bank c:upper'],
  ['regions', '#ffffff', '#5c8727', 'geo', 'k:bank c:upper'],
  ['huntington', '#ffffff', '#4c8c2b', 'geo', 'k:bank'],
  ['us bank|u s bank', '#ffffff', '#0c2074', 'geo', 'k:bank a:#d71920'],
  ['bmo', '#ffffff', '#0079c1', 'geo', 'k:bank c:upper'],
  ['fifth third', '#ffffff', '#1c3f94', 'geo', 'k:bank'],
  ['old national', '#ffffff', '#003da5', 'geo', 'k:bank a:#f7a800'],
  ['commerce bank', '#ffffff', '#006747', 'serif', 'k:bank'],
  ['h and r block', '#ffffff', '#3c8a2e', 'black', 'k:office c:upper'],
  ['remax|re max', '#ffffff', '#003da5', 'black', 'k:office a:#dc1c2e'],
  ['great clips', '#ffffff', '#007a33', 'geo', 'k:salon a:#f7931e'],
  ['supercuts', '#ffffff', '#d71920', 'black', 'k:salon c:upper'],
  ['sport clips', '#ffffff', '#c8102e', 'italic', 'k:salon'],
  ['planet fitness', '#ffd100', '#5b2a86', 'round', 'k:gym c:lower'],
  ['enterprise', '#ffffff', '#169a5a', 'geo', 'k:service'],
  ['aspen dental', '#ffffff', '#00539b', 'geo', 'k:clinic'],
  ['hyatt', '#ffffff', '#1d2b4f', 'geo', 'k:hotel c:upper t:0.08'],
  ['ihg|hotel indigo|avid hotel', '#ffffff', '#e35a2f', 'geo', 'k:hotel'],
  ['abbvie', '#ffffff', '#071d49', 'geo', 'k:office c:lower'],
];

export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’`]/g, '')
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();

function stems(p: string): string[] {
  const out: string[] = [];
  let depth = 0, a = 0;
  for (let i = 0; i <= p.length; i++) {
    const ch = p[i];
    if (ch === '\\') return [];
    if (ch === '(') depth++; else if (ch === ')') depth--;
    if (i < p.length && (ch !== '|' || depth)) continue;
    const alt = p.slice(a, i), lit = /^[a-z0-9 ]*/.exec(alt)![0], s = '+*?{'.includes(alt.charAt(lit.length)) ? lit.slice(0, -1) : lit;
    if (!s.trim()) return [];
    out.push(s); a = i + 1;
  }
  return out;
}

const TABLE = ROWS.map(([p, fg, bg, font, o = '', x]) => {
  const look: Branded = { fg, bg, font, ...options(o), names: new RegExp(`(?:^| )(?:${p})(?: |$)`) };
  if (x?.mark) look.mark = x.mark;
  if (x?.text) look.text = x.text;
  if (x?.sub) look.sub = x.sub;
  if (x?.look) look.layout = x.look;
  if (x?.spelled) look.spelled = x.spelled;
  return { look, stems: stems(p), lead: /\bx:1/.test(o), own: /\bo:1/.test(o), brandOnly: /\bb:1/.test(o) };
});

export const brandLooks = (): readonly Branded[] => TABLE.map((t) => t.look);

const LEAD_ONLY = new Set(['shell', 'speedway', 'regions', 'enterprise', 'cava', 'ups', 'bp', 'sprinkles', 'huntington']);
const TAIL = /^(bank|gas|fuel|station|healthcare|health|clinic|rx|foundation|cancer|orthopedics|convenient|addiction|neuroscience|rent|optical|pharmacy|store|express|city|grocery|mobile|customer|business|financial|cannabis|dispensary|restaurant|bakery|american food|grill|union|market)/;
const PLACE = /^(court|ct|apartments|street|avenue|house|hall|woods|park)$/;
const LANDLORD = /\b(properties|property|realty|communities|residential|apartments|student living|management|living|companies|campus communities|scion group|foundation|newman center|campus oaks|hendrick house|royse)/;

const known = new Map<string, BrandLook | undefined>();
export function findBrand(brand: string | undefined, name: string): BrandLook | undefined {
  const key = `${brand ?? ''}\0${name}`;
  if (known.has(key)) return known.get(key);
  const hit = search(brand, name);
  known.set(key, hit);
  return hit;
}
function search(brand: string | undefined, name: string): BrandLook | undefined {
  const nb = normalize(brand ?? ''), nn = normalize(name ?? '');
  const scan = (n: string, byBrand: boolean) => {
    for (const row of TABLE) {
      if (row.stems.length && !row.stems.some((s) => n.includes(s))) continue;
      const m = row.look.names.exec(n);
      if (!m) continue;
      if (row.brandOnly && !byBrand) continue;
      if (row.own) {
        const target = byBrand && nn ? nn : n;
        if (!row.look.names.test(target)) return null;
      }
      const rest = n.slice(m.index + m[0].length).trim();
      if (!byBrand) {
        if ((row.lead || LEAD_ONLY.has(m[0].trim())) && (m.index > 0 || (rest && !TAIL.test(rest)))) continue;
        if (PLACE.test(rest)) continue;
      }
      return row.look;
    }
    return undefined;
  };
  const hit = nb ? scan(nb, true) : undefined;
  if (hit !== undefined) return hit ?? undefined;
  if (!nn || (nb && LANDLORD.test(nb))) return undefined;
  return scan(nn, false) ?? undefined;
}
