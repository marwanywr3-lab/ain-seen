/** «حفظ المباريات»: an account keeps one unfinished match played with others and one played alone. */
export type Slot = "group" | "solo";
export const saveKinds = ["room", "offline", "guess", "mime", "cup", "solo"] as const;
export type SaveKind = (typeof saveKinds)[number];
export const slotOf = (kind: SaveKind): Slot => (kind === "solo" ? "solo" : "group");
/** What the card of a saved match shows. */
export interface SavedInfo { names?: string[]; scores?: number[]; note?: string }
export interface SavedMatch { id: string; kind: SaveKind; info: SavedInfo; updatedAt: number }
/** What a new match asks to be kept as; the id is that of a tournament that goes on with its next match. */
export interface SaveAs { kind: SaveKind; id?: string }
