import { trackEvent } from "~/lib/track";
import { marketLabel } from "~/lib/private-list";
import { PASS_PUSH_BUTTON, PASS_PUSH_SMALL, passPushHead, passPushLine } from "~/lib/job-sample";

/**
 * The $19 pass box (owner 2026-12-26: "get rid of the 3 free jobs and push the $19 pass"). It sits
 * where the three-job sample form sat, on the same pages, and sends the visitor to the pass. The
 * sample is off: no form here, and /api/job-sample no longer sends.
 */
export function JobSample({ market = "", where }: { market?: string; trade?: string; where: string }) {
  return (
    <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
      <p className="text-lg font-extrabold text-[#0a1f44]">{passPushHead(market ? marketLabel(market) : "")}</p>
      <p className="mt-1 text-sm text-slate-700">{passPushLine}</p>
      <a href="/pricing#pass" onClick={() => trackEvent("pass_push_click", where)} className="mt-4 inline-block rounded-xl bg-[#0a1f44] px-6 py-3 text-base font-extrabold text-white hover:bg-[#12306a]">
        {PASS_PUSH_BUTTON}
      </a>
      <p className="mt-2 text-xs text-slate-500">{PASS_PUSH_SMALL}</p>
    </div>
  );
}
