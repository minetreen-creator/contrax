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
