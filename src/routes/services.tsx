import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";
import { REGISTER_NAME, REGISTER_PATH, REGISTER_PRICE } from "~/lib/get-registered";
import { SERVICES, SERVICES_PATH, SERVICE_NOT_GOV_NOTE, servicePath } from "~/lib/services";
import { seoHead } from "~/lib/seo-landing";

/** /services — the done-for-you services in one list (owner 2026-12-15, src/lib/services.ts). */
export const Route = createFileRoute("/services")({
  head: () =>
    seoHead({
      title: "Done-for-You Help for Government Contractors: SAM Renewal, Capability Statement, Certification | Contrax",
      description:
        "We prepare the paperwork around bidding: your SAM.gov renewal, your capability statement, a certification application, and who won the job you bid on. One-time prices from $49.",
      canonical: `https://www.contrax.company${SERVICES_PATH}`,
    }),
  component: ServicesPage,
});

function ServicesPage() {
  const rows = [
    ...SERVICES.map((s) => ({ href: servicePath(s), name: s.name, price: `${s.price}, one time`, short: s.short })),
    { href: REGISTER_PATH, name: REGISTER_NAME, price: `${REGISTER_PRICE}, one time`, short: "Your state and federal registrations written out, for a business that has never bid" },
    { href: "/bid-desk", name: "Contrax Bid Desk", price: "$249 a month", short: "Jobs near you found, checked and prepared every month" },
    { href: "/leads", name: "Award Leads", price: "$249 a month", short: "Every business that just won a federal contract, for companies that sell to contractors" },
  ];
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <SiteHeader />
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-widest text-amber-600">Done for you</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">We do the paperwork around the bid</h1>
        <p className="mt-3 max-w-2xl text-lg text-slate-700">
          Finding the job is one part of public work. The registrations, renewals, certifications and one-pagers stop more
          contractors than the bidding does. Pick what you need and we prepare it.
        </p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {rows.map((r) => (
            <li key={r.href}>
              <a href={r.href} className="block h-full rounded-2xl border border-slate-200 bg-white p-5 no-underline shadow-sm hover:border-amber-400">
                <p className="text-lg font-bold text-slate-900">{r.name}</p>
                <p className="mt-1 text-sm font-semibold text-amber-700">{r.price}</p>
                <p className="mt-2 text-sm text-slate-600">{r.short}</p>
                <p className="mt-3 text-sm font-semibold text-blue-700">See what you get →</p>
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-8 text-sm text-slate-600">{SERVICE_NOT_GOV_NOTE}</p>
      </div>
    </main>
  );
}
