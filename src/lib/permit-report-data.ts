/** The monthly permit report's counts (permit-report.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { MARKET_PAGES } from "./market-pages";
import { buildPermitReport, reportMonths, type PermitReport, type SourceMonth } from "./permit-report";

export const getPermitReport = createServerFn({ method: "GET" }).handler(async (): Promise<PermitReport | null> => {
  try {
    const { sql } = await import("~/db");
    const today = new Date();
    const { start } = reportMonths(today);
    // One read: how each source dates its permits (see SourceMonth.basis), then its permits by month on that date.
    const rows = (await sql()`
      WITH s AS (
        SELECT source, COUNT(applied_at)::float / COUNT(*) AS pa, COUNT(issued_at)::float / COUNT(*) AS pi
        FROM private_leads WHERE kind IS DISTINCT FROM 'plan' GROUP BY 1
      ), x AS (
        SELECT p.source,
               CASE WHEN s.pa < 0.05 THEN 'issued' WHEN s.pi < 0.90 THEN 'filed' ELSE 'mixed' END AS basis,
               CASE WHEN s.pa < 0.05 THEN p.issued_at ELSE COALESCE(p.applied_at, p.issued_at) END AS d
        FROM private_leads p JOIN s USING (source) WHERE p.kind IS DISTINCT FROM 'plan'
      )
      SELECT source, basis, to_char(date_trunc('month', d), 'YYYY-MM') AS month, COUNT(*)::int AS n, MAX(d)::text AS latest
      FROM x WHERE d >= ${start}::date AND d <= CURRENT_DATE + 1
      GROUP BY 1, 2, 3`) as SourceMonth[];
    return buildPermitReport(rows, MARKET_PAGES, today);
  } catch (e) {
    console.error("[permit-report] unavailable:", (e as Error).message);
    return null;
  }
});
