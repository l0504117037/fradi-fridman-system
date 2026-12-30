import { crc32, deflateRawSync } from "zlib";

// יצירת קובץ אקסל (xlsx) פשוט, גיליון אחד מימין לשמאל, בלי חבילה חיצונית.
// קובץ xlsx הוא קובץ ZIP שיש בו כמה קובצי XML

export type CellValue = string | number | Date | "";
export type RowStyle = "normal" | "title" | "head" | "total";
export interface SheetRow {
  cells: CellValue[];
  style?: RowStyle;
}

// תווי בקרה אסורים ב-XML, ואקסל לא היה פותח את הקובץ
const escapeXml = (text: string): string =>
  text
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const columnName = (index: number): string =>
  (index >= 26 ? columnName(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));

// המספר הוא המיקום ברשימת העיצובים (cellXfs) למטה
const STYLE_IDS: Record<RowStyle, number> = { normal: 0, title: 2, head: 3, total: 4 };
const DATE_STYLE = 1;

const STYLES = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="3"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="14"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFAF4EC"/></patternFill></fill></fills>
<borders count="3"><border/><border><left/><right/><top/><bottom style="thin"/></border><border><left/><right/><top style="thin"/><bottom/></border></borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="5">
<xf applyAlignment="1"><alignment horizontal="right"/></xf>
<xf numFmtId="164" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf fontId="1" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
<xf fontId="2" borderId="2" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right"/></xf>
</cellXfs></styleSheet>`;

const cellXml = (value: CellValue, ref: string, style: number): string => {
  if (value === "") return style ? `<c r="${ref}" s="${style}"/>` : "";
  // אקסל שומר תאריך כמספר הימים מ-30/12/1899
  if (value instanceof Date) return `<c r="${ref}" s="${DATE_STYLE}"><v>${value.getTime() / 86_400_000 + 25569}</v></c>`;
  if (typeof value === "number") return `<c r="${ref}" s="${style}"><v>${value}</v></c>`;
  // נשמר כטקסט ולא כנוסחה, גם אם הוא מתחיל ב-=
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
};

const zip = (files: [name: string, content: string][]): Buffer => {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const nameBytes = Buffer.from(name);
    // השדות המשותפים לכותרת של הקובץ ולרשימת הקבצים שבסוף
    const info = Buffer.alloc(26);
    info.writeUInt16LE(20, 0); // גרסת ZIP
    info.writeUInt16LE(8, 4); // שיטת דחיסה: deflate
    info.writeUInt16LE(0x21, 8); // תאריך קבוע: 1/1/1980
    info.writeUInt32LE(crc32(raw), 10);
    info.writeUInt32LE(data.length, 14);
    info.writeUInt32LE(raw.length, 18);
    info.writeUInt16LE(nameBytes.length, 22);

    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    directory.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), info, position, nameBytes);

    const local = [Buffer.from("PK\x03\x04", "latin1"), info, nameBytes, data];
    parts.push(...local);
    offset += local.reduce((s, b) => s + b.length, 0);
  }
  const list = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, list, end]);
};

const HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const TYPES = "application/vnd.openxmlformats-officedocument.spreadsheetml";

export const XLSX_TYPE = `${TYPES}.sheet`;

// frozenRows: כמה שורות עליונות נשארות במקום בזמן גלילה
export const buildXlsx = (sheetName: string, rows: SheetRow[], widths: number[], frozenRows: number): Buffer => {
  const rowsXml = rows.map(({ cells, style = "normal" }, r) =>
    `<row r="${r + 1}">${cells.map((v, c) => cellXml(v, `${columnName(c)}${r + 1}`, STYLE_IDS[style])).join("")}</row>`
  ).join("");
  const colsXml = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("");

  return zip([
    ["[Content_Types].xml", `${HEADER}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPES}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TYPES}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPES}.styles+xml"/></Types>`],
    ["_rels/.rels", `${HEADER}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${HEADER}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${RELS}"><sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${HEADER}<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELS}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`],
    ["xl/styles.xml", HEADER + STYLES],
    ["xl/worksheets/sheet1.xml", `${HEADER}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="${frozenRows}" topLeftCell="A${frozenRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${colsXml}</cols><sheetData>${rowsXml}</sheetData></worksheet>`],
  ]);
};
