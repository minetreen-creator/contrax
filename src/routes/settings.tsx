import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useCallback, useEffect } from "react";
import { getCurrentUser, type AuthUser } from "~/lib/auth";
import { checkTrial, type TrialStatus } from "~/lib/trial";
import { SPECIALTY_OPTIONS, daysUntilExpiry, type License } from "~/lib/healthcare";
import { CERTIFICATIONS, certificationDaysRemaining, certificationStatus } from "~/lib/certifications";
import { NaicsTypeahead, naicsTitle } from "~/components/NaicsTypeahead";
import { openBillingPortal } from "~/lib/checkout";
import { cleanOtherTrades, MAX_OTHER_TRADES, OTHER_TRADE_MAX } from "~/lib/other-trades";
import { trackEvent } from "~/lib/track";

// ── Constants ─────────────────────────────────────────────────────────────────

const NAICS_MAX = 10; // hard cap on saved (active + inactive) codes

const INDUSTRIES = [
  { value: "Construction", label: "Construction" },
  { value: "IT Services", label: "IT Services" },
  { value: "Landscaping", label: "Landscaping" },
  { value: "Janitorial", label: "Janitorial" },
  { value: "Security", label: "Security" },
  { value: "HVAC", label: "HVAC" },
  { value: "Plumbing & Electrical", label: "Plumbing & Electrical" },
  { value: "Marketing Agency", label: "Marketing Agency" },
  { value: "Manufacturing", label: "Manufacturing" },
  { value: "Other", label: "Other" },
] as const;

const US_STATES = [
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA",
  "HI","ID","IL","IN","IA","KS","KY","LA","ME","MD",
  "MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ",
  "NM","NY","NC","ND","OH","OK","OR","PA","RI","SC",
  "SD","TN","TX","UT","VT","VA","WA","WV","WI","WY","DC",
  // US territories (owner 2026-10-28).
  "PR","GU","VI","AS","MP",
];

// CERTIFICATIONS is imported from ~/lib/certifications (shared with the
// dashboard status card and /tracking certifications tab).

const REVENUE_RANGES = [
  { value: "Under $500K", label: "Under $500K" },
  { value: "$500K–$1M", label: "$500K–$1M" },
  { value: "$1M–$5M", label: "$1M–$5M" },
  { value: "$5M–$10M", label: "$5M–$10M" },
  { value: "$10M–$50M", label: "$10M–$50M" },
  { value: "$50M+", label: "$50M+" },
] as const;

// ── Types ────────────────────────────────────────────────────────────────────

interface SettingsFormData {
  businessName: string;
  uei: string;
  cageCode: string;
  duns: string;
  samExpiration: string;
  certifications: string[];
  certificationDates: Record<string, string>;
  yearsInBusiness: string;
  employeeCount: string;
  annualRevenue: string;
  pastPerformance: string;
  capabilityStatement: string;
  industry: string;
  /** Extra trades this business bids on (src/lib/other-trades.ts); stored in service_categories. */
  otherTrades: string[];
  locations: string[];
  naicsCodes: string[];
  naicsInactiveCodes: string[];
  specialties: string[];
  licenses: License[];
  typicalContractValue: string;
}

// ── Route ────────────────────────────────────────────────────────────────────

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ name: "robots", content: "noindex, nofollow" }] }),
  loader: () => getCurrentUser(),
  component: SettingsRoute,
});

// ── Toast ────────────────────────────────────────────────────────────────────

function SuccessToast({ message, onClose }: { message: string; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <div className="fixed top-20 right-6 z-50 animate-slide-in rounded-lg bg-green-600 px-5 py-3 text-sm font-medium text-white shadow-lg">
      <span className="mr-2">✓</span>
      {message}
      <button onClick={onClose} className="ml-3 text-green-200 hover:text-white">&times;</button>
    </div>
  );
}

// ── Page Component ───────────────────────────────────────────────────────────

/**
 * Route wrapper: auth guard lives here so SettingsPage's hooks always run in
 * the same order (a loader-result flip used to change the hook count between
 * renders of the same fiber → React #300/#301).
 */
/**
 * Saved-bid calendar feed (src/lib/calendar-feed.ts): a private .ics link of
 * the member's saved bids' deadlines. Starter and up; the API answers 402 for
 * a free account, and the upgrade line is shown only after they ask for the
 * link (attempt-only, never on page view).
 */
