/** The monthly permit report's counts (permit-report.ts). The database is read inside the server function only. */
import { createServerFn } from "@tanstack/react-start";
import { MARKET_PAGES } from "./market-pages";
import { buildPermitReport, reportMonths, type PermitReport, type SourceMonth } from "./permit-report";

export const getPermitReport = createServerFn({ method: "GET" }).handler(async (): Promise<PermitReport | null> => {
  try {
    const { sql } = await import("~/db");
    const today = new Date();
    const { start, end } = reportMonths(today);
    const rows = (await sql()`
      SELECT source, to_char(date_trunc('month', COALESCE(applied_at, issued_at)), 'YYYY-MM') AS month, COUNT(*)::int AS n
      FROM private_leads
      WHERE kind IS DISTINCT FROM 'plan' AND COALESCE(applied_at, issued_at) >= ${start}::date AND COALESCE(applied_at, issued_at) < ${end}::date
      GROUP BY 1, 2`) as SourceMonth[];
    return buildPermitReport(rows, MARKET_PAGES, today);
  } catch (e) {
    console.error("[permit-report] unavailable:", (e as Error).message);
    return null;
  }
});
