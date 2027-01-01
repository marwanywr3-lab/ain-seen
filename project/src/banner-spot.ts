/** The logo on a banner: its distance from the right and the top of the picture and its width, all in percent. */
export interface Spot { right: number; top: number; width: number }
export type Shape = "phone" | "wide";
export type Spots = Partial<Record<Shape, Spot>>;
/** Width over height of each picture's frame, and of the logo. */
export const FRAMES: Record<Shape, number> = { phone: 1, wide: 1920 / 820 };
const LOGO = 520 / 487;
export const USUAL: Record<Shape, Spot> = { phone: { right: 4.5, top: 4, width: 26 }, wide: { right: 3, top: 6, width: 12.5 } };
export const WIDTHS: Record<Shape, { min: number; max: number }> = { phone: { min: 10, max: 70 }, wide: { min: 5, max: 35 } };

const round = (n: number) => Math.round(n * 10) / 10;
/** Keeps the whole logo inside the picture. */
export function fitSpot(shape: Shape, spot: Spot): Spot {
  const width = Math.min(WIDTHS[shape].max, Math.max(WIDTHS[shape].min, spot.width));
  const tall = (width / LOGO) * FRAMES[shape];
  return { right: round(Math.min(100 - width, Math.max(0, spot.right))), top: round(Math.min(100 - tall, Math.max(0, spot.top))), width: round(width) };
}
export function cleanSpots(input: unknown): Spots {
  const given = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>, spots: Spots = {};
  for (const shape of ["phone", "wide"] as const) {
    const spot = given[shape] as Spot | undefined;
    if (spot === undefined) continue;
    if (!spot || ![spot.right, spot.top, spot.width].every((n) => typeof n === "number" && Number.isFinite(n))) throw Error("مكان الشعار غير صالح.");
    spots[shape] = fitSpot(shape, spot);
  }
  return spots;
}
export function readSpots(text: unknown): Spots {
  try { return cleanSpots(JSON.parse(String(text || "{}"))); } catch { return {}; }
}
