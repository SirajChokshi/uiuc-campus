
const TRADES: [string, RegExp][] = [
  ['butcher', /butcher|meat/],
  ['liquor store', /liquor|spirits|bottle shop|wine shop|wine store/],
  ['convenience store', /^(?!.*smoke).*(convenience|corner store|minimart|mini.?mart|gas station|bodega)/],
  ['specialty food', /olive oil|spice|gourmet|refill|zero.?waste|chocolate|candy|cheese|tea and coffee|tea shop|coffee roaster/],
  ['grocery', /grocer|supermarket|market|foods?\b/],
  ['pharmacy', /pharmac|drug ?store|chemist/],
  ['skate shop', /skate/],
  ['bike shop', /\bbike|bicycle|cycl/],
  ['fitness store', /fitness|sporting|exercise/],
  ['thrift store', /thrift|second.?hand|resale/],
  ['clothing store', /cloth|apparel|fashion|boutique|menswear|womenswear|\bhats?\b|shoe|sneaker|merch|t-shirt|vintage wear|bridal|tailor/],
  ['campus bookstore', /(university|campus|college) book/],
  ['bookstore', /book|comic/],
  ['record store', /record|vinyl|\bcd\b/],
  ['music store', /music|guitar|instrument|piano/],
  ['video game store', /video game|arcade/],
  ['game store', /game|hobby|toy|trading card|collectible/],
  ['electronics store', /electronic|phone|computer|wireless|mobile/],
  ['pawn shop', /pawn/],
  ['jeweler', /jewel|coin|bullion|watch|gold|diamond|optic|eyewear/],
  ['smoke shop', /smoke|vape|tobacc|cigar|dispensar|cannabis|head shop/],
  ['florist', /florist|flower/],
  ['plant shop', /plant|garden|nursery/],
  ['mattress store', /mattress/],
  ['salvage', /salvage/],
  ['antique shop', /antique|vintage|consign/],
  ['furniture store', /furni/],
  ['rug store', /\brugs?\b|carpet/],
  ['window treatments', /drape|curtain|blind|window treat/],
  ['interiors showroom', /flooring|interior|tile|kitchen and bath/],
  ['yarn and crafts', /yarn|knit|fabric|quilt|craft|(?<!vacuum and )sewing/],
  ['art supply', /art suppl|framing/],
  ['metaphysical', /metaphys|occult|crystal|new age/],
  ['beauty supply', /beauty|cosmetic|wig|perfume/],
  ['gift shop', /gift|candle|novelty|souvenir|fair trade|decor|bazaar|handmade/],
  ['paint store', /paint/],
  ['appliance store', /appliance|vacuum/],
  ['print shop', /print|copy|sign shop/],
  ['photo studio', /photo|camera/],
  ['electrical supply', /electric|lighting/],
  ['medical supply', /medical|surgical|mobility/],
  ['hardware and supply', /hardware|locksmith|supply|supplies|lumber|plumb|auto parts|tool/],
  ['pet shop', /\bpets?\b|aquarium/],
];

const tradeNamed = (text: string): string | undefined => (text ? TRADES.find(([, is]) => is.test(text.toLowerCase()))?.[0] : undefined);

export function shopTrade(category = '', sub = '', name = ''): string | undefined {
  const cat = category.toLowerCase(), s = sub.toLowerCase();
  switch (cat) {
    case 'liquor': return 'liquor store';
    case 'pharmacy': return 'pharmacy';
    case 'convenience': return /liquor/.test(s) ? 'liquor store' : 'convenience store';
    case 'grocery': return /butcher|meat/.test(s) ? 'butcher' : 'grocery';
    case 'store': return tradeNamed(s) ?? tradeNamed(name) ?? 'general store';
    case 'service': { const t = tradeNamed(s); return t && /clothing|hardware|print|photo|bike/.test(t) ? t : undefined; }
    default: return undefined;
  }
}