function CalendarFeedSection() {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);

  async function request(reset: boolean) {
    setBusy(true);
    setMessage("");
    setCopied(false);
    try {
      const res = await fetch("/api/calendar-feed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(reset ? { reset: true } : {}),
      });
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string; message?: string };
      if (res.status === 402) {
        setLocked(true);
        return;
      }
      if (!res.ok || !body.url) {
        setMessage(body.error ?? "Could not get your calendar link. Please try again.");
        return;
      }
      setUrl(body.url);
      if (reset) setMessage("New link created. The old link no longer works.");
    } catch {
      setMessage("Could not get your calendar link. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Calendar</h2>
          <p className="text-sm text-slate-500">
            Your saved bids' deadlines in Google Calendar, Outlook or Apple Calendar, with reminders 2 days and 1 day before.
          </p>
        </div>
        {!url && !locked && (
          <button
            type="button"
            onClick={() => request(false)}
            disabled={busy}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
          >
            {busy ? "Getting link…" : "Get my calendar link"}
          </button>
        )}
      </div>
      {locked && (
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
          <span>The calendar feed is part of Starter ($19 a month, or $90 a year).</span>
          <a href="/upgrade" className="shrink-0 font-semibold text-blue-700 underline hover:text-blue-800">See plans →</a>
        </div>
      )}
      {url && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              readOnly
              value={url}
              aria-label="Your private calendar link"
              onFocus={(e) => e.currentTarget.select()}
              className="block w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700"
            />
            <button
              type="button"
              onClick={copy}
              className="shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Google Calendar: Other calendars → + → From URL, then paste. Outlook: Add calendar → Subscribe from web.
            Keep this link private; anyone with it can see your saved bids' deadlines.
          </p>
          <button
            type="button"
            onClick={() => request(true)}
            disabled={busy}
            className="text-xs font-semibold text-slate-500 underline hover:text-slate-700 disabled:opacity-60"
          >
            Reset link
          </button>
        </div>
      )}
      {message && <p className="mt-3 text-sm text-slate-600">{message}</p>}
    </section>
  );
}

/**
 * "Connect with Thumbtack" (thumbtack.server.ts). Hidden until the Thumbtack
 * credentials are configured; reads ?thumbtack=<status> after the callback.
 */
const THUMBTACK_MESSAGES: Record<string, string> = {
  connected: "Thumbtack connected. Your services and service area are now linked.",
  denied: "Thumbtack connection was cancelled.",
  invalid: "That Thumbtack link expired. Please try connecting again.",
  error: "Thumbtack couldn't be connected right now. Please try again.",
  unavailable: "Thumbtack connection isn't available yet.",
};

