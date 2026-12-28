import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "~/components/SiteHeader";

const PROD_URL = "https://www.contrax.company";
// Owner 2026-12-20 ("I like it"): the page as a plain statement of what Contrax is now, after the
// move from government bids to private building projects.
const TITLE = "About Contrax: Private Building Projects, Found Early";
const DESC =
  "Contrax publishes a weekly list of private building projects for contractors and subcontractors, read from public records in Virginia, Maryland, Washington, DC and North Carolina. Founded and run by Nathaniel Minetree.";

export const Route = createFileRoute("/about/")({
  component: () => (
    <>
      <SiteHeader />
      <AboutPage />
    </>
  ),
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { name: "robots", content: "index, follow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: `${PROD_URL}/about` },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:image", content: `${PROD_URL}/logo-square.png` },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Contrax" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:site_name", content: "Contrax Private Projects" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESC },
      { name: "twitter:image", content: `${PROD_URL}/logo-square.png` },
      { name: "twitter:image:alt", content: "Contrax" },
    ],
    links: [{ rel: "canonical", href: `${PROD_URL}/about` }],
  }),
});

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Contrax",
  legalName: "Contrax LLC",
  description: DESC,
  url: PROD_URL,
  logo: `${PROD_URL}/logo-square.png`,
  founder: { "@type": "Person", name: "Nathaniel Minetree" },
  email: "contrax.companyllc@gmail.com",
  sameAs: [],
  knowsAbout: ["Private construction projects", "Building permits", "Rezoning and site plans", "Commercial construction leads"],
};

const FACTS: readonly { head: string; text: string }[] = [
  { head: "What is on the list", text: "Shops, offices, warehouses, apartments, medical buildings and other private construction, from the first plan filed to the permit. Each project comes with what it is, where it is, where it stands and the next date that matters." },
  { head: "Where it comes from", text: "Public records and published reports: rezoning cases, site plans and building permits from state, city and county offices. We read only sources that allow it." },
  { head: "Where we cover", text: "Virginia, Maryland, Washington, DC, New Jersey, New York City, Philadelphia, Raleigh, Charlotte, Miami, Orlando, Boston, Birmingham, AL, Seattle, San Francisco, Los Angeles, San Diego, Sacramento, Portland, OR, Nashville, Louisville, Columbus, OH, Cleveland, Knoxville, Cincinnati, Austin, Dallas, Houston, Chicago, Detroit, Atlanta, Denver, Chattanooga, Phoenix, Minneapolis, Kansas City, Tucson, Las Vegas, San Jose, South Carolina (Charleston and Greenville), Louisiana (New Orleans and Baton Rouge), Little Rock, Pittsburgh and Milwaukee today. We started on the Eastern Seaboard and now reach coast to coast. Pittsburgh permit data comes from the City of Pittsburgh by way of the Western Pennsylvania Regional Data Center, under a Creative Commons Attribution license. Milwaukee permit data comes from the City of Milwaukee Open Data portal, under a Creative Commons Attribution license." },
  { head: "What it is not", text: "It is not a job board and not a promise of work. Plans change, get delayed or get cancelled." },
  { head: "Who runs it", text: "Contrax LLC is run by its founder, Nathaniel Minetree, in Colonial Heights, Virginia, with AI tools supporting the research and software." },
];

function AboutPage() {
  return (
    <div className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <section className="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900">
        <div className="mx-auto max-w-3xl px-6 py-16 sm:py-20">
          <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">About Contrax</h1>
          <p className="mt-5 text-xl leading-relaxed text-blue-100">
            Contrax publishes a weekly list of private building projects for contractors and subcontractors.
          </p>
        </div>
      </section>

      <section className="bg-white py-14 sm:py-20">
        <dl className="mx-auto max-w-3xl space-y-8 px-6">
          {FACTS.map((f) => (
            <div key={f.head}>
              <dt className="text-sm font-semibold uppercase tracking-widest text-blue-600">{f.head}</dt>
              <dd className="mt-2 text-lg leading-relaxed text-gray-700">{f.text}</dd>
            </div>
          ))}
          <div>
            <dt className="text-sm font-semibold uppercase tracking-widest text-blue-600">Contact</dt>
            <dd className="mt-2 text-lg leading-relaxed text-gray-700">
              <a href="mailto:contrax.companyllc@gmail.com" className="font-semibold text-blue-700 underline">contrax.companyllc@gmail.com</a>
            </dd>
          </div>
        </dl>
        <div className="mx-auto mt-10 flex max-w-3xl flex-wrap gap-4 px-6">
          <a href="/private-projects" className="rounded-xl bg-blue-700 px-5 py-3 font-semibold text-white hover:bg-blue-800">See the private jobs →</a>
          <a href="/our-story" className="rounded-xl border border-slate-300 px-5 py-3 font-semibold text-gray-900 hover:bg-slate-100">Read the founder&rsquo;s story →</a>
        </div>
      </section>

      {/* For reporters (owner 2026-12-06, "yes"; reworded 2026-12-20 for private projects). */}
      <section id="press" className="bg-gray-50 py-14 sm:py-20">
        <div className="mx-auto max-w-3xl px-6">
          <h2 className="text-sm font-semibold uppercase tracking-widest text-blue-600">For reporters</h2>
          <p className="mt-4 text-2xl font-bold tracking-tight text-gray-900 sm:text-3xl">Writing about construction and local development?</p>
          <p className="mt-4 text-lg leading-relaxed text-gray-600">
            Nathaniel Minetree, founder of Contrax, is available for comment on what is being planned and permitted
            in the places Contrax covers, and on how small contractors find private work.
          </p>
          <ul className="mt-6 space-y-3 text-lg leading-relaxed text-gray-600">
            <li>
              <span className="font-semibold text-gray-900">Current counts:</span> private projects by area and by kind
              are available on request, usually the same day.
            </li>
            <li>
              <span className="font-semibold text-gray-900">Contact:</span>{" "}
              <a href="mailto:contrax.companyllc@gmail.com?subject=Press%20question%20for%20Contrax" className="font-semibold text-blue-700 underline">
                contrax.companyllc@gmail.com
              </a>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
