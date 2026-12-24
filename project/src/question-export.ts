import type { Question } from "./engine";

// ملف Excel حقيقي بدل CSV: لا يخلط الأعمدة حسب لغة الجهاز، ويفتح العربي سليمًا من اليمين لليسار.
const HEAD = ["الرقم", "رمز الفئة", "الفئة", "النقاط", "الصعوبة", "السؤال", "الخيار ١", "الخيار ٢", "الخيار ٣", "الخيار ٤", "الإجابة الصحيحة", "التلميح"];
const WIDTHS = [10, 10, 22, 8, 10, 70, 24, 24, 24, 24, 26, 30];
const esc = (v: unknown) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const col = (i: number) => String.fromCharCode(65 + i);
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

function sheet(questions: Question[]) {
  const rows = questions.map((q) => [q.id, q.categoryId, q.category, q.points, q.difficulty, q.question, ...[0, 1, 2, 3].map((i) => q.options?.[i] ?? ""), q.answer, q.hint] as unknown[]);
  const cell = (v: unknown, i: number, r: number, style = "") =>
    typeof v === "number" ? `<c r="${col(i)}${r}"${style}><v>${v}</v></c>` : `<c r="${col(i)}${r}"${style} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  return `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${WIDTHS.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData><row r="1">${HEAD.map((h, i) => cell(h, i, 1, ' s="1"')).join("")}</row>${rows.map((row, n) => `<row r="${n + 2}">${row.map((v, i) => cell(v, i, n + 2)).join("")}</row>`).join("")}</sheetData><autoFilter ref="A1:${col(HEAD.length - 1)}${rows.length + 1}"/></worksheet>`;
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const deflate = async (raw: Uint8Array) => new Uint8Array(await new Response(new Blob([raw as BlobPart]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());

const SHEET = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
/** Texts are packed; pictures already are, so their bytes go in as they came. */
export async function zip(files: [string, string | Uint8Array][], type = SHEET) {
  const parts: BlobPart[] = [], central: BlobPart[] = [];
  let offset = 0, centralSize = 0;
  for (const [name, content] of files) {
    const id = new TextEncoder().encode(name), text = typeof content === "string", raw = text ? new TextEncoder().encode(content) : content, data = text ? await deflate(raw) : raw;
    const common = (v: DataView, at: number) => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x800, true); v.setUint16(at + 4, text ? 8 : 0, true); v.setUint16(at + 8, 0x21, true);
      v.setUint32(at + 10, crc32(raw), true); v.setUint32(at + 14, data.length, true); v.setUint32(at + 18, raw.length, true); v.setUint16(at + 22, id.length, true);
    };
    const local = new DataView(new ArrayBuffer(30)); local.setUint32(0, 0x04034b50, true); common(local, 4);
    const entry = new DataView(new ArrayBuffer(46)); entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); common(entry, 6); entry.setUint32(42, offset, true);
    parts.push(local.buffer as ArrayBuffer, id, data as BlobPart); central.push(entry.buffer as ArrayBuffer, id);
    offset += 30 + id.length + data.length; centralSize += 46 + id.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, centralSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer as ArrayBuffer], { type });
}

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships", PKG = "http://schemas.openxmlformats.org/package/2006", MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";

export const questionsToExcel = (questions: Question[]) => zip([
  ["[Content_Types].xml", `${XML}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`],
  ["_rels/.rels", `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ["xl/workbook.xml", `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="الأسئلة" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ["xl/_rels/workbook.xml.rels", `${XML}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
  ["xl/styles.xml", `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
  ["xl/worksheets/sheet1.xml", sheet(questions)],
]);

export const jsonFile = (value: unknown) => new Blob([JSON.stringify(value, null, 2)], { type: "application/json" });
export const questionsToJson = (questions: Question[]) => jsonFile(questions);

export function saveFile(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