function ThumbtackSection() {
  const [state, setState] = useState<{ available: boolean; connected: boolean; connectedAt: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [check, setCheck] = useState<Record<string, unknown> | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get("thumbtack");
    if (status && THUMBTACK_MESSAGES[status]) setNotice(THUMBTACK_MESSAGES[status]!);
    fetch("/api/thumbtack/connection")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setState(j))
      .catch(() => setState(null));
  }, []);

  if (!state?.available) return null;

  const disconnect = async () => {
    setBusy(true);
    try {
      const r = await fetch("/api/thumbtack/connection", { method: "DELETE" });
      if (r.ok) {
        setState({ ...state, connected: false, connectedAt: null });
        setNotice("Thumbtack disconnected. We deleted the Thumbtack data we stored.");
      }
    } finally {
      setBusy(false);
    }
  };

  // Proves automatic token refresh (Thumbtack PINT-4484): renews the token now and re-reads the profile with it.
  const testRefresh = async () => {
    setChecking(true);
    try {
      const r = await fetch("/api/thumbtack/refresh-check", { method: "POST" });
      setCheck(await r.json().catch(() => ({ error: `HTTP ${r.status}` })));
    } catch (e) {
      setCheck({ error: e instanceof Error ? e.message : "Request failed" });
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Thumbtack</h2>
          <p className="text-sm text-slate-500">
            Link your Thumbtack Pro account so Contrax can match government bids to the services and area you already list there.
          </p>
        </div>
        {state.connected ? (
          <button
            type="button"
            disabled={busy}
            onClick={disconnect}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Disconnect
          </button>
        ) : (
          <a href="/api/thumbtack/connect" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700">
            Connect Thumbtack
          </a>
        )}
      </div>
      {state.connected && state.connectedAt && (
        <p className="mt-3 text-xs text-slate-400">Connected {new Date(state.connectedAt).toLocaleDateString()}. We read only your business profile, never leads or messages.</p>
      )}
      {notice && <p className="mt-3 text-sm text-slate-700">{notice}</p>}
      {state.connected && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <button
            type="button"
            disabled={checking}
            onClick={testRefresh}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            {checking ? "Testing…" : "Test token refresh"}
          </button>
          {check && (
            <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <p className={`mb-2 font-semibold ${check.refreshed && check.profileReadWithNewToken ? "text-emerald-700" : "text-red-700"}`}>
                {check.refreshed && check.profileReadWithNewToken
                  ? "Token refresh works: renewed and used the new token."
                  : check.connected === false
                    ? "No Thumbtack connection found."
                    : "Token refresh check failed."}
              </p>
              <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 break-all">
                {Object.entries(check).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-slate-500">{k}</dt>
                    <dd className="font-mono">{String(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function SettingsRoute() {
  const currentUser = Route.useLoaderData();
  const navigate = useNavigate();
  // Redirect if not logged in
  if (!currentUser) {
    navigate({ to: "/login" });
    return null;
  }
  return <SettingsPage currentUser={currentUser} />;
}
function SettingsPage({ currentUser }: { currentUser: AuthUser }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [trial, setTrial] = useState<TrialStatus | null>(null);
  useEffect(() => { checkTrial().then(setTrial).catch(() => {}); }, []);

  // Plan-tier billing portal ("Manage subscription"). Only a user on one of the
  // three paid ladder tiers has a Stripe subscription to manage.
  const [billingBusy, setBillingBusy] = useState(false);
  const [billingMessage, setBillingMessage] = useState("");
  const isPaidTier =
    trial?.planTier === "starter" ||
    trial?.planTier === "professional" ||
    trial?.planTier === "agency";
  const handleManageSubscription = useCallback(async () => {
    setBillingBusy(true);
    setBillingMessage("");
    try {
      const result = await openBillingPortal();
      // On success the browser has already been redirected to Stripe.
      if (!result.ok) setBillingMessage(result.error);
    } finally {
      setBillingBusy(false);
    }
  }, []);

  const [form, setForm] = useState<SettingsFormData>({
    businessName: "",
    uei: "",
    cageCode: "",
    duns: "",
    samExpiration: "",
    certifications: [],
    certificationDates: {},
    yearsInBusiness: "",
    employeeCount: "",
    annualRevenue: "",
    pastPerformance: "",
    capabilityStatement: "",
    industry: "",
    otherTrades: [],
    locations: [],
    naicsCodes: [],
    naicsInactiveCodes: [],
    specialties: [],
    licenses: [],
    typicalContractValue: "",
  });

  // Fetch profile on mount
  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch("/api/profile-data", { method: "GET" });
        const profile = res.ok ? await res.json() : null;
        if (!cancelled && profile) {
          setForm({
            businessName: profile.business_name,
            uei: profile.uei ?? "",
            cageCode: profile.cage_code ?? "",
            duns: profile.duns ?? "",
            samExpiration: profile.sam_expiration ?? "",
            certifications: profile.certifications,
            certificationDates: profile.certification_dates,
            yearsInBusiness: profile.years_in_business != null ? String(profile.years_in_business) : "",
            employeeCount: profile.employee_count != null ? String(profile.employee_count) : "",
            annualRevenue: profile.annual_revenue ?? "",
            pastPerformance: profile.past_performance_summary ?? "",
            capabilityStatement: profile.capability_statement ?? "",
            typicalContractValue: profile.typical_contract_value ?? "",
            industry: profile.industry,
            otherTrades: cleanOtherTrades(profile.service_categories, profile.industry),
            locations: profile.locations,
            naicsCodes: profile.naics_codes,
            naicsInactiveCodes: profile.naics_inactive_codes ?? [],
            specialties: profile.specialties,
            licenses: Array.isArray(profile.licenses) ? profile.licenses : [],
          });
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const updateField = useCallback((field: keyof SettingsFormData, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  }, []);

  const [otherTradeDraft, setOtherTradeDraft] = useState("");
  const addOtherTrade = () => {
    setForm((prev) => ({ ...prev, otherTrades: cleanOtherTrades([...prev.otherTrades, otherTradeDraft], prev.industry) }));
    setOtherTradeDraft("");
    trackEvent("settings_other_trade_add");
  };

  const toggleCertification = useCallback((cert: string) => {
    setForm((prev) => ({
      ...prev,
      certifications: prev.certifications.includes(cert)
        ? prev.certifications.filter((c) => c !== cert)
        : [...prev.certifications, cert],
    }));
  }, []);

  const updateCertificationDate = useCallback((cert: string, date: string) => {
    setForm((prev) => ({
      ...prev,
      certificationDates: { ...prev.certificationDates, [cert]: date },
    }));
  }, []);

  // ── NAICS multi-code editing (shared typeahead + per-code on/off toggles) ──
  // `naicsCodes` = ACTIVE codes (used for matching/recommendations everywhere).
  // `naicsInactiveCodes` = saved-but-toggled-off codes (kept, not matched).
  // bank = active + inactive, hard-capped at NAICS_MAX (10).
  const naicsActive = Array.isArray(form.naicsCodes) ? form.naicsCodes : [];
  const naicsInactive = Array.isArray(form.naicsInactiveCodes) ? form.naicsInactiveCodes : [];
  const dedupe = (arr: string[]) => arr.filter((c, i, a) => a.indexOf(c) === i);
  const naicsBank = dedupe([...naicsActive, ...naicsInactive]);
  const bankFull = naicsBank.length >= NAICS_MAX;

  // The typeahead adds/removes ACTIVE codes. A code removed here is toggled OFF
  // (moved to inactive, still saved), not deleted. Additions past the 10-code
  // bank cap are rejected.
  const handleNaicsChange = (codes: string[]) => {
    setForm((prev) => {
      const prevActive = Array.isArray(prev.naicsCodes) ? prev.naicsCodes : [];
      const prevInactive = Array.isArray(prev.naicsInactiveCodes) ? prev.naicsInactiveCodes : [];
      const added = codes.filter((c) => !prevActive.includes(c));
      const removed = prevActive.filter((c) => !codes.includes(c));
      const bank = dedupe([...prevActive, ...prevInactive, ...added]);
      if (bank.length > NAICS_MAX && added.length > 0) return prev; // cap
      // re-activated codes drop from inactive; removed-from-active move to inactive
      const newInactive = dedupe([
        ...prevInactive.filter((c) => !added.includes(c)),
        ...removed,
      ]);
      return { ...prev, naicsCodes: codes, naicsInactiveCodes: newInactive };
    });
  };
  const toggleNaics = (code: string) => {
    setForm((prev) => {
      const active = Array.isArray(prev.naicsCodes) ? prev.naicsCodes : [];
      const inactive = Array.isArray(prev.naicsInactiveCodes) ? prev.naicsInactiveCodes : [];
      if (active.includes(code)) {
        return {
          ...prev,
          naicsCodes: active.filter((c) => c !== code),
          naicsInactiveCodes: inactive.includes(code) ? inactive : [...inactive, code],
        };
      }
      return {
        ...prev,
        naicsCodes: [...active, code],
        naicsInactiveCodes: inactive.filter((c) => c !== code),
      };
    });
  };
  const removeNaics = (code: string) => {
    setForm((prev) => ({
      ...prev,
      naicsCodes: (prev.naicsCodes || []).filter((c) => c !== code),
      naicsInactiveCodes: (prev.naicsInactiveCodes || []).filter((c) => c !== code),
    }));
  };


  const toggleLocation = useCallback((state: string) => {
    setForm((prev) => ({
      ...prev,
      locations: prev.locations.includes(state)
        ? prev.locations.filter((l) => l !== state)
        : [...prev.locations, state],
    }));
  }, []);

  const toggleSpecialty = useCallback((spec: string) => {
    setForm((prev) => ({
      ...prev,
      specialties: prev.specialties.includes(spec)
        ? prev.specialties.filter((s) => s !== spec)
        : [...prev.specialties, spec],
    }));
  }, []);

  const addCustomSpecialty = useCallback((value: string) => {
    const spec = value.trim();
    if (!spec) return;
    setForm((prev) =>
      prev.specialties.some((s) => s.toLowerCase() === spec.toLowerCase())
        ? prev
        : { ...prev, specialties: [...prev.specialties, spec] },
    );
  }, []);

  const updateLicense = useCallback((idx: number, patch: Partial<License>) => {
    setForm((prev) => ({
      ...prev,
      licenses: prev.licenses.map((l, i) => (i === idx ? { ...l, ...patch } : l)),
    }));
  }, []);

  const addLicense = useCallback(() => {
    setForm((prev) => ({ ...prev, licenses: [...prev.licenses, { type: "", state: "", expires: "" }] }));
  }, []);

  const removeLicense = useCallback((idx: number) => {
    setForm((prev) => ({ ...prev, licenses: prev.licenses.filter((_, i) => i !== idx) }));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSaving(true);

    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      }).then((r) => r.json());
      if (!res.success) throw new Error(res.error || "Failed to save. Please try again.");
      setToast("Settings saved successfully");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500">
          <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          <span className="text-sm">Loading settings...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Toast */}
      {toast && <SuccessToast message={toast} onClose={() => setToast("")} />}

      {/* Header */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-6 py-4 flex items-center justify-between">
          <a href="/dashboard" className="inline-flex items-center gap-2">
            <img src="/logo-horizontal.png" alt="Contrax" className="h-6 w-auto" />
          </a>
          <div>
            <span className="text-sm text-slate-500">{currentUser.email}</span>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-3xl px-6 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900">Business Settings</h1>
          <p className="mt-1 text-sm text-slate-500">
            Update your business profile to get better bid matches and stronger proposals.
          </p>
        </div>

        {/* Section: Plan & Trial */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 mb-1">Plan &amp; Trial</h2>
              <p className="text-sm text-slate-500">Your subscription status.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isPaidTier && (
                <button
                  type="button"
                  onClick={handleManageSubscription}
                  disabled={billingBusy}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:opacity-60"
                >
                  {billingBusy ? "Opening…" : "Manage subscription"}
                </button>
              )}
              <a href="/upgrade" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50">
                Manage plan
              </a>
            </div>
          </div>
          {billingMessage && (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {billingMessage}
            </p>
          )}
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current plan</p>
              <p className="mt-1 text-lg font-bold text-slate-900 capitalize">{trial?.planTier ?? "—"}</p>
              {trial?.active ? (
                <p className="mt-1 text-xs text-amber-700">Free trial — no card required</p>
              ) : trial && !trial.expired && trial.planTier ? (
                <p className="mt-1 text-xs text-green-700">Active subscription</p>
              ) : (
                <p className="mt-1 text-xs text-slate-400">No plan selected</p>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Trial status</p>
              {trial?.active ? (
                <p className="mt-1 text-lg font-bold text-slate-900">
                  {trial.daysLeft} day{trial.daysLeft === 1 ? "" : "s"} left
                </p>
              ) : trial?.expired || trial?.trialEnded ? (
                <p className="mt-1 text-lg font-bold text-red-600">Trial ended</p>
              ) : (
                <p className="mt-1 text-lg font-bold text-slate-900">{trial ? "Not in trial" : "…"}</p>
              )}
              {trial?.endsAt ? (
                <p className="mt-1 text-xs text-slate-500">
                  Ends {new Date(trial.endsAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                </p>
              ) : trial && !trial.expired && trial.planTier ? (
                <p className="mt-1 text-xs text-green-700">Paid plan — no trial</p>
              ) : null}
            </div>
          </div>
          {trial?.active && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <span>You're on your 7-day trial. When it ends your account moves to free Basic (search only) — choose a plan to keep the daily bid email, every state and trade, and AI scoring.</span>
              <a href="/upgrade" className="shrink-0 font-semibold text-blue-700 underline hover:text-blue-800">Upgrade now →</a>
            </div>
          )}
          {trial?.trialEnded && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700 sm:flex-row sm:items-center sm:justify-between">
              <span>Your trial has ended and your account is on free Basic (search only). Choose a plan to bring back the daily bid email and full access.</span>
              <a href="/upgrade" className="shrink-0 font-semibold text-blue-700 underline hover:text-blue-800">View plans →</a>
            </div>
          )}
          {trial?.expired && (
            <div className="mt-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
              <span>Your trial has ended — subscribe to regain access to your workspace and bid matches.</span>
              <a href="/upgrade" className="shrink-0 font-semibold text-red-800 underline hover:text-red-900">View plans →</a>
            </div>
          )}
        </section>
        {/* Section: Integrations */}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 mb-1">Integrations</h2>
              <p className="text-sm text-slate-500">Pipe bid matches into Zapier, Slack, CRM, and email with webhooks.</p>
            </div>
            <a href="/settings/integrations" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-700">
              Manage webhooks
            </a>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            When a new bid matches your profile, Contrax can POST it to any endpoint — including a Zapier webhook trigger — signed with your webhook secret.
          </p>
        </section>

        <CalendarFeedSection />

        <ThumbtackSection />

        <form onSubmit={handleSubmit} className="space-y-8">
          {/* Error */}
          {error && (
            <div className="rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
              {error}
            </div>
          )}

          {/* Section: Company Identity */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Company Identity</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="businessName" className="block text-sm font-medium text-slate-700">
                  Business Name
                </label>
                <input
                  id="businessName"
                  type="text"
                  value={form.businessName}
                  onChange={(e) => updateField("businessName", e.target.value)}
                  required
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="e.g., Acme Contracting LLC"
                />
              </div>
              <div>
                <label htmlFor="uei" className="block text-sm font-medium text-slate-700">
                  UEI
                </label>
                <input
                  id="uei"
                  type="text"
                  value={form.uei}
                  onChange={(e) => updateField("uei", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  placeholder="e.g., XXXX123456789"
                />
              </div>
              <div>
                <label htmlFor="cageCode" className="block text-sm font-medium text-slate-700">
                  CAGE Code
                </label>
                <input
                  id="cageCode"
                  type="text"
                  value={form.cageCode}
                  onChange={(e) => updateField("cageCode", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  placeholder="e.g., 1ABCD"
                />
              </div>
              <div>
                <label htmlFor="duns" className="block text-sm font-medium text-slate-700">
                  DUNS
                </label>
                <input
                  id="duns"
                  type="text"
                  value={form.duns}
                  onChange={(e) => updateField("duns", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 font-mono"
                  placeholder="e.g., 123456789"
                />
              </div>
            </div>
          </section>

          {/* Section: SAM Registration */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">SAM Registration</h2>
            <div className="max-w-xs">
              <label htmlFor="samExpiration" className="block text-sm font-medium text-slate-700">
                SAM Expiration Date
              </label>
              <input
                id="samExpiration"
                type="date"
                value={form.samExpiration}
                onChange={(e) => updateField("samExpiration", e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </section>

          {/* Section: Certifications */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-1">Certifications</h2>
            <p className="text-sm text-slate-500 mb-4">Track certification expiration dates so you never miss a renewal deadline. Dates are optional.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CERTIFICATIONS.map((cert) => {
                const checked = form.certifications.includes(cert.value);
                const date = form.certificationDates[cert.value] || "";
                const certDays = certificationDaysRemaining(date);
                const certSt = certificationStatus(certDays);
                const status = certSt.kind === "missing" ? null : certSt.label;
                return (
                  <div key={cert.value} className={`rounded-lg border p-3 transition-all ${checked ? "border-blue-500 bg-blue-50 shadow-sm" : "border-slate-200 bg-white"}`}>
                    <button type="button" onClick={() => toggleCertification(cert.value)} className={`flex w-full items-center gap-3 text-left text-sm ${checked ? "text-blue-700" : "text-slate-700"}`}>
                      <div className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${checked ? "border-blue-500 bg-blue-500" : "border-slate-300"}`}>
                        {checked && <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                      </div>
                      <span className="font-medium">{cert.label}</span>
                      {status && <span className={`ml-auto inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${certSt.badge}`}>{certSt.kind === "active" ? "🟢" : certSt.kind === "expired" ? "🔴" : "🟡"} {status}</span>}
                    </button>
                    {checked && <div className="mt-3 border-t border-blue-100 pt-2">
                      <label htmlFor={`cert-expiry-${cert.value}`} className="block text-xs font-medium text-slate-600">Expiration date <span className="font-normal text-slate-400">(optional)</span></label>
                      <input id={`cert-expiry-${cert.value}`} type="date" value={date} onChange={(e) => updateCertificationDate(cert.value, e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
                      {certSt.kind !== "missing" && (
                        <p className={`mt-1 text-[11px] font-medium ${certSt.text}`}>
                          {certSt.kind === "expired"
                            ? `Expired ${Math.abs(certDays)} day${Math.abs(certDays) !== 1 ? "s" : ""} ago`
                            : certDays === 0
                              ? "Expires today"
                              : `${certDays} day${certDays !== 1 ? "s" : ""} remaining`}
                        </p>
                      )}
                    </div>}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Section: Staffing Specialties */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-1">Staffing Specialties</h2>
            <p className="text-sm text-slate-500 mb-4">
              Select the healthcare roles your agency staffs. Contrax uses these to prioritize matching bids and to score role fit in win probability.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {SPECIALTY_OPTIONS.map((spec) => {
                const checked = form.specialties.includes(spec);
                return (
                  <button
                    key={spec}
                    type="button"
                    onClick={() => toggleSpecialty(spec)}
                    className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-sm transition-all ${
                      checked
                        ? "border-teal-500 bg-teal-50 text-teal-700 shadow-sm"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div
                      className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 transition-colors ${
                        checked ? "border-teal-500 bg-teal-500" : "border-slate-300"
                      }`}
                    >
                      {checked && (
                        <svg className="h-3 w-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                    {spec}
                  </button>
                );
              })}
            </div>
            {/* Custom specialty tag input */}
            <div className="mt-4 flex gap-2">
              <input
                id="customSpecialty"
                type="text"
                placeholder="Add a custom role (e.g., School Nurse, Telehealth RN)"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustomSpecialty((e.target as HTMLInputElement).value);
                    (e.target as HTMLInputElement).value = "";
                  }
                }}
                onBlur={(e) => {
                  if (e.target.value.trim()) {
                    addCustomSpecialty(e.target.value);
                    e.target.value = "";
                  }
                }}
                className="flex-1 rounded-lg border border-slate-300 px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              />
              <button
                type="button"
                onClick={() => {
                  const input = document.getElementById("customSpecialty") as HTMLInputElement | null;
                  if (input && input.value.trim()) {
                    addCustomSpecialty(input.value);
                    input.value = "";
                  }
                }}
                className="rounded-lg bg-teal-600 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-700 transition-colors"
              >
                Add
              </button>
            </div>
            {form.specialties.filter((s) => !SPECIALTY_OPTIONS.includes(s)).length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {form.specialties.filter((s) => !SPECIALTY_OPTIONS.includes(s)).map((s) => (
                  <span key={s} className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-700">
                    {s}
                    <button type="button" onClick={() => toggleSpecialty(s)} className="text-teal-400 hover:text-teal-600">&times;</button>
                  </span>
                ))}
              </div>
            )}
            <p className="mt-2 text-sm text-slate-500">
              {form.specialties.length} role{form.specialties.length !== 1 ? "s" : ""} selected
            </p>
          </section>

          {/* Section: Licenses & Credentials */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-lg font-semibold text-slate-900">Licenses &amp; Credentials</h2>
              <button
                type="button"
                onClick={addLicense}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
                Add License
              </button>
            </div>
            <p className="text-sm text-slate-500 mb-4">
              Track licenses, certifications, and clearances your staff hold. The compliance checker cross-references these against RFP requirements.
            </p>
            {form.licenses.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-400">
                No licenses added yet. Click &ldquo;Add License&rdquo; to track RN licenses, ACLS, BLS, clearances, and more.
              </div>
            ) : (
              <div className="space-y-3">
                {form.licenses.map((lic, idx) => {
                  const days = daysUntilExpiry(lic.expires);
                  const expired = days !== null && days < 0;
                  const expiringSoon = days !== null && !expired && days <= 90;
                  return (
                    <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-3">
                      <input
                        type="text"
                        value={lic.type}
                        onChange={(e) => updateLicense(idx, { type: e.target.value })}
                        placeholder="e.g., RN License, ACLS, BLS"
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <select
                        value={lic.state || ""}
                        onChange={(e) => updateLicense(idx, { state: e.target.value })}
                        className="w-full sm:w-40 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none bg-white"
                      >
                        <option value="">State (optional)</option>
                        {US_STATES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <input
                        type="date"
                        value={lic.expires || ""}
                        onChange={(e) => updateLicense(idx, { expires: e.target.value })}
                        className="w-full sm:w-44 rounded-lg border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        {expired ? (
                          <span className="inline-flex items-center rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-700">● Expired</span>
                        ) : expiringSoon ? (
                          <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">● {days === 0 ? "Expires today" : `${days}d left`}</span>
                        ) : lic.expires ? (
                          <span className="inline-flex items-center rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-700">✓ Valid</span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => removeLicense(idx)}
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          aria-label="Remove license"
                        >
                          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Section: Company Size */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Company Size</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="yearsInBusiness" className="block text-sm font-medium text-slate-700">
                  Years in Business
                </label>
                <input
                  id="yearsInBusiness"
                  type="number"
                  min="0"
                  value={form.yearsInBusiness}
                  onChange={(e) => updateField("yearsInBusiness", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="e.g., 5"
                />
              </div>
              <div>
                <label htmlFor="employeeCount" className="block text-sm font-medium text-slate-700">
                  Employee Count
                </label>
                <input
                  id="employeeCount"
                  type="number"
                  min="0"
                  value={form.employeeCount}
                  onChange={(e) => updateField("employeeCount", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  placeholder="e.g., 25"
                />
              </div>
              <div>
                <label htmlFor="annualRevenue" className="block text-sm font-medium text-slate-700">
                  Annual Revenue Range
                </label>
                <select
                  id="annualRevenue"
                  value={form.annualRevenue}
                  onChange={(e) => updateField("annualRevenue", e.target.value)}
                  className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none bg-white"
                >
                  <option value="">Select range...</option>
                  {REVENUE_RANGES.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Typical Contract Value */}
            <div>
              <label htmlFor="typicalContractValue" className="block text-sm font-medium text-slate-700">
                Typical Contract Value
              </label>
              <p className="mt-1 text-xs text-slate-400">
                The range of contract sizes you usually pursue (e.g., "$50K–$250K" or "Under $500K").
              </p>
              <select
                id="typicalContractValue"
                value={form.typicalContractValue}
                onChange={(e) => updateField("typicalContractValue", e.target.value)}
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none bg-white"
              >
                <option value="">Select range...</option>
                <option value="Under $50K">Under $50K</option>
                <option value="$50K–$250K">$50K–$250K</option>
                <option value="$250K–$1M">$250K–$1M</option>
                <option value="$1M–$5M">$1M–$5M</option>
                <option value="$5M+">$5M+</option>
              </select>
              <input
                type="text"
                placeholder="Or enter a custom range..."
                value={form.typicalContractValue}
                onChange={(e) => updateField("typicalContractValue", e.target.value)}
                className="mt-2 block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>
          </section>

          {/* Section: Past Performance */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Past Performance</h2>
            <div>
              <label htmlFor="pastPerformance" className="block text-sm font-medium text-slate-700">
                Key Contract Wins
              </label>
              <p className="mt-1 text-xs text-slate-400">
                Describe up to 3 of your most relevant past government contracts or projects.
              </p>
              <textarea
                id="pastPerformance"
                value={form.pastPerformance}
                onChange={(e) => updateField("pastPerformance", e.target.value)}
                maxLength={2000}
                rows={5}
                className="mt-2 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
                placeholder="e.g., $2.4M DoD construction project — completed on time and under budget. Managed a 40-person crew..."
              />
              <p className="mt-1 text-xs text-right text-slate-400">
                {form.pastPerformance.length}/2000
              </p>
            </div>
          </section>

          {/* Section: Capability Statement */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Capability Statement</h2>
            <div>
              <label htmlFor="capabilityStatement" className="block text-sm font-medium text-slate-700">
                Capability Narrative
              </label>
              <p className="mt-1 text-xs text-slate-400">
                A concise narrative describing your company&rsquo;s core capabilities, differentiators, and qualifications for government work.
              </p>
              <textarea
                id="capabilityStatement"
                value={form.capabilityStatement}
                onChange={(e) => updateField("capabilityStatement", e.target.value)}
                rows={5}
                className="mt-2 block w-full rounded-lg border border-slate-300 px-4 py-3 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 resize-y"
                placeholder="e.g., Established in 2010, we are a veteran-owned small business specializing in facility construction and maintenance. Our team holds certifications in..."
              />
            </div>
          </section>

          {/* Section: Industry & Location */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Industry & Location</h2>

            {/* Industry */}
            <div className="mb-6">
              <label htmlFor="industry" className="block text-sm font-medium text-slate-700">
                Industry
              </label>
              <select
                id="industry"
                value={form.industry}
                onChange={(e) => updateField("industry", e.target.value)}
                className="mt-1.5 block w-full max-w-sm rounded-lg border border-slate-300 px-4 py-3 text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 appearance-none bg-white"
              >
                <option value="">Select your industry...</option>
                {INDUSTRIES.map((ind) => (
                  <option key={ind.value} value={ind.value}>{ind.label}</option>
                ))}
              </select>
            </div>

            {/* More trades (owner 2026-11-26): the morning email matches every trade listed here. */}
            <div className="mb-6">
              <label htmlFor="other-trade" className="block text-sm font-medium text-slate-700">
                More trades you bid on
              </label>
              <p className="mt-1 text-sm text-slate-500">
                Do more than one kind of work? Add up to {MAX_OTHER_TRADES} and your morning email lists bids for all of them.
              </p>
              {form.otherTrades.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {form.otherTrades.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-sm font-medium text-blue-800">
                      {t}
                      <button
                        type="button"
                        aria-label={`Remove ${t}`}
                        onClick={() => updateField("otherTrades", form.otherTrades.filter((x) => x !== t))}
                        className="text-blue-500 hover:text-blue-800"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
              {form.otherTrades.length < MAX_OTHER_TRADES && (
                <div className="mt-2 flex max-w-sm gap-2">
                  <input
                    id="other-trade"
                    value={otherTradeDraft}
                    onChange={(e) => setOtherTradeDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addOtherTrade();
                      }
                    }}
                    maxLength={OTHER_TRADE_MAX}
                    placeholder="e.g., landscaping"
                    className="block w-full rounded-lg border border-slate-300 px-4 py-2.5 text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                  />
                  <button type="button" onClick={addOtherTrade} className="shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                    Add
                  </button>
                </div>
              )}
            </div>

            {/* Locations */}
            <div>
              <p className="text-sm font-medium text-slate-700 mb-2">Operating Locations</p>
              <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 gap-2">
                {US_STATES.map((state) => {
                  const checked = form.locations.includes(state);
                  return (
                    <button
                      key={state}
                      type="button"
                      onClick={() => toggleLocation(state)}
                      className={`rounded-lg border px-3 py-2.5 text-xs font-semibold transition-all ${
                        checked
                          ? "border-blue-500 bg-blue-50 text-blue-700 shadow-sm"
                          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
                      }`}
                    >
                      {state}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-sm text-slate-500">
                {form.locations.length} state{form.locations.length !== 1 ? "s" : ""} selected
              </p>
              {trial && !(isPaidTier && !trial.expired) && (form.locations.length > 1 || naicsActive.length > 1) && (
                <p className="mt-2 text-xs text-blue-800">
                  On Basic, your bid matches use the first state and the first trade you list. Starter matches all of them.{" "}
                  <a href="/upgrade" className="font-semibold underline">See Starter</a>
                </p>
              )}
            </div>
          </section>

          {/* Section: NAICS Codes */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-900 mb-1">NAICS Codes</h2>
            <p className="mb-4 text-xs text-slate-400">
              Search by your trade (no need to know the code) and hold up to {NAICS_MAX} service lines.
              Turn any on or off — matching and recommendations use the codes that are on.
            </p>
            <NaicsTypeahead
              inputId="naicsCodes"
              value={naicsActive}
              onChange={handleNaicsChange}
              max={NAICS_MAX}
              placeholder="Search your trade — e.g. HVAC, roofing, management consulting"
              helpText={
                bankFull
                  ? "You've hit the 10-code limit. Toggle one off or remove one to add another."
                  : `Saved ${naicsBank.length}/${NAICS_MAX} total · ${naicsActive.length} active.`
              }
            />
            {naicsBank.length > 0 && (
              <ul className="mt-4 space-y-2">
                {naicsBank.map((code) => {
                  const on = naicsActive.includes(code);
                  return (
                    <li
                      key={code}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={on}
                          onClick={() => toggleNaics(code)}
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${on ? "bg-blue-600" : "bg-slate-300"}`}
                        >
                          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
                        </button>
                        <div className="min-w-0">
                          <p className={`truncate text-sm font-medium ${on ? "text-slate-900" : "text-slate-400"}`}>
                            {naicsTitle(code)}
                          </p>
                          <p className={`font-mono text-xs ${on ? "text-slate-500" : "text-slate-400"}`}>
                            {code} · {on ? "active" : "off"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeNaics(code)}
                        aria-label={`Remove ${code} entirely`}
                        className="shrink-0 text-xs font-semibold text-red-500 hover:text-red-700"
                      >
                        Remove
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* Save Button */}
          <div className="flex justify-end pt-4">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 px-8 py-3.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-slate-800 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.98]"
            >
              {saving ? (
                <span className="inline-flex items-center gap-2">
                  <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Saving...
                </span>
              ) : (
                "Save Changes"
              )}
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
