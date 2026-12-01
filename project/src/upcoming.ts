// Categories announced before their questions exist: shown in the pickers, not selectable.
// When a category gets its questions, add it to categories.json and remove it from this list.
export const upcomingCategories: { id: string; name: string; image: string }[] = [
  ["c61", "FIFA"],
  ["c62", "WWE"],
].map(([id, name]) => ({ id: id!, name: name!, image: `./redesign/categories/${id}.webp` }));
