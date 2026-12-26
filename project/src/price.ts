/** «خمن السعر»: what counts as a right price. The dearer the product, the smaller the share a guess may miss by. */
export interface PriceRange { min: number; max: number }
export const PRICE_UNIT = "ريال";
const half = (n: number) => Math.round(n * 2) / 2;
const missOf = (price: number) => (price <= 20 ? Math.max(1, price * 0.2) : price <= 100 ? price * 0.15 : price <= 500 ? price * 0.1 : price * 0.08);
export const priceRange = (price: number, miss = missOf(price)): PriceRange => ({ min: Math.max(0.5, half(price - miss)), max: half(price + miss) });
/**
 * How far off a guess may be this time. Players see it as «±», so it moves around the rule by chance (`luck`, 0 to 1):
 * a fixed share would give the price away.
 */
export function priceMargin(price: number, luck: number): number {
  const miss = missOf(price) * (0.75 + luck * 0.65);
  const step = price <= 20 ? 0.5 : price <= 200 ? 1 : 5;
  return Math.max(1, Math.round(miss / step) * step);
}
/** The number in what a team typed: Arabic or English digits, with or without the word «ريال». */
export function priceOf(text: string): number | null {
  const plain = text
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/٬|,(?=\d{3}(?!\d))/g, "")
    .replace(/[٫,]/g, ".");
  const found = /\d+(\.\d+)?/.exec(plain);
  return found ? Number(found[0]) : null;
}
export const inPrice = (range: PriceRange, text: string): boolean => {
  const n = priceOf(text);
  return n !== null && n >= range.min && n <= range.max;
};
