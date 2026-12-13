import jsQR from "jsqr";
import { isValidCode, normalizeCode } from "./access-codes";

/** Phone photos are huge; the scanner is faster and steadier on a smaller copy, so try two sizes. */
const SIZES = [1000, 600];

/** The activation code inside a photo of its QR square, or null when none can be read. */
export async function readCodeFromPhoto(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    for (const size of SIZES) {
      const scale = Math.min(1, size / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const found = jsQR(pixels.data, pixels.width, pixels.height);
      if (found && isValidCode(normalizeCode(found.data))) return found.data;
    }
    return null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
