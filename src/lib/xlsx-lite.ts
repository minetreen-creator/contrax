/**
 * Just enough of the .xlsx format to read a plain one-sheet table (Henrico's monthly permit sheet),
 * with no dependency: an .xlsx is a zip of XML. Used by src/jobs/private-leads-sync.ts.
 */
import { inflateRawSync } from "node:zlib";

/** The files inside a zip, by name. Stored and deflated entries only, which is all an .xlsx uses. */
export function unzip(buf: Buffer): Record<string, Buffer> {
  const out: Record<string, Buffer> = {};
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  let p = buf.readUInt32LE(eocd + 16);
  const n = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nl = buf.readUInt16LE(p + 28);
    const el = buf.readUInt16LE(p + 30);
    const cl = buf.readUInt16LE(p + 32);
    const lo = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const data = buf.subarray(start, start + csize);
    out[name] = method === 0 ? Buffer.from(data) : inflateRawSync(data);
    p += 46 + nl + el + cl;
  }
  return out;
}

const unxml = (s: string): string =>
  s.replace(/_x000D_/g, " ").replace(/&lt;br\s*\/?&gt;/gi, ", ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

/** A sheet's rows as records keyed by the first row's headings. Numbers stay as text; the caller converts. PURE. */
export function sheetRecords(sheetXml: string, sharedStringsXml: string): Record<string, string>[] {
  const shared = [...sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unxml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
  const rows = [...sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => {
    const cells: Record<string, string> = {};
    for (const c of r[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const body = c[3] ?? "";
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("");
      cells[c[1]] = /t="s"/.test(c[2]) ? (shared[Number(v)] ?? "") : unxml(v);
    }
    return cells;
  });
  const head = rows[0] ?? {};
  return rows.slice(1).map((r) => Object.fromEntries(Object.entries(head).map(([col, name]) => [name, r[col] ?? ""])));
}

/** An Excel day count (days since 1899-12-30) as YYYY-MM-DD; null when it is not a sensible one. PURE. */
export function excelDay(v: string | undefined): string | null {
  const n = Number(v);
  if (!v || !Number.isFinite(n) || n < 20000 || n > 80000) return null;
  return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
}

const cellText = (xml: string): string => unxml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));

/**
 * A sheet's rows as plain lists of text, blank cells as "" (owner 2026-12-21: Houston's weekly permit
 * report has a title block above its heading row, so sheetRecords, which takes row one as the
 * headings, does not fit it). PURE.
 */
export function sheetRows(sheetXml: string, sharedStringsXml: string): string[][] {
  const shared = [...sharedStringsXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => cellText(m[1]));
  const rows: string[][] = [];
  for (const row of sheetXml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? "";
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      const body = c[2] ?? "";
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      const value = raw == null ? cellText(body) : /\bt="s"/.test(c[1]) ? (shared[Number(raw)] ?? "") : unxml(raw);
      const at = col > 0 ? col - 1 : cells.length;
      while (cells.length < at) cells.push("");
      cells[at] = value;
    }
    rows.push(cells);
  }
  return rows;
}

/** The first worksheet of an .xlsx file as rows of text. */
export function xlsxRows(buf: Buffer): string[][] {
  const files = unzip(buf);
  const sheet = Object.keys(files).filter((k) => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort()[0];
  if (!sheet) throw new Error("no worksheet in the file");
  return sheetRows(files[sheet].toString("utf8"), files["xl/sharedStrings.xml"]?.toString("utf8") ?? "");
}
