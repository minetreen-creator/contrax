/** Read-only preview for the existing subscriber's private map link.
 * No new tables, watch writes, mail, or billing mutations. Never authorize via email alone.
 */
import { sql } from "~/db";
import { getStripe } from "./stripe";
import { runWatchlistPreview, type WatchPurchase, type StripePreviewEvidence, type WatchViewRecord, type WatchlistView, type WatchlistPreviewReader } from "./watchlist-purchase-preview";
type Joined=Omit<WatchViewRecord,"watchedAt"|"lastAlertAt"> & {created_at:string;last_alert_at:string|null};
const reader:WatchlistPreviewReader={
  async loadPurchase(token){
    const rows=await sql()`
      SELECT stripe_ref,subscription_id,plan,markets,billing,status,started_at::text
      FROM private_subscribers WHERE map_token=${token} AND status='active' LIMIT 2` as WatchPurchase[];
    return rows.length===1?rows[0]:null;
  },
  async readEvidence(purchase){
    if(purchase.billing==="pass"){
      const paid=await getStripe().checkout.sessions.retrieve(purchase.stripe_ref,{expand:["payment_intent.latest_charge"]});
      return {kind:"pass",id:paid.id,metadata:paid.metadata,payment_status:paid.payment_status,payment_intent:paid.payment_intent};
    }
    if(!purchase.subscription_id)return null;
    const paid=await getStripe().subscriptions.retrieve(purchase.subscription_id,{expand:["latest_invoice"]});
    // Existing Stripe client may report period ends at root or item level.
    return {...paid,kind:"subscription"} as unknown as StripePreviewEvidence;
  },
  async loadWatches(token,purchase,sources){
    // Check the exact purchase again, and restrict rows to the Stripe-verified source allowlist.
    const watched=await sql()`
      SELECT p.source,p.ref,p.locality,p.title,p.kind,p.status,p.applied_at::text AS applied,p.issued_at::text AS issued,
             p.owner,p.contractor,p.designer,p.address,p.value::text AS value,p.sqft::text AS sqft,
             p.last_seen::text AS "observedAt",p.status_changed_at::text AS "statusChangedAt",p.contractor_named_at::text AS "contractorNamedAt",
             w.created_at::text,w.last_alert_at::text
      FROM private_subscribers s JOIN private_watches w ON w.email=s.email
      JOIN private_leads p ON p.source=w.source AND p.ref=w.ref
      WHERE s.map_token=${token} AND s.stripe_ref=${purchase.stripe_ref} AND s.status='active'
        AND s.plan=${purchase.plan} AND s.markets=${purchase.markets} AND s.billing=${purchase.billing}
        AND s.started_at=${purchase.started_at}::timestamptz AND s.subscription_id IS NOT DISTINCT FROM ${purchase.subscription_id}
        AND p.source=ANY(${[...sources]}::text[])
      ORDER BY w.created_at DESC LIMIT 50` as Joined[];
    const iso=(x:string|null|undefined)=>x&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
    return watched.map(r=>({...r,observedAt:iso(r.observedAt),statusChangedAt:iso(r.statusChangedAt),contractorNamedAt:iso(r.contractorNamedAt),watchedAt:iso(r.created_at)??"",lastAlertAt:iso(r.last_alert_at)}));
  }
};
export async function loadWatchlistPreview(token:unknown,now=new Date()):Promise<WatchlistView>{
  return runWatchlistPreview(token,now,reader);
}
