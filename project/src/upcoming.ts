// Categories announced before their questions exist: shown in the pickers, not selectable.
// When a category gets its questions, add it to categories.json and remove it from this list.
export const upcomingCategories = [
  ["c45", "CALL OF DUTY"],
  ["c46", "RED DEAD 2"],
  ["c47", "ONE PIECE"],
  ["c48", "ATTACK ON TITAN"],
  ["c49", "DEMON SLAYER"],
  ["c50", "MARVEL"],
  ["c51", "BETTER CALL SAUL"],
  ["c52", "STRANGER THINGS"],
  ["c53", "FROM"],
  ["c54", "THE OFFICE"],
  ["c55", "BATMAN / DC"],
  ["c56", "أفلام رعب"],
  ["c57", "الهلال"],
  ["c58", "النصر"],
  ["c59", "الاتحاد"],
].map(([id, name]) => ({ id: id!, name: name!, image: `./redesign/categories/${id}.webp` }));
