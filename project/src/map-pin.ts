/** «حدد الدولة»: a map of countries without names. Its picture is always this large, and a pin is a place on it. */
export const MAP_SIZE = { width: 1000, height: 700 } as const;
export type Ring = [number, number][];
export interface Pin { x: number; y: number }
/** How a pin is kept among the answers of a question. */
export const pinText = ({ x, y }: Pin): string => `${x},${y}`;
export const readPin = (text: string): Pin | null => {
  const [x, y] = text.split(",").map(Number);
  return validPin({ x, y }) ? { x: x!, y: y! } : null;
};
export const validPin = (p: { x: unknown; y: unknown }): boolean =>
  Number.isInteger(p.x) && Number.isInteger(p.y) && Number(p.x) >= 0 && Number(p.x) <= MAP_SIZE.width && Number(p.y) >= 0 && Number(p.y) <= MAP_SIZE.height;
/** Whether a pin is inside a country: in an odd number of its rings, so a country inside another one is left out. */
export const inArea = (area: readonly Ring[], { x, y }: Pin): boolean => {
  let inside = false;
  for (const ring of area)
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  return inside;
};
export const areaPath = (area: readonly Ring[]): string => area.map((ring) => `M${ring.map((p) => p.join(" ")).join("L")}Z`).join("");
