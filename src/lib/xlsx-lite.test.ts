import { expect, test } from "bun:test";
import { deflateRawSync } from "node:zlib";
import { sheetRows, unzip, xlsxRows } from "./xlsx-lite";

/** Builds a small zip in memory, one stored entry and the rest deflated, the way an .xlsx is packed. */
function zip(files: Record<string, string>): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let i = 0;
  for (const [name, body] of Object.entries(files)) {
    const raw = enc.encode(body);
    const method = i++ === 0 ? 0 : 8;
    const data = method === 0 ? raw : new Uint8Array(deflateRawSync(raw));
    const n = enc.encode(name);
    const local = new Uint8Array(30 + n.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(8, method, true); lv.setUint32(18, data.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, n.length, true);
    local.set(n, 30);
    const cd = new Uint8Array(46 + n.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, method, true); cv.setUint32(20, data.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, n.length, true); cv.setUint32(42, offset, true);
    cd.set(n, 46);
    parts.push(local, data); central.push(cd);
    offset += local.length + data.length;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

const SHARED = `<sst><si><t>Zip Code</t></si><si><t>Building Pmt</t></si><si><r><t>NEW OFFICE </t></r><r><t>&amp; SHELL</t></r></si></sst>`;
const SHEET = `<worksheet><sheetData><row r="5"><c r="A5" t="s"><v>0</v></c></row><row r="6"><c r="A6"><v>77002</v></c><c r="C6" t="s"><v>1</v></c><c r="F6" t="s"><v>2</v></c><c r="G6" t="inlineStr"><is><t>x</t></is></c></row></sheetData></worksheet>`;

test("the small xlsx reader opens a zip and reads the first sheet as rows of text (owner 2026-12-21, Houston)", () => {
  expect(sheetRows(SHEET, SHARED)).toEqual([["Zip Code"], ["77002", "", "Building Pmt", "", "", "NEW OFFICE & SHELL", "x"]]);
  const z = Buffer.from(zip({ "[Content_Types].xml": "<Types/>", "xl/sharedStrings.xml": SHARED, "xl/worksheets/sheet1.xml": SHEET }));
  expect(Object.keys(unzip(z))).toEqual(["[Content_Types].xml", "xl/sharedStrings.xml", "xl/worksheets/sheet1.xml"]);
  expect(xlsxRows(z)[1][5]).toBe("NEW OFFICE & SHELL");
  expect(() => unzip(Buffer.alloc(40))).toThrow();
});
