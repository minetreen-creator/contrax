import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/terms/")({
  component: TermsPage,
  head: () => ({
    meta: [
      { title: "Terms of Service | Contrax" },
      {
        name: "description",
        content:
          "Read Contrax's Terms of Service covering accounts, billing, AI-generated content, acceptable use, and your responsibilities.",
      },
      { name: "robots", content: "index, follow" },
      // Open Graph
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.contrax.company/terms" },
      { property: "og:title", content: "Terms of Service | Contrax" },
      {
        property: "og:description",
        content:
          "Read Contrax's Terms of Service covering accounts, billing, AI-generated content, acceptable use, and your responsibilities.",
      },
      { property: "og:image", content: "https://www.contrax.company/logo-square.png" },
      { property: "og:image:type", content: "image/png" },
      { property: "og:image:alt", content: "Contrax Private Projects" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:site_name", content: "Contrax Private Projects" },
      // Twitter Card
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Terms of Service | Contrax" },
      {
        name: "twitter:description",
        content:
          "Read Contrax's Terms of Service covering accounts, billing, AI-generated content, acceptable use, and your responsibilities.",
      },
      { name: "twitter:image", content: "https://www.contrax.company/logo-square.png" },
      { name: "twitter:image:alt", content: "Contrax Private Projects" },
    ],
    links: [{ rel: "canonical", href: "https://www.contrax.company/terms" }],
  }),
});

