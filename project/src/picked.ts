// Categories chosen on the categories page, handed to the offline or solo screen that opens next.
export type PlayMode = "online" | "offline" | "solo";
let handed: string[] = [];

export const handCategories = (ids: string[]) => {
  handed = [...ids];
};
export const handedCategories = (): string[] => [...handed];
export const clearHandedCategories = () => {
  handed = [];
};
