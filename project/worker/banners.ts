import { cleanSpots } from "../src/banner-spot.ts";
import { refuse, type Staff } from "./roles.ts";

/** Banners of the welcome and home pages. Images are small (resized in the browser) and kept in D1 as data URLs. */
export const MAX_BANNERS = 8;
const MAX_IMAGE = 450_000;
const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export function cleanLink(value: unknown): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) return "";
  let url: URL;
  try { url = new URL(text); } catch { throw Error("الرابط غير صالح."); }
  if (url.protocol !== "https:" || url.username || url.password || text.length > 500) throw Error("الرابط لازم يبدأ بـ https://");
  return url.href;
}

const STAMPS = ["logo", "box", "light", "none"], PLACES = ["both", "welcome", "home"];

export function cleanImage(value: unknown): string {
  const image = typeof value === "string" ? value : "";
  if (image.length > MAX_IMAGE) throw Error("الصورة كبيرة، اختر صورة أصغر.");
  if (!IMAGE.test(image)) throw Error("الملف ليس صورة مدعومة.");
  return image;
}

/** How Bulbul's logo is stamped on the picture, and which page shows it. */
export function cleanOptions(input: unknown): { stamp: string; place: string } {
  const value = (input ?? {}) as Record<string, unknown>;
  const stamp = value.stamp ?? "logo", place = value.place ?? "both";
  if (!STAMPS.includes(stamp as string) || !PLACES.includes(place as string)) throw Error("خيار غير معروف.");
  return { stamp: stamp as string, place: place as string };
}

export function cleanBanner(input: unknown) {
  const value = (input ?? {}) as Record<string, unknown>;
  return { image: cleanImage(value.image), wide: value.wide ? cleanImage(value.wide) : "", link: cleanLink(value.link), spots: JSON.stringify(cleanSpots(value.spots)), ...cleanOptions(value) };
}

export async function bannerRoutes(req: Request, db: D1Database, staff: () => Promise<Staff | null>): Promise<Response | null> {
  const { pathname, searchParams } = new URL(req.url);
  if (pathname === "/banners" && req.method === "GET") {
    // A phone never downloads the wide picture, and a computer never downloads both.
    const image = searchParams.get("wide") ? "CASE WHEN wide<>'' THEN wide ELSE image END" : "image";
    const place = searchParams.get("place") === "home" ? "home" : "welcome";
    const rows = await db.prepare(`SELECT id,${image} AS image,link,stamp,spots FROM banners WHERE active=1 AND place IN ('both',?) ORDER BY position,id`).bind(place).all();
    // The banner of a competition shows on both pages while it runs, and leads to it.
    const now = Date.now(), running = await db.prepare(`SELECT -id AS id,${image} AS image,'#competition='||id AS link,stamp,spots FROM competitions WHERE starts_at<=? AND ends_at>? ORDER BY ends_at,id`).bind(now, now).all();
    return json({ banners: [...running.results, ...rows.results] });
  }
  if (pathname !== "/admin/banners" && !pathname.startsWith("/admin/banners/")) return null;
  const denied = refuse(await staff(), ["admin"]);
  if (denied) return denied;
  const list = async () => json({ banners: (await db.prepare("SELECT id,image,wide,link,active,position,stamp,place,spots FROM banners ORDER BY position,id").all()).results });
  if (pathname === "/admin/banners" && req.method === "GET") return list();
  if (req.method !== "POST") return json({ error: "طريقة غير مدعومة" }, 405);
  if (pathname === "/admin/banners") {
    const raw = await req.text();
    if (raw.length > 2 * MAX_IMAGE + 2000) throw Error("حجم الطلب كبير");
    const banner = cleanBanner(JSON.parse(raw));
    const count = await db.prepare("SELECT COUNT(*) AS total, COALESCE(MAX(position),0) AS last FROM banners").first<{ total: number; last: number }>();
    if ((count?.total ?? 0) >= MAX_BANNERS) throw Error("وصلت للحد الأعلى من البنرات، احذف واحدًا أولًا.");
    await db.prepare("INSERT INTO banners(image,wide,link,stamp,place,spots,active,position,created_at) VALUES(?,?,?,?,?,?,1,?,?)").bind(banner.image, banner.wide, banner.link, banner.stamp, banner.place, banner.spots, (count?.last ?? 0) + 1, Date.now()).run();
    return list();
  }
  const match = pathname.match(/^\/admin\/banners\/(\d+)\/(toggle|up|delete|options|wide)$/);
  if (!match) return json({ error: "غير موجود" }, 404);
  const id = Number(match[1]);
  if (match[2] === "delete") await db.prepare("DELETE FROM banners WHERE id=?").bind(id).run();
  else if (match[2] === "toggle") await db.prepare("UPDATE banners SET active=1-active WHERE id=?").bind(id).run();
  else if (match[2] === "options") {
    const value = (await req.json()) as Record<string, unknown>, { stamp, place } = cleanOptions(value);
    await db.prepare("UPDATE banners SET stamp=?,place=?,spots=COALESCE(?,spots) WHERE id=?").bind(stamp, place, value.spots === undefined ? null : JSON.stringify(cleanSpots(value.spots)), id).run();
  } else if (match[2] === "wide") {
    const raw = await req.text();
    if (raw.length > MAX_IMAGE + 2000) throw Error("حجم الطلب كبير");
    await db.prepare("UPDATE banners SET wide=? WHERE id=?").bind(cleanImage(JSON.parse(raw).wide), id).run();
  } else {
    const rows = (await db.prepare("SELECT id FROM banners ORDER BY position,id").all<{ id: number }>()).results.map((r) => r.id);
    const at = rows.indexOf(id);
    if (at > 0) {
      [rows[at - 1], rows[at]] = [rows[at]!, rows[at - 1]!];
      await db.batch(rows.map((row, i) => db.prepare("UPDATE banners SET position=? WHERE id=?").bind(i + 1, row)));
    }
  }
  return list();
}
