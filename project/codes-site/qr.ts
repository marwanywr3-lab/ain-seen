import QRCode from "qrcode";

export const MAX_QR_PER_REQUEST = 5;

/** The QR squares of one code, row by row: "1" is dark. The page draws them itself. */
export function qrSquare(code: string): { size: number; bits: string } {
  const { modules } = QRCode.create(code, { errorCorrectionLevel: "M" });
  return { size: modules.size, bits: Array.from(modules.data, (dark) => (dark ? "1" : "0")).join("") };
}