function TermsPage() {
  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <h1 className="text-3xl font-bold text-slate-900 sm:text-4xl">Terms of Service</h1>
        <p className="mt-2 text-sm text-slate-500">Last updated: December 20, 2026</p>
        <div className="mt-10 space-y-8 text-slate-700 leading-relaxed">
          <section>
            <h2 className="text-xl font-semibold text-slate-900">1. Acceptance of Terms</h2>
            <p className="mt-3">By accessing or using Contrax ("the Service"), you agree to these Terms of Service. The Service is provided by Contrax LLC, doing business as Contrax, a Virginia limited liability company. If you do not agree, do not use the Service. We may update these terms at any time; continued use after changes constitutes acceptance.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">2. Description of Service</h2>
            <p className="mt-3">Contrax is a service that gathers private commercial construction projects from public permit and plan records and sends subscribers a list of them, with the owner, contractor, architect or engineer and phone number wherever the public record gives them. A project on the list is not an invitation to bid, and Contrax does not verify the companies or people named in a record. Until December 20, 2026 Contrax also sold government bid search; members who bought a government bid plan before that date keep what they paid for until it runs out.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">3. Accounts and Billing</h2>
            <p className="mt-3">The Private Projects List is sold in three monthly plans: Single Market at $49 a month, Multi-Market at $129 a month for up to four markets, and East Coast All-Access at $249 a month, which also sends new projects by email each morning. Your card is charged when you start and each month after that until you cancel; cancellation takes effect at the end of the current billing period, and monthly payments are not refunded. Each plan can also be paid yearly at ten times its monthly price ($490, $1,290 or $2,490 a year): your card is charged when you start and each year after that until you cancel, cancellation takes effect at the end of the paid year, and yearly payments are not refunded. The following terms apply to government bid plans bought before December 20, 2026, which are no longer sold. You must create an account to access paid features. Starter is $12 a month: your card is charged $12 when you start and $12 each month after that until you cancel, and we email a reminder three days before each charge. A Starter pass bought before November 22, 2026 was a one-time payment for 30 days; it does not renew and is not charged again. Monthly and yearly plans are billed in advance via Stripe. You may cancel a plan at any time in Settings (Manage subscription); cancellation takes effect at the end of the current billing period. All sales are final: a monthly payment is not refunded, in full or in part. A yearly plan is charged once for 12 months and renews each year until you cancel; yearly plans are not refunded.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">4. Acceptable Use</h2>
            <p className="mt-3">You agree not to use the Service for any unlawful purpose, submit false information, circumvent security features, resell or scrape the Service, submit fraudulent bids, or upload malicious code.</p>
          </section>
          {/* Owner 2026-11-06 (after the Nov 5 scrape): an explicit automated-access ban,
              liquidated damages tied to the data license price, and fees for the winner. */}
          <section>
            <h2 className="text-xl font-semibold text-slate-900">4A. Automated Access and Scraping</h2>
            <p className="mt-3">You may not access, copy, download, or collect any part of the Service or its content by automated means, including bots, scrapers, crawlers, headless browsers, or scripts, and you may not use proxies, rotating IP addresses, altered browser identities, or any other method to avoid or get around our rate limits, blocks, or other access controls. You also may not copy, download, or collect the content of the Service in bulk by hand. The only exceptions are (a) search engines indexing public pages as our robots.txt allows, and (b) access under a written data license from Contrax LLC. Licensed access to Contrax data is available only by written agreement; write to contrax.companyllc@gmail.com.</p>
            <p className="mt-3">Unauthorized copying of the Service causes harm that is difficult to measure precisely. If you access or copy the Service in violation of this section, you agree to pay Contrax LLC, as liquidated damages and not as a penalty, the greater of (i) $10 for each page of the Service you access or copy, or (ii) the fee Contrax would have charged under its standard data license for the period of the violation. This is a reasonable estimate of Contrax&apos;s loss and is in addition to Contrax&apos;s right to seek an injunction and any other remedy available by law.</p>
            <p className="mt-3">In any action to enforce Section 4, this Section 4A or Section 4B, the prevailing party is entitled to recover its reasonable attorneys&apos; fees and costs.</p>
            {/* Owner 2026-11-11 ("add them"): bulk copying by hand, an injunction without a bond, and
                the right to monitor for violations. */}
            <p className="mt-3">You agree that a violation of Section 4, this Section 4A or Section 4B would cause Contrax LLC irreparable harm for which money damages alone are inadequate, and that Contrax LLC may seek an injunction or other equitable relief without posting a bond, in addition to every other remedy.</p>
            <p className="mt-3">Contrax may monitor and log use of the Service to detect, investigate, and prevent violations of these terms, and may slow, suspend, or block any access it reasonably believes violates them.</p>
          </section>
          {/* Owner 2026-11-11 ("yes check and add it"): the Terms banned scraping but did not say what
              may be done with Contrax data however it was obtained. */}
          <section>
            <h2 className="text-xl font-semibold text-slate-900">4B. Use of Contrax Data</h2>
            <p className="mt-3">Individual public records (permits, plan filings and government notices) are public at their original sources. The Contrax database is not: our selection and arrangement of listings, and the summaries, descriptions, classifications, matches and other content Contrax creates, are the work product of Contrax LLC. You may use the Service for your own business&apos;s search for work and share individual listings in the normal course of that work.</p>
            <p className="mt-3">Without a written data license from Contrax LLC, you may not, however the data was obtained: (a) use data or content from the Service to build, train, or improve a product or service that competes with Contrax, or any database, dataset or index of construction projects, bids or contract opportunities; (b) use it to train or fine-tune a machine learning or AI model; or (c) resell, redistribute, republish, sublicense, or make it available to third parties in bulk. An AI assistant or search engine may read a public page to answer a person&apos;s question and link to that page; it may not store or reuse Contrax content beyond that.</p>
            <p className="mt-3">Pages of the Service may carry identifying marks that let Contrax trace copies. Removing or altering them is a violation of these terms. The liquidated damages in Section 4A apply to a violation of this section, counted for each page or listing used.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">5. AI-Generated Content</h2>
            <p className="mt-3">AI-generated content (summaries, proposals, recommendations) is provided as a starting point. Review and verify all AI output before use. We make no guarantees about accuracy or suitability. You are responsible for final content you submit using our tools.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">6. Intellectual Property</h2>
            <p className="mt-3">The Contrax platform (code, design, logos) and the content Contrax creates, including project and bid summaries, descriptions, classifications, and the selection and arrangement of listings, are owned and operated by Contrax LLC. You retain ownership of content you create using the Service. By using the Service, you grant us a limited license to process your content solely to provide the Service.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">7. Third-Party Services</h2>
            <p className="mt-3">The Service draws on public permit, plan and procurement record sources and integrates with Stripe, OpenAI, and other third-party services. We are not responsible for their availability, accuracy, or content.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">8. Limitation of Liability</h2>
            <p className="mt-3">To the fullest extent permitted by law, Contrax shall not be liable for any indirect, incidental, or consequential damages. Our total liability is limited to amounts you paid us in the 12 months preceding the claim. The Service is provided "as is."</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">9. Termination</h2>
            <p className="mt-3">We may suspend or terminate access for violation of these terms. Data is retained for 30 days after termination for export upon request.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">10. Governing Law</h2>
            <p className="mt-3">These terms are governed by the laws of the Commonwealth of Virginia, without regard to its conflict-of-laws principles. Disputes shall be resolved through binding arbitration, except that either party may bring in court: (a) claims about unauthorized access to, scraping of, or misuse of the Service or its data, including under Sections 4 and 4A; (b) claims about infringement or misappropriation of intellectual property; and (c) requests for injunctive or other equitable relief. Either party may also ask a court for discovery or subpoenas to identify a person responsible for such conduct. You consent to the jurisdiction of the state and federal courts located in the Commonwealth of Virginia for these claims.</p>
          </section>
          <section>
            <h2 className="text-xl font-semibold text-slate-900">11. Contact</h2>
            <p className="mt-3">For questions, contact Contrax LLC at <a href="mailto:contrax.companyllc@gmail.com" className="text-blue-600 hover:text-blue-500">contrax.companyllc@gmail.com</a>. Website: <a href="https://www.contrax.company" className="text-blue-600 hover:text-blue-500">contrax.company</a>.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
