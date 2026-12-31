// Local product matching (DATA_MODEL §7): normalise → exact alias → fuzzy suggestion. Never auto-accepts a fuzzy match.

type Named = { id: string; name: string; brand: string | null; archived: boolean };
type AliasLike = { productId: string; text: string; storeId: string | null };

const FOLD: Record<string, string> = { æ: 'ae', ø: 'o', å: 'a' };

/** Lowercase, æøå and accents folded, pack sizes / prices / punctuation removed, whitespace collapsed. Comparison only. */
export function normalise(s: string): string {
  return s
    .toLocaleLowerCase('nb')
    .replace(/[æøå]/g, (c) => FOLD[c])
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:x\s*\d+(?:[.,]\d+)?\s*)?(?:kg|g|gr|l|dl|cl|ml|stk|pk)?\b/g, ' ') // 5KG, 4x125g, 29,90
    .replace(/[^\p{L}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const grams = (s: string) => {
  const p = `  ${s} `;
  const out = new Set<string>();
  for (let i = 0; i < p.length - 2; i++) out.add(p.slice(i, i + 3));
  return out;
};

/** 0–1 similarity of two normalised strings: the better of trigram overlap and word-prefix coverage. */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ga = grams(a), gb = grams(b);
  let common = 0;
  for (const g of ga) if (gb.has(g)) common++;
  const dice = (2 * common) / (ga.size + gb.size);
  // Typing "bas ri" should find "basmati rice": the share of query words that start a word of the target.
  const words = b.split(' ');
  const qs = a.split(' ');
  const prefix = (qs.filter((q) => words.some((w) => w.startsWith(q))).length / qs.length) * 0.9;
  return Math.max(dice, prefix);
}

const productText = (p: Named) => normalise(p.brand ? `${p.name} ${p.brand}` : p.name);

/** Non-archived products ranked for a search box, by name and by every receipt text they're known by. */
export function rankProducts<P extends Named>(query: string, products: P[], aliases: AliasLike[], limit = 6, min = 0.4): P[] {
  const q = normalise(query);
  if (!q) return [];
  const best = new Map<string, number>();
  const score = (id: string, s: number) => s > (best.get(id) ?? 0) && best.set(id, s);
  const live = products.filter((p) => !p.archived);
  for (const p of live) score(p.id, similarity(q, productText(p)));
  for (const a of aliases) score(a.productId, similarity(q, normalise(a.text)));
  return live
    .filter((p) => (best.get(p.id) ?? 0) >= min)
    .sort((a, b) => best.get(b.id)! - best.get(a.id)! || a.name.localeCompare(b.name, 'nb'))
    .slice(0, limit);
}

export type LineMatch = { productId: string; exact: boolean } | null;

/**
 * For one receipt line: an exact alias (this store's first, then any store's) is a match; otherwise the best fuzzy
 * candidate is only a suggestion (exact: false) for the user to confirm. Archived products are never matched.
 */
export function matchLine(rawText: string, storeId: string | null, products: Named[], aliases: AliasLike[]): LineMatch {
  const text = normalise(rawText);
  if (!text) return null;
  const live = new Set(products.filter((p) => !p.archived).map((p) => p.id));
  const exact = aliases.filter((a) => live.has(a.productId) && normalise(a.text) === text);
  const hit = exact.find((a) => a.storeId === storeId) ?? exact[0];
  if (hit) return { productId: hit.productId, exact: true };
  const [p] = rankProducts(rawText, products, aliases, 1, 0.5);
  return p ? { productId: p.id, exact: false } : null;
}

// Built-in category keywords, English and Norwegian, keyed by the seeded category ids (schema.ts).
// Words of 4+ letters also match word starts ("kyllingfilet"); shorter ones only whole words ("is" ≠ "isbergsalat").
const KEYWORDS: Record<string, string[]> = {
  'fruit-veg': [
    'apple', 'banana', 'orange', 'lemon', 'lime', 'grape', 'berry', 'berries', 'strawberr', 'blueberr', 'mango', 'avocado', 'pear', 'melon',
    'tomato', 'potato', 'onion', 'garlic', 'ginger', 'carrot', 'cucumber', 'chili', 'lettuce', 'salad', 'spinach', 'cabbage',
    'broccoli', 'cauliflower', 'mushroom', 'coriander', 'herbs', 'okra', 'eggplant', 'aubergine', 'zucchini', 'squash', 'leek', 'celery',
    'eple', 'banan', 'appelsin', 'sitron', 'drue', 'druer', 'jordbaer', 'blabaer', 'paere', 'tomat', 'potet', 'poteter', 'lok', 'hvitlok',
    'ingefaer', 'gulrot', 'agurk', 'paprika', 'salat', 'isbergsalat', 'spinat', 'kal', 'blomkal', 'brokkoli', 'sopp', 'koriander', 'purre',
  ],
  meat: [
    'chicken', 'beef', 'pork', 'lamb', 'mutton', 'goat', 'mince', 'sausage', 'bacon', 'ham', 'turkey', 'steak',
    'kylling', 'storfe', 'biff', 'svin', 'lam', 'geit', 'kjottdeig', 'kjott', 'polse', 'polser', 'skinke', 'kalkun', 'karbonade', 'kotelett',
  ],
  fish: ['fish', 'salmon', 'cod', 'tuna', 'shrimp', 'prawn', 'mackerel', 'fisk', 'laks', 'torsk', 'sei', 'tunfisk', 'reker', 'scampi', 'makrell'],
  dairy: [
    'milk', 'cheese', 'yoghurt', 'yogurt', 'butter', 'cream', 'egg', 'eggs', 'paneer', 'ghee', 'curd',
    'melk', 'lettmelk', 'helmelk', 'ost', 'smor', 'flote', 'romme', 'kesam', 'cottage',
  ],
  bakery: ['bread', 'bun', 'buns', 'baguette', 'croissant', 'naan', 'roti', 'tortilla', 'brod', 'grovbrod', 'rundstykker', 'boller', 'lomper', 'knekkebrod'],
  grains: [
    'rice', 'basmati', 'jasmine', 'pasta', 'spaghetti', 'noodle', 'flour', 'atta', 'oats', 'cereal', 'lentil', 'dal', 'dhal', 'chickpea', 'beans',
    'ris', 'nudler', 'mel', 'hvetemel', 'havregryn', 'linser', 'kikerter', 'bonner', 'musli', 'frokostblanding',
  ],
  frozen: ['frozen', 'ice cream', 'pizza', 'fries', 'frossen', 'frosne', 'is', 'iskrem', 'pommes frites'],
  drinks: ['juice', 'water', 'soda', 'cola', 'coffee', 'tea', 'beer', 'wine', 'lemonade', 'jus', 'vann', 'brus', 'kaffe', 'te', 'ol', 'vin', 'saft', 'farris'],
  snacks: ['chips', 'chocolate', 'candy', 'sweets', 'biscuit', 'cookie', 'nuts', 'popcorn', 'snacks', 'sjokolade', 'godteri', 'smagodt', 'kjeks', 'notter'],
  household: [
    'toilet', 'tissue', 'detergent', 'soap', 'shampoo', 'toothpaste', 'dishwasher', 'cleaning', 'bin bags', 'foil',
    'dopapir', 'toalettpapir', 'torkerull', 'servietter', 'vaskemiddel', 'oppvask', 'sape', 'tannkrem', 'sjampo', 'soppelpose', 'folie', 'bleier',
  ],
};
const PHRASES = Object.entries(KEYWORDS).flatMap(([id, words]) => words.map((w) => [normalise(w), id] as const));

/** Category id guessed from a product name; 'other' when nothing matches. The user's choice always wins over this. */
export function guessCategory(name: string): string {
  const n = ` ${normalise(name)} `;
  let best: { id: string; len: number } | null = null;
  for (const [w, id] of PHRASES) {
    const hit = w.length >= 4 ? n.includes(` ${w}`) : n.includes(` ${w} `);
    // Longest keyword wins: "ice cream" (frozen) over "cream" (dairy), "kjottdeig" over "kjott".
    if (hit && (!best || w.length > best.len)) best = { id, len: w.length };
  }
  return best?.id ?? 'other';
}
