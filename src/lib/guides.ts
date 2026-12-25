/**
 * /guides: plain how-to articles for contractors and suppliers looking for private work
 * (2026-12-25, after reading PlanHub's resource pages). Each one is true without Contrax: it says
 * how to do the thing by hand at the permit office, and then what the list saves. No names, no
 * claims about other companies, and nothing that promises work. PURE.
 */
export type GuideSection = { h: string; p: readonly string[]; list?: readonly string[] };
export type Guide = { slug: string; title: string; description: string; date: string; intro: string; sections: readonly GuideSection[] };

export const GUIDES: readonly Guide[] = [
  {
    slug: "find-private-commercial-construction-projects",
    title: "How to Find Private Commercial Construction Projects Before They Go Out to Bid",
    description: "Private jobs are not posted on a bid board. Here is where they show up first: rezonings, site plans and building permits, and how to read them for leads.",
    date: "2026-12-25",
    intro: "Government work is advertised. Private work is not. A developer building a warehouse or a tenant fitting out a clinic has no duty to post the job anywhere, so most subcontractors hear about it when a general contractor sends an invitation, or not at all. But every private project leaves a public trail long before that, and anyone can follow it.",
    sections: [
      { h: "Where a private project shows up first", p: ["A commercial project passes through the same public steps in almost every city and county. Each step creates a record the public can read."], list: ["Rezoning or land use case: the owner asks to change what can be built. This can be a year or more before construction.", "Site plan or land development plan: the layout, parking, utilities and building footprint go in for review. No builder is usually picked yet.", "Building permit application: the drawings are filed. A contractor is often named here.", "Permit issued: the job is funded and cleared to start."] },
      { h: "Which stage matters for your trade", p: ["The right moment to call depends on when your trade gets bought. Site work, concrete and steel are let first, so the early plans are their leads. Mechanical, electrical and plumbing are bought around the permit filing. Finish trades like paint, flooring and cleaning can call weeks after a permit is issued and still be early.", "Calling at the wrong stage is the most common mistake. A painter chasing a rezoning is a year early. A concrete sub chasing an issued permit is usually too late."] },
      { h: "How to look it up yourself", p: ["Most cities and counties publish these records. Look for the planning commission's agendas for the early cases, and the building department's permit search for filings. Many larger cities also publish a permit data feed.", "It works, and it costs nothing but time. The hard parts are that every city's site is different, most of what is filed is houses and small repairs you have to wade through, and the records change every day."] },
      { h: "What to do with a lead", p: ["A record gives you a place, a size, a kind of work and, often, a company. It does not tell you whether your trade is still open. So the next step is always a phone call: to the general contractor if one is named, or to the owner or architect if the project is still on paper.", "Ask one question first: where are you on my trade? If it is bought, ask to be on the list for the next one. Contractors who file one permit usually file more."] },
      { h: "Where Contrax fits", p: ["Contrax reads these public permit and planning records every day in each market it covers, takes out the houses and small jobs, and sends the list every Monday. It is the same public information, already gathered and sorted."] },
    ],
  },
  {
    slug: "read-a-building-permit-for-leads",
    title: "How to Read a Building Permit Record for Sales Leads",
    description: "What each field on a commercial permit record tells a subcontractor or supplier: type of work, valuation, square footage, status and the companies named.",
    date: "2026-12-25",
    intro: "A permit record looks like paperwork, but for a subcontractor or supplier it is a description of a funded job. Here is what each part tells you, and what it does not.",
    sections: [
      { h: "Type of work", p: ["Records usually say whether a job is new construction, an addition, an alteration or tenant improvement, a change of use, or a shell. New construction and shells mean every trade. A tenant improvement means interior trades. A change of use often means new plumbing, more electrical and fire protection upgrades, because the building code treats a restaurant differently from a shop."] },
      { h: "Valuation", p: ["The dollar figure is the applicant's estimate of construction cost. It is often low, and some cities leave it blank. Use it to sort big from small, not as a budget."] },
      { h: "Square footage", p: ["Size is more reliable than cost, and for many trades it is the takeoff: roofing, flooring, drywall, paint, sprinklers. Where a record lists no size, the type of building usually tells you the scale."] },
      { h: "Status and dates", p: ["Filed or applied means the drawings are in review. Issued means the job can start. The filing date tells you how fresh the lead is. A permit issued four months ago on a small build-out is probably finished. One filed last week has not bought much yet."] },
      { h: "The companies named", p: ["Many cities record the contractor, the owner and sometimes the architect or engineer. Some record none of them. A named contractor on a recent filing is the most useful field on the page, because it tells you exactly who is buying.", "When nobody is named, the address still gets you there: the owner is in the county's property records, and a sign usually goes up on the fence."] },
      { h: "What a permit does not tell you", p: ["It does not say which trades are still open, who else is bidding, or whether the project will go ahead on schedule. Plans get delayed and cancelled. A record is a reason to call, not a promise of work."] },
    ],
  },
  {
    slug: "get-on-a-general-contractors-bid-list",
    title: "How to Get on a General Contractor's Bid List",
    description: "A practical way for subcontractors to get invited to private commercial jobs: find contractors with new permits, call at the right stage, and ask the right question.",
    date: "2026-12-25",
    intro: "On private work, most subcontracts go to companies the general contractor already knows. Getting invited is the whole game, and it starts with knowing which contractors have work right now.",
    sections: [
      { h: "Find the contractors who are actually building", p: ["A contractor's website tells you what they finished. Permits tell you what they just started. In cities whose records name the contractor, a few months of filings show you exactly who is active, what kind of work they do and how big their jobs are.", "Look for contractors with several recent permits in your kind of work. They are busy, they are hiring subs, and they will have another job after this one."] },
      { h: "Call about a specific job", p: ["A cold call asking to be added to a list is easy to ignore. A call about a job they filed last week is not. Name the project, say what you do, and ask where they are on your trade.", "If the estimator has already bought your trade, you have still introduced yourself with proof that you pay attention. Ask who handles bid invitations and what they need from you."] },
      { h: "Have the paperwork ready", p: ["Most general contractors will want the same things before they invite you: a certificate of insurance, your license where your trade needs one, references from commercial jobs, and a short description of the size of work you can carry. Have them in one file you can send in a minute."] },
      { h: "Follow the contractor, not just the job", p: ["One job is one chance. A contractor who files ten permits a year is ten chances every year. Keep a short list of the contractors doing your kind of work in your area and check their new filings every week."] },
      { h: "Where Contrax fits", p: ["On the Contrax list, each project shows the contractor where the public record names one, and a page for each active contractor shows their recent projects by type and month. It is a way to keep that short list current without reading permit sites yourself."] },
    ],
  },
];

export const guideFromSlug = (slug: string): Guide | null => GUIDES.find((g) => g.slug === String(slug || "").toLowerCase()) ?? null;
export const guidePath = (g: Guide): string => `/guides/${g.slug}`;
export const guideTitle = (g: Guide): string => `${g.title} | Contrax`;
