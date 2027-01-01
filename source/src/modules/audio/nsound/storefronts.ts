export function tradeOf(b: { category?: string; subcategory?: string }) {
  const cat = (b.category ?? '').toLowerCase();
  let sub = (b.subcategory ?? '').toLowerCase().replace(/\b(smoothie|juice|salad|espresso|coffee|tea|sushi|snack|poke|açaí|acai|oat|cereal|yogurt|chocolate) bar\b/g, '$1 cafe');
  if (cat !== 'campus_dining') sub = sub.replace(/\bcampus\b/g, '');
  return `${cat} ${sub}`;
}
