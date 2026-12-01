// Categories announced before their questions exist: shown in the pickers, not selectable.
// When a category gets its questions, add it to categories.json and remove it from this list.
export const upcomingCategories: { id: string; name: string; image: string }[] = [
  ["c61", "FIFA"],
  ["c62", "WWE"],
  ["c63", "DEXTER"],
  ["c64", "GAME OF THRONES"],
  ["c65", "HARRY POTTER"],
  ["c66", "HUNTER × HUNTER"],
  ["c67", "مسيرة لاعب"],
  ["c68", "ما هو النادي"],
  ["c69", "مطاعم برجر"],
  ["c70", "شركات سعودية"],
  ["c71", "شركات أمريكية"],
  ["c72", "شطرنج"],
  ["c73", "البحرين"],
  ["c74", "الإمارات"],
  ["c75", "السعودية"],
].map(([id, name]) => ({ id: id!, name: name!, image: `./redesign/categories/${id}.webp` }));
