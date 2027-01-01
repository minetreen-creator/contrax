/**
 * Daily: read private building work from city and county public data feeds into private_leads, for
 * the Private Projects List (owner 2026-12-17: "we need readers for all over the state").
 *   bun src/jobs/private-leads-sync.ts
 *
 * Sources so far: Norfolk's "Permits" open dataset (data.norfolk.gov) and Virginia Beach's "Building
 * Permits Applications" feed (data.virginiabeach.gov; its robots file asks for a 60-second crawl
 * delay on the site, and this reads its data service three times a day at most), and Charlottesville's
 * "Building Permits" open-data layer (gisweb.charlottesville.org; no robots file), which also carries
 * site plans and planning cases, and Henrico's monthly building-permit spreadsheet (henrico.gov/public-data;
 * its robots file does not exclude it), which names owner and contractor, and, statewide, Virginia DEQ's
 * "Stormwater Permits (Daily)" layer (gisdata.deq.virginia.gov; no robots file): the permit any project
 * disturbing an acre or more needs before breaking ground. Outside Virginia: Washington DC's yearly
 * "Building Permits" layer (maps2.dcgis.dc.gov; no robots file). All are feeds published for programs to read and answered our reader
 * cleanly on 2026-12-17. Prince William's pending-cases file
 * answered 403 and Fairfax's tracker asks for a login, so neither is read here (owner rule: a 403
 * is a block we respect; never work around one).
 *
 * THE LOG IS PUBLIC. It prints counts and category names only: never an address, a permit number,
 * an owner or a contractor. A source that cannot be read is skipped and keeps its stored rows.
 */
import { SOURCE_PAUSES, sourcePausedUntil } from "~/lib/source-pauses";
import { DAILY_PRIVATE_SOURCES, THREE_DAY_PRIVATE_SOURCES, privateReadDue, privateRefusal, privateRefusalHold } from "~/lib/private-source-cadence";
import { sql } from "~/db";
import {
  MOCO_SOURCE, mapMocoPermit, type MocoPermitRow, BALT_COUNTY_SOURCE, BALT_COUNTY_TYPES, mapBaltCountyPermit, type BaltCountyPermitRow, BALT_CITY_SOURCE, mapBaltCityPermit, type BaltCityPermitRow, CVILLE_SOURCE, CVILLE_TYPES, DC_MIN_FEE, DC_SOURCE, DC_SUBTYPES, mapDcPermit, type DcPermitRow, DEQ_SOURCE, mapDeqStormwater, type DeqStormwaterRow, HENRICO_SOURCE, mapHenricoPermit, NORFOLK_SOURCE, PRIVATE_LEAD_MIN_VALUE, VB_SOURCE, mapCvillePermit, mapNorfolkPermit, mapVbPermit,
  type CvillePermitRow, type NorfolkPermitRow, type PrivateLead, type VbPermitRow,
  RALEIGH_SOURCE, RALEIGH_FIELDS, CARY_SOURCE, mapRaleighPermit, mapCaryPermit, type BldsPermitRow,
  ORLANDO_SOURCE, ORLANDO_FIELDS, mapOrlandoPermit, type OrlandoPermitRow,
  MIAMI_SOURCE, MIAMI_FIELDS, mapMiamiPermit, type MiamiPermitRow,
  NJ_SOURCE, NJ_FIELDS, mapNjPermit, type NjPermitRow,
  HARTFORD_SOURCE, HARTFORD_FIELDS, mapHartfordPermit, type HartfordPermitRow,
  CAMBRIDGE_SOURCE, mapCambridgePermit, type CambridgePermitRow,
  BOSTON_SOURCE, mapBostonPermit, csvRowReader,
  CHARLOTTE_SOURCE, CHARLOTTE_FIELDS, mapCharlottePlan, type CharlottePlanRow, LAS_VEGAS_SOURCE, LAS_VEGAS_FIELDS, mapLasVegasPermit, type LasVegasPermitRow, LITTLE_ROCK_SOURCE, LITTLE_ROCK_FIELDS, mapLittleRockPermit, type LittleRockPermitRow,
  CHARLESTON_SOURCE, parseCharlestonAgenda, charlestonAgendaLinks,
  DELAWARE_SOURCE, mapDelawareDevApp, type DelawareDevRow,
  HAND_READ_SOURCE, mapHandRead, type HandReadRow,
  BATON_ROUGE_SOURCE, BATON_ROUGE_FIELDS, mapBatonRougePermit, type BatonRougePermitRow,
  COLLIN_SOURCE, COLLIN_FIELDS, mapCollinPermit, type CollinPermitRow, ARLINGTON_SOURCE, ARLINGTON_FIELDS, mapArlingtonPermit, type ArlingtonPermitRow,
  BOISE_SOURCE, BOISE_FIELDS, mapBoisePlan, type BoisePlanRow, PITTSBURGH_SOURCE, PITTSBURGH_FILE, mapPittsburghPermit,
  TABS_HOUSTON_SOURCE, TABS_DFW_SOURCE, TABS_AUSTIN_SOURCE, TABS_OTHER_SOURCE, TABS_SOURCES, parseTabsPage, mapTabsProject,
  VA_EARLY_SOURCE, mapVaEarly,
  DEKALB_SOURCE, DEKALB_FIELDS, mapDekalbPermit, type DekalbPermitRow,
  MIAMI_DADE_SOURCE, MIAMI_DADE_FIELDS, mapMiamiDadePermit, type MiamiDadePermitRow,
  BUFFALO_SOURCE, BUFFALO_FIELDS, BUFFALO_TYPES, mapBuffaloPermit, type BuffaloPermitRow,
  SEATTLE_SOURCE, SEATTLE_FIELDS, mapSeattlePermit, type SeattlePermitRow, SF_SOURCE, SF_FIELDS, mapSfPermit, type SfPermitRow,
  NASHVILLE_SOURCE, NASHVILLE_FIELDS, mapNashvillePermit, type NashvillePermitRow, LOUISVILLE_SOURCE, LOUISVILLE_FIELDS, mapLouisvillePermit, type LouisvillePermitRow,
  MADISON_SOURCE, MADISON_REPORT, mapMadisonPermit,
  FARGO_SOURCE, FARGO_PAGE, FARGO_PLANS_BUTTON, FARGO_PERMITS_BUTTON, fargoRows, fargoDay, mapFargoPlan, mapFargoPermit,
  COLUMBUS_SOURCE, COLUMBUS_FIELDS, mapColumbusPermit, type ColumbusPermitRow, CLEVELAND_SOURCE, CLEVELAND_FIELDS, mapClevelandPermit, type ClevelandPermitRow, KNOXVILLE_SOURCE, KNOXVILLE_FIELDS, mapKnoxvillePermit, type KnoxvillePermitRow, CINCINNATI_SOURCE, CINCINNATI_FIELDS, mapCincinnatiPermit, type CincinnatiPermitRow, AUSTIN_SOURCE, AUSTIN_FIELDS, mapAustinPermit, type AustinPermitRow, DALLAS_SOURCE, DALLAS_FIELDS, mapDallasPermit, type DallasPermitRow, HOUSTON_SOURCE, houstonReportLinks, mapHoustonReportRow, CHICAGO_SOURCE, mapChicagoPermit, type ChicagoPermitRow, DURHAM_SOURCE, DURHAM_FIELDS, mapDurhamPermit, type DurhamPermitRow, DETROIT_SOURCE, DETROIT_FIELDS, mapDetroitPermit, type DetroitPermitRow, ATLANTA_SOURCE, ATLANTA_FIELDS, mapAtlantaPermit, type AtlantaPermitRow, CHATTANOOGA_SOURCE, chattKey, mapChattanoogaPermit, DENVER_SOURCE, DENVER_FIELDS, mapDenverPermit, type DenverPermitRow, GWINNETT_SOURCE, GWINNETT_SITE, GWINNETT_INDEX, gwinnettReportLinks, gwinnettPages, gwinnettCase, mapGwinnettPage, PHOENIX_PLANS_SOURCE, PHOENIX_PLANS_FIELDS, mapPhoenixApp, type PhoenixAppRow, MESA_SOURCE, mapMesaPermit, type MesaPermitRow, TEMPE_SOURCE, TEMPE_FIELDS, mapTempePermit, type TempePermitRow, MINNEAPOLIS_SOURCE, MINNEAPOLIS_FIELDS, mapMinneapolisPermit, type MinneapolisPermitRow, KANSAS_CITY_SOURCE, mapKansasCityPermit, type KansasCityPermitRow, TUCSON_SOURCE, TUCSON_FIELDS, mapTucsonPermit, type TucsonPermitRow, HENDERSON_SOURCE, HENDERSON_FIELDS, mapHendersonPermit, type HendersonPermitRow, TALLAHASSEE_SOURCE, TALLAHASSEE_FIELDS, mapTallahasseePermit, type TallahasseePermitRow, SAN_JOSE_SOURCE, SAN_JOSE_FIELDS, mapSanJosePermit, type SanJosePermitRow, SIOUX_FALLS_SOURCE, SIOUX_FALLS_FIELDS, mapSiouxFallsPermit, type SiouxFallsPermitRow, GREENVILLE_SOURCE, GREENVILLE_FIELDS, mapGreenvillePermit, type GreenvillePermitRow, FORT_WORTH_SOURCE, FORT_WORTH_FIELDS, mapFortWorthPermit, type FortWorthPermitRow, LA_COUNTY_SOURCE, LA_COUNTY_FIELDS, mapLaCountyPermit, type LaCountyPermitRow, NEW_ORLEANS_SOURCE, NEW_ORLEANS_FIELDS, NEW_ORLEANS_CODES, mapNewOrleansPermit, type NewOrleansPermitRow,
  SACRAMENTO_SOURCE, SACRAMENTO_FIELDS, mapSacramentoPermit, type SacramentoPermitRow,
  PORTLAND_OR_SOURCE, PORTLAND_OR_FIELDS, mapPortlandOrPermit, type PortlandPermitRow,
  LA_SOURCE, LA_FIELDS, LA_TYPES, mapLaPermit, type LaPermitRow, SAN_DIEGO_SOURCE, mapSanDiegoApproval, sanDiegoCreated,
  NYC_SOURCE, NYC_FIELDS, mapNycFiling, type NycFilingRow, NYC_PERMIT_FIELDS, nycContractors, nycContractorLicenses, nycLicensePhones, sameBusiness, type NycLicenseRow, type NycPermitRow, PHILLY_SOURCE, PHILLY_FIELDS, mapPhillyPermit, type PhillyPermitRow,
} from "~/lib/private-leads";
import { ensurePrivateLeadsTable, upsertPrivateLeads } from "~/lib/private-leads.server";
import { sheetRecords, unzip, xlsxRows } from "~/lib/xlsx-lite";

const UA = "Mozilla/5.0 (compatible; ContraxBot/1.0; +https://www.contrax.company)";
const LOOKBACK_DAYS = 120;

async function readNorfolk(): Promise<{ rows: PrivateLead[]; fetched: number; classes: Record<string, number> }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `application_date >= '${since}T00:00:00' AND project_cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all: NorfolkPermitRow[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `https://data.norfolk.gov/resource/fahm-yuh4.json?$where=${encodeURIComponent(where)}&$order=permit_number&$limit=1000&$offset=${offset}`;
    // Norfolk's server sometimes drops the connection; one more try after ten seconds before giving up.
    let page: NorfolkPermitRow[] | null = null;
    for (let attempt = 1; attempt <= 2 && !page; attempt++) {
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA } });
        if (!r.ok) throw new Error(`Norfolk answered ${r.status}`);
        page = (await r.json()) as NorfolkPermitRow[];
      } catch (e) {
        if (attempt === 2 || /answered (401|403|429)/.test(String(e))) throw e;
        await new Promise((res) => setTimeout(res, 10000));
      }
    }
    if (!page) throw new Error("Norfolk sent nothing");
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const classes: Record<string, number> = {};
  for (const r of all) classes[(r.use_class ?? "").trim() || "(blank)"] = (classes[(r.use_class ?? "").trim() || "(blank)"] ?? 0) + 1;
  // Homes are not what the list is for: keep everything the city does not class as residential.
  const kept = all.filter((r) => !/resid|dwelling|family/i.test(r.use_class ?? ""));
  return { rows: kept.map(mapNorfolkPermit).filter((x): x is PrivateLead => x != null), fetched: all.length, classes };
}

const VB_FEED = "https://services2.arcgis.com/CyVvlIiUfRBmMQuu/arcgis/rest/services/Building_Permits_Applications_view/FeatureServer/0/query";

/** Virginia Beach: the newest commercial building permits for new work, additions and alterations. Its dates are text (2026/12/10). */
async function readVirginiaBeach(): Promise<{ rows: PrivateLead[]; fetched: number; undated: number }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  // The feed writes dates as text, 2026/12/10, which sorts as text, so the feed can apply the cut-off itself.
  const where = `PermitType='Building' AND ConstructionType='Commercial' AND WorkType IN ('New','Addition and or Alteration') AND ApplicationDate >= '${since.replace(/-/g, "/")}'`;
  const all: VbPermitRow[] = [];
  for (let offset = 0; offset < 3000; offset += 1000) {
    const url = `${VB_FEED}?where=${encodeURIComponent(where)}&outFields=PermitNumber,WorkType,WorkDesc,ApplicationDate,IssueDate,Status,StreetAddress,AddressUnit&orderByFields=${encodeURIComponent("OBJECTID DESC")}&returnGeometry=false&resultRecordCount=1000&resultOffset=${offset}&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Virginia Beach answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: VbPermitRow }[] };
    if (j.error) throw new Error(`Virginia Beach answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const mapped = all.map(mapVbPermit).filter((x): x is PrivateLead => x != null);
  const undated = mapped.filter((x) => !x.appliedAt).length;
  return { rows: mapped.filter((x) => x.appliedAt != null && x.appliedAt >= since), fetched: all.length, undated };
}

const CVILLE_FEED = "https://gisweb.charlottesville.org/cvgisweb/rest/services/OpenData_2/MapServer/33/query";

/** Charlottesville: commercial building permits, site plans and planning cases applied for in the look-back window. */
async function readCharlottesville(): Promise<{ rows: PrivateLead[]; fetched: number; plans: number }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `PermitType IN (${CVILLE_TYPES.map((t) => `'${t}'`).join(",")}) AND AppliedDate >= DATE '${since}'`;
  const url = `${CVILLE_FEED}?where=${encodeURIComponent(where)}&outFields=PermitNumber,PermitType,WorkDescription,BuildingUseCode,PropertyAddress,Status,Valuation,AppliedDate,IssuedDate&returnGeometry=false&f=json`;
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Charlottesville answered ${r.status}`);
  const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: CvillePermitRow }[] };
  if (j.error) throw new Error(`Charlottesville answered ${j.error.code} ${j.error.message}`);
  const all = (j.features ?? []).map((f) => f.attributes);
  const rows = all.map(mapCvillePermit).filter((x): x is PrivateLead => x != null);
  return { rows, fetched: all.length, plans: rows.filter((x) => x.kind === "plan").length };
}

/** Henrico: the two newest monthly building-permit spreadsheets on the county's public-data page (it names owner and contractor). */
async function readHenrico(): Promise<{ rows: PrivateLead[]; fetched: number; months: number }> {
  const get = async (u: string) => {
    const r = await fetch(u, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Henrico answered ${r.status}`);
    return r;
  };
  const cat = await (await get("https://henrico.gov/public-data/categories/plans-development/")).text();
  const pages = [...cat.matchAll(/<a[^>]+href="(https:\/\/henrico\.gov\/public-data\/[^"]+)"[^>]*>([^<]*Building Permits[^<]*)</gi)]
    .filter((m) => !/census/i.test(m[2]))
    .map((m) => m[1]);
  const all: Record<string, string>[] = [];
  let months = 0;
  for (const page of [...new Set(pages)].slice(0, 2)) {
    await new Promise((res) => setTimeout(res, 2000));
    const file = /href="([^"]+\.xlsx)"/i.exec(await (await get(page)).text())?.[1];
    if (!file) continue;
    await new Promise((res) => setTimeout(res, 2000));
    const z = unzip(Buffer.from(await (await get(new URL(file, page).toString())).arrayBuffer()));
    const sheet = z["xl/worksheets/sheet1.xml"];
    if (!sheet) continue;
    all.push(...sheetRecords(sheet.toString("utf8"), z["xl/sharedStrings.xml"]?.toString("utf8") ?? ""));
    months++;
  }
  if (!months) throw new Error("Henrico: no monthly spreadsheet found on the page");
  return { rows: all.map(mapHenricoPermit).filter((x): x is PrivateLead => x != null), fetched: all.length, months };
}

const DEQ_FEED = "https://gisdata.deq.virginia.gov/arcgis/rest/services/public/EDMA/MapServer/303/query";

/** Statewide: new construction stormwater permit applications DEQ received in the look-back window (the site has no robots file). */
async function readDeqStormwater(): Promise<{ rows: PrivateLead[]; fetched: number; localities: number; dropped: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const fields = "SWC_PERMIT_NO,PERMIT_NUMBER,SWC_ACTIVITY,SWC_APP_STATUS_CD,SWC_OPE_NAME,SWC_OPE_PHONE,SWC_LOC_NAME,SWC_LOC_ADDRESS1,SWC_LOC_CITY,SWC_NATURE,SWC_DISTURB_ACRES,SWC_APP_RECD_DT,SWC_EST_PROJ_START_DATE,SWC_VDOT_OPERATOR_YN,SWC_LINEAR_PROJ_YN";
  const where = `SWC_ACTIVITY='I' AND SWC_APP_RECD_DT >= DATE '${since}'`;
  const all: DeqStormwaterRow[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const url = `${DEQ_FEED}?where=${encodeURIComponent(where)}&outFields=${fields}&orderByFields=OBJECTID&returnGeometry=false&resultRecordCount=1000&resultOffset=${offset}&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`DEQ answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: DeqStormwaterRow }[] };
    if (j.error) throw new Error(`DEQ answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapDeqStormwater).filter((x): x is PrivateLead => x != null);
  // Filings the rules leave out (public bodies, public projects, roads and pipelines): if an earlier, looser
  // run stored one, it is taken back out so the stored count stays what the page says it is.
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((r) => (r.SWC_PERMIT_NO ?? r.PERMIT_NUMBER ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, localities: new Set(rows.map((x) => x.locality.toLowerCase())).size, dropped };
}

const DC_SERVICE = "https://maps2.dcgis.dc.gov/dcgis/rest/services/FEEDS/DCRA/FeatureServer";

/** Washington DC: larger construction permits outside the house zones. DC publishes one layer per year, found by its name. */
async function readDc(): Promise<{ rows: PrivateLead[]; fetched: number; dropped: string[] }> {
  const sinceMs = Date.now() - LOOKBACK_DAYS * 86400000;
  const since = new Date(sinceMs).toISOString().slice(0, 10);
  const root = (await (await fetch(`${DC_SERVICE}?f=json`, { headers: { "User-Agent": UA } })).json()) as { layers?: { id: number; name: string }[] };
  const years = [...new Set([new Date().getUTCFullYear(), new Date(sinceMs).getUTCFullYear()])];
  const layers = (root.layers ?? []).filter((l) => years.some((y) => new RegExp(`^Building Permits\\s*-\\s*${y}$`, "i").test(l.name.trim())));
  if (!layers.length) throw new Error("DC: this year's Building Permits layer was not found");
  const where = `PERMIT_TYPE_NAME='CONSTRUCTION' AND PERMIT_SUBTYPE_NAME IN (${DC_SUBTYPES.map((x) => `'${x}'`).join(",")}) AND FEES_PAID >= ${DC_MIN_FEE} AND ISSUE_DATE >= DATE '${since}'`;
  const all: DcPermitRow[] = [];
  for (const layer of layers) {
    for (let offset = 0; offset < 10000; offset += 2000) {
      await new Promise((res) => setTimeout(res, 2000));
      const url = `${DC_SERVICE}/${layer.id}/query?where=${encodeURIComponent(where)}&outFields=PERMIT_ID,PERMIT_TYPE_NAME,PERMIT_SUBTYPE_NAME,APPLICATION_STATUS_NAME,FULL_ADDRESS,DESC_OF_WORK,ZONING,OWNER_NAME,FEES_PAID,ISSUE_DATE&orderByFields=OBJECTID&returnGeometry=false&resultRecordCount=2000&resultOffset=${offset}&f=json`;
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if (!r.ok) throw new Error(`DC answered ${r.status}`);
      const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: DcPermitRow }[] };
      if (j.error) throw new Error(`DC answered ${j.error.code} ${j.error.message}`);
      const page = (j.features ?? []).map((f) => f.attributes);
      all.push(...page);
      if (page.length < 2000) break;
    }
  }
  const rows = all.map(mapDcPermit).filter((x): x is PrivateLead => x != null);
  // Permits the rules leave out: if an earlier, looser run stored one, it is taken back out (as with the state filings).
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((r) => (r.PERMIT_ID ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

/** Montgomery County, Maryland: commercial building permits added in the lookback window. */
async function readMontgomery(): Promise<{ rows: PrivateLead[]; fetched: number }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `addeddate >= '${since}T00:00:00'`;
  const all: MocoPermitRow[] = [];
  // 2026-12-29: the county closed the connection in 4 of 6 reads. Pages are now 500 rows, and each page gets three tries
  // (5 and 15 seconds apart) with a 60-second limit. A refusal (401 or 403) is never retried.
  const PAGE = 500;
  for (let offset = 0; offset < 20000; offset += PAGE) {
    const url = `https://data.montgomerycountymd.gov/resource/i26v-w6bd.json?$where=${encodeURIComponent(where)}&$order=permitno&$limit=${PAGE}&$offset=${offset}`;
    let page: MocoPermitRow[] | null = null;
    let last: Error | null = null;
    for (const wait of [0, 5000, 15000]) {
      if (wait) await new Promise((res) => setTimeout(res, wait));
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
        if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`Montgomery County answered ${r.status}`), { refused: true });
        if (!r.ok) throw new Error(`Montgomery County answered ${r.status}`);
        page = (await r.json()) as MocoPermitRow[];
        break;
      } catch (e) {
        last = e as Error;
        if ((e as { refused?: boolean }).refused) break;
      }
    }
    if (!page) throw last ?? new Error("Montgomery County did not answer");
    all.push(...page);
    if (page.length < PAGE) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return { rows: all.map(mapMocoPermit).filter((x): x is PrivateLead => x != null), fetched: all.length };
}

/** One page-by-page read of an ArcGIS layer; the caller gives the filter. */
async function readLayer<T>(label: string, base: string, where: string, fields: string, order = "OBJECTID"): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; offset < 12000; offset += 1000) {
    const url = `${base}/query?where=${encodeURIComponent(where)}&outFields=${fields}&orderByFields=${order}&returnGeometry=false&resultOffset=${offset}&resultRecordCount=1000&f=json`;
    // Owner 2026-12-26 ("LV is yellow now"): a map service can fail one request and answer the next, so each page
    // gets three tries, 5 and 15 seconds apart. A refusal (401, 403, or a token demand) is never retried.
    let j: { error?: { code: number; message: string }; features?: { attributes: T }[] } | null = null;
    for (let attempt = 1; attempt <= 3 && !j; attempt++) {
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA } });
        if (r.status === 401 || r.status === 403) throw Object.assign(new Error(`${label} answered ${r.status}`), { refused: true });
        if (!r.ok) throw new Error(`${label} answered ${r.status}`);
        const body = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: T }[] };
        if (body.error) throw Object.assign(new Error(`${label} answered ${body.error.code} ${body.error.message}`), { refused: body.error.code === 499 || body.error.code === 403 || body.error.code === 401 });
        j = body;
      } catch (e) {
        if ((e as { refused?: boolean }).refused || attempt === 3) throw e;
        console.log(`[private-leads] ${label}: try ${attempt} failed (${(e as Error).message}); trying again`);
        await new Promise((res) => setTimeout(res, attempt === 1 ? 5000 : 15000));
      }
    }
    const page = (j?.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return all;
}

const BALT_COUNTY_FEED = "https://bcgisdata.baltimorecountymd.gov/arcgis/rest/services/DevelopmentManagement/ActiveDevelopment/MapServer/4";
/** Baltimore County, Maryland: commercial permits applied for in the lookback window. */
async function readBaltimoreCounty(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `APPL_DATE >= DATE '${since}' AND TYPEDESCRIPTION IN (${BALT_COUNTY_TYPES.map((t) => `'${t}'`).join(",")})`;
  const all = await readLayer<BaltCountyPermitRow>("Baltimore County", BALT_COUNTY_FEED, where, "PERMITNO,APPL_DATE,ISSDATE,OWNER_NAME,P_ADDRESS,ZIP,LANDUSE_TYPE,DESC_WORK,OWNERSHIP,EST_COST,FLOOR_AREA,STATUS,CONTRACTOR,TYPEDESCRIPTION,SUBTYPE_DESCRIPTION");
  return { rows: all.map(mapBaltCountyPermit).filter((x): x is PrivateLead => x != null), fetched: all.length };
}

const BALT_CITY_FEED = "https://baltegis.baltimorecity.gov/mapping/rest/services/Housing/DHCD_Open_Baltimore_Datasets/FeatureServer/3";
/** Baltimore City, Maryland: larger building permits issued in the lookback window. */
async function readBaltimoreCity(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `IssuedDate >= DATE '${since}' AND Cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<BaltCityPermitRow>("Baltimore City", BALT_CITY_FEED, where, "CaseNumber,Description,IssuedDate,Address,ExistingUse,ProposedUse,Cost,PermitName");
  const rows = all.map(mapBaltCityPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  // Rows the rules now leave out are taken from the store too, so the count on the site stays honest.
  const dropped = all.map((r) => (r.CaseNumber ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

const RALEIGH_FEED = "https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Building_Permits/FeatureServer/0";
/** Raleigh, North Carolina: permits of the minimum value or more applied for in the lookback window. */
async function readRaleigh(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `applieddate >= DATE '${since}' AND estprojectcost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<BldsPermitRow>("Raleigh", RALEIGH_FEED, where, RALEIGH_FIELDS);
  const rows = all.map(mapRaleighPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((r) => (r.permitnum ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

/** Cary, North Carolina: permit applications of the minimum value or more in the lookback window, from the town's open data. */
async function readCary(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `applieddate >= date'${since}' and projectcost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const url = `https://data.townofcary.org/api/v2/catalog/datasets/permit-applications/exports/json?where=${encodeURIComponent(where)}&limit=5000`;
  const r = await fetch(url, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Cary answered ${r.status}`);
  const all = (await r.json()) as BldsPermitRow[];
  if (!Array.isArray(all)) throw new Error("Cary answered something that is not a list");
  const rows = all.map(mapCaryPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((x) => (x.permitnum ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

/** New York City is large: 60 days of filings, read 1,000 at a time, at most 40,000 rows a run. */
const NYC_LOOKBACK_DAYS = 60;
async function readNyc(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - NYC_LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `filing_date >= '${since}T00:00:00'`;
  const all: NycFilingRow[] = [];
  for (let offset = 0; offset < 40000; offset += 1000) {
    const url = `https://data.cityofnewyork.us/resource/w9ak-ipjd.json?$select=${NYC_FIELDS}&$where=${encodeURIComponent(where)}&$order=job_filing_number&$limit=1000&$offset=${offset}`;
    // The first run (2026-12-20) lost its connection part-way through, so each page gets three tries.
    let page: NycFilingRow[] | null = null;
    for (let attempt = 1; attempt <= 3 && page == null; attempt++) {
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA } });
        if (!r.ok) throw new Error(`New York City answered ${r.status}`);
        page = (await r.json()) as NycFilingRow[];
      } catch (e) {
        if (attempt === 3 || /answered 4\d\d/.test((e as Error).message)) throw e;
        await new Promise((res) => setTimeout(res, 5000 * attempt));
      }
    }
    if (page == null) throw new Error("New York City gave no page");
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  const rows = all.map(mapNycFiling).filter((x): x is PrivateLead => x != null);
  // A job can be filed more than once (amendments); the last row for a filing number wins.
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  // Contractors come from the approved permits (owner 2026-12-20). If that read fails, the filings still go in without them.
  try {
    const permits: NycPermitRow[] = [];
    for (let offset = 0; offset < 40000; offset += 1000) {
      const url = `https://data.cityofnewyork.us/resource/rbx6-tga4.json?$select=${NYC_PERMIT_FIELDS}&$where=${encodeURIComponent(`issued_date >= '${since}T00:00:00'`)}&$order=job_filing_number&$limit=1000&$offset=${offset}`;
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const page = (await r.json()) as NycPermitRow[];
      permits.push(...page);
      if (page.length < 1000) break;
      await new Promise((res) => setTimeout(res, 1500));
    }
    const firms = nycContractors(permits);
    let named = 0;
    for (const lead of byRef.values()) {
      const firm = firms.get(lead.ref);
      if (firm) {
        lead.contractor = firm;
        named++;
      }
    }
    console.log(`new york city permits: ${permits.length} approved permits read; ${named} filings now name their contractor`);
    // Business phones from the city's public license list, matched by license number and checked by name.
    try {
      const licenses = nycContractorLicenses(permits);
      const wanted = [...new Set([...byRef.values()].filter((l) => l.contractor).map((l) => licenses.get(l.ref)).filter((x): x is string => Boolean(x)))];
      const found: NycLicenseRow[] = [];
      for (let i = 0; i < wanted.length; i += 80) {
        const inList = wanted.slice(i, i + 80).flatMap((k) => [`'${k}'`, `'${k.padStart(6, "0")}'`, `'${k.padStart(7, "0")}'`]).join(",");
        const url = `https://data.cityofnewyork.us/resource/t8hj-ruu2.json?$select=license_number,business_name,business_phone_number&$where=${encodeURIComponent(`license_number in (${inList})`)}&$limit=5000`;
        const r = await fetch(url, { headers: { "User-Agent": UA } });
        if (!r.ok) throw new Error(`answered ${r.status}`);
        found.push(...((await r.json()) as NycLicenseRow[]));
        await new Promise((res) => setTimeout(res, 800));
      }
      const phones = [...nycLicensePhones(found).entries()];
      let withPhone = 0;
      for (const lead of byRef.values()) {
        const key = lead.contractor ? licenses.get(lead.ref) : undefined;
        if (!key || !lead.contractor) continue;
        const hit = phones.find(([k, v]) => k.startsWith(`${key}|`) && sameBusiness(v.business, lead.contractor!));
        if (hit) {
          lead.contractorPhone = hit[1].phone;
          withPhone++;
        }
      }
      console.log(`new york city licenses: ${wanted.length} license numbers looked up; ${withPhone} filings now carry a business phone`);
    } catch (e) {
      console.warn(`  ! new york city license list not read this run; contractors kept without phones: ${(e as Error).message}`);
    }
  } catch (e) {
    console.warn(`  ! new york city approved permits not read this run; filings kept without contractors: ${(e as Error).message}`);
  }
  return { rows: [...byRef.values()], fetched: all.length };
}

/** Philadelphia: commercial building permits issued in the lookback window, from the city's Carto table. */
async function readPhilly(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const q = `SELECT ${PHILLY_FIELDS} FROM permits WHERE permitissuedate >= '${since}' AND commercialorresidential = 'Commercial' AND permittype = 'Building' ORDER BY permitnumber LIMIT 20000`;
  const r = await fetch(`https://phl.carto.com/api/v2/sql?q=${encodeURIComponent(q)}`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Philadelphia answered ${r.status}`);
  const j = (await r.json()) as { rows?: PhillyPermitRow[]; error?: unknown };
  if (!Array.isArray(j.rows)) throw new Error("Philadelphia answered something that is not a list");
  const rows = j.rows.map(mapPhillyPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = j.rows.map((x) => (x.permitnumber ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: j.rows.length, dropped };
}

/** Orlando, Florida: permit applications of the minimum value or more processed in the lookback window. */
async function readOrlando(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `processed_date >= '${since}T00:00:00' AND estimated_cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all: OrlandoPermitRow[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `https://data.cityoforlando.net/resource/ryhf-m453.json?$select=${ORLANDO_FIELDS}&$where=${encodeURIComponent(where)}&$order=permit_number&$limit=1000&$offset=${offset}`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Orlando answered ${r.status}`);
    const page = (await r.json()) as OrlandoPermitRow[];
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapOrlandoPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((x) => (x.permit_number ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

const BOSTON_FILE = "https://data.boston.gov/dataset/cd1ec3ff-6ebf-4a65-af68-8329eceab740/resource/6ddcd912-32a0-43df-9908-63574f8c7e77/download";
/** Boston: the city's whole approved-permits file, one download a day, read as it arrives; only permits issued in the lookback window are kept. */
async function readBoston(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const r = await fetch(BOSTON_FILE, { headers: { "User-Agent": UA }, redirect: "follow" });
  if (!r.ok || !r.body) throw new Error(`Boston answered ${r.status}`);
  const rows: PrivateLead[] = [];
  let fetched = 0;
  const reader = csvRowReader((rec) => {
    fetched++;
    const issued = (rec.issued_date ?? "").slice(0, 10);
    if (issued < since) return;
    const lead = mapBostonPermit(rec);
    if (lead) rows.push(lead);
  });
  const decoder = new TextDecoder();
  const stream = r.body.getReader();
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.push(decoder.decode(value, { stream: true }));
  }
  reader.push(decoder.decode());
  reader.end();
  if (fetched === 0) throw new Error("Boston sent a file with no rows");
  return { rows, fetched };
}

const CHARLOTTE_FEED = "https://gis.charlottenc.gov/arcgis/rest/services/PLN/LandDevCommercialProjects/MapServer/0";
/** Charlotte: the city's commercial land development plans opened in the lookback window. */
async function readCharlotte(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `OpenDate >= DATE '${since}'`;
  const all: CharlottePlanRow[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `${CHARLOTTE_FEED}/query?where=${encodeURIComponent(where)}&outFields=${CHARLOTTE_FIELDS}&orderByFields=OBJECTID&returnGeometry=false&resultOffset=${offset}&resultRecordCount=1000&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Charlotte answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: CharlottePlanRow }[] };
    if (j.error) throw new Error(`Charlotte answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  // The layer draws one shape per parcel, so a project on several parcels comes back several times.
  const seen = new Set<string>();
  const rows = all.map(mapCharlottePlan).filter((x): x is PrivateLead => x != null && !seen.has(x.ref) && !!seen.add(x.ref));
  return { rows, fetched: all.length };
}

const MIAMI_FEED = "https://services1.arcgis.com/CvuPhqcTQpZPT9qY/arcgis/rest/services/Building_Permits_Since_2014/FeatureServer/0";
/** City of Miami: permits whose plans were created in the lookback window. The layer's id column is ObjectId, so it has its own loop. */
async function readMiami(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `PlanCreatedDate >= TIMESTAMP '${since} 00:00:00'`;
  const all: MiamiPermitRow[] = [];
  for (let offset = 0; offset < 30000; offset += 1000) {
    const url = `${MIAMI_FEED}/query?where=${encodeURIComponent(where)}&outFields=${MIAMI_FIELDS}&orderByFields=ObjectId&returnGeometry=false&resultOffset=${offset}&resultRecordCount=1000&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Miami answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: MiamiPermitRow }[] };
    if (j.error) throw new Error(`Miami answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapMiamiPermit).filter((x): x is PrivateLead => x != null);
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: all.length };
}

/** New Jersey, statewide: permits of the minimum value or more issued in the lookback window, houses left out at the source where the use group says so. */
async function readNewJersey(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `status = 'P' AND permitdate >= '${since}T00:00:00' AND constcost >= ${PRIVATE_LEAD_MIN_VALUE} AND (usegroup IS NULL OR (usegroup NOT LIKE 'R-3%' AND usegroup NOT LIKE 'R-4%' AND usegroup NOT LIKE 'R-5%'))`;
  const all: NjPermitRow[] = [];
  for (let offset = 0; offset < 40000; offset += 1000) {
    const url = `https://data.nj.gov/resource/w9se-dmra.json?$select=${NJ_FIELDS}&$where=${encodeURIComponent(where)}&$order=pk&$limit=1000&$offset=${offset}`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`New Jersey answered ${r.status}`);
    const page = (await r.json()) as NjPermitRow[];
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
  const rows = all.map(mapNjPermit).filter((x): x is PrivateLead => x != null);
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: all.length };
}

const CHARLESTON_SITE = "https://charleston-sc.gov";
/** Charleston, SC: the Technical Review Committee agendas posted in the lookback window, read as text. A later agenda's entry replaces an earlier one for the same project. */
async function readCharleston(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const us = (d: Date) => `${String(d.getUTCMonth() + 1).padStart(2, "0")}/${String(d.getUTCDate()).padStart(2, "0")}/${d.getUTCFullYear()}`;
  const start = us(new Date(Date.now() - LOOKBACK_DAYS * 86400000));
  const end = us(new Date(Date.now() + 14 * 86400000));
  const r = await fetch(`${CHARLESTON_SITE}/AgendaCenter/Search/?term=&CIDs=all&startDate=${start}&endDate=${end}&dateRange=&dateSelector=`, { headers: { "User-Agent": UA } });
  if (!r.ok) throw new Error(`Charleston answered ${r.status}`);
  const html = await r.text();
  const links = charlestonAgendaLinks(html).slice(0, 20);
  if (!links.length) console.log(`charleston sc: no committee agenda links found in a page of ${html.length} characters (${(html.match(/ViewFile\/Agenda/g) ?? []).length} agenda links of any kind, ${(html.match(/T\.R\.C\./g) ?? []).length} mentions of the committee)`);
  const { extractText, getDocumentProxy } = await import("unpdf");
  const byRef = new Map<string, PrivateLead>();
  let entries = 0;
  for (const link of [...links].reverse()) {
    await new Promise((res) => setTimeout(res, 2000));
    const f = await fetch(`${CHARLESTON_SITE}${link.path}`, { headers: { "User-Agent": UA } });
    if (!f.ok) throw new Error(`Charleston agenda answered ${f.status}`);
    const pdf = await getDocumentProxy(new Uint8Array(await f.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    const body = Array.isArray(text) ? text.join("\n") : text;
    const marks = (body.match(/#\s*\d{1,2}\.\s+/g) ?? []).length;
    entries += marks;
    const leads = parseCharlestonAgenda(body, link.day);
    if (marks > 0 && leads.length === 0) console.log(`charleston sc: the ${link.day} agenda has ${marks} numbered entries but none read as a site plan (${(body.match(/Project Classification:/g) ?? []).length} classification labels, ${(body.match(/TRC-[A-Z]{1,4}\d{4}-\d+/g) ?? []).length} project numbers, ${body.length} characters)`);
    for (const lead of leads) byRef.set(lead.ref, lead);
  }
  const rows = [...byRef.values()];
  console.log(`charleston sc: ${links.length} agendas read, ${entries} numbered entries, ${rows.length} site plans kept`);
  return { rows, fetched: entries };
}

const DEKALB_FEED = "https://dcgis.dekalbcountyga.gov/mapping/rest/services/Building_Permit_Applications/FeatureServer/0";
/** DeKalb County, Georgia: building applications filed in the lookback window. The valuation column is text, so the dollar floor is applied after the read. */
const DELAWARE_FEED = "https://enterprise.firstmap.delaware.gov/arcgis/rest/services/PlanningCadastre/DE_Planning_Development/FeatureServer/2";
/** Delaware statewide: development plans the counties and towns approved, this year and last. The state posts a year at a time. */
async function readDelaware(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const from = String(new Date().getUTCFullYear() - 1);
  const where = `P_YEAR>='${from}' AND R_NR<>'R'`;
  const all: DelawareDevRow[] = [];
  for (let offset = 0; offset < 10000; offset += 1000) {
    const url = `${DELAWARE_FEED}/query?where=${encodeURIComponent(where)}&outFields=*&orderByFields=OBJECTID&returnGeometry=false&resultOffset=${offset}&resultRecordCount=1000&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`Delaware answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: DelawareDevRow }[] };
    if (j.error) throw new Error(`Delaware answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    all.push(...page);
    if (page.length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapDelawareDevApp).filter((x): x is PrivateLead => x != null);
  // The state lists a plan once per parcel; one line per project and place is enough.
  const byPlan = new Map(rows.map((x) => [`${x.locality}|${x.title}`, x]));
  return { rows: [...byPlan.values()], fetched: all.length };
}

/** The Virginia early-stage projects described on the public page, so the emailed list carries what the homepage counts. */
async function readVaEarly(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const { PRIVATE_SAMPLE } = await import("~/lib/private-list-sample");
  const rows = PRIVATE_SAMPLE.map(mapVaEarly).filter((x): x is PrivateLead => x != null);
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: PRIVATE_SAMPLE.length };
}

/** Projects typed in from the weekly hand read of planning agendas in states with no feed. */
async function readHandRead(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const mod = await import("../data/hand-read-projects.json");
  const all = (mod.default ?? mod) as unknown as HandReadRow[];
  const rows = all.map(mapHandRead).filter((x): x is PrivateLead => x != null);
  return { rows, fetched: all.length };
}

async function readDekalb(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `applicationDateTime>=DATE '${since}'`;
  const all: DekalbPermitRow[] = [];
  for (let offset = 0; offset < 40000; offset += 2000) {
    const url = `${DEKALB_FEED}/query?where=${encodeURIComponent(where)}&outFields=${DEKALB_FIELDS}&orderByFields=OBJECTID&returnGeometry=false&resultOffset=${offset}&resultRecordCount=2000&f=json`;
    const r = await fetch(url, { headers: { "User-Agent": UA } });
    if (!r.ok) throw new Error(`DeKalb answered ${r.status}`);
    const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: DekalbPermitRow }[] };
    if (j.error) throw new Error(`DeKalb answered ${j.error.code} ${j.error.message}`);
    const page = (j.features ?? []).map((f) => f.attributes);
    if (offset === 0 && page.length === 0) console.log(`dekalb county ga: first page came back empty; the answer held ${Object.keys(j).join(",") || "nothing"}`);
    all.push(...page);
    if (page.length < 2000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapDekalbPermit).filter((x): x is PrivateLead => x != null);
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: all.length };
}

const MIAMI_DADE_FEED = "https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/miamidade_permit_data/FeatureServer/0";
/** Miami-Dade County: commercial building permits applied for in the lookback window. The value column is text, so the dollar floor is applied after the read. */
async function readMiamiDade(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  // This exact wording was checked against the county's server on 2026-12-20 (689 rows since October).
  const where = `PermitType='BLDG' AND ResidentialCommercial='C' AND ApplicationDate>=DATE '${since}'`;
  const all: MiamiDadePermitRow[] = [];
  // The county's layer is unsteady: in one day it answered an empty first page, "400 Cannot perform
  // query" and a 504 to this same request, and read normally in between (1,113 rows on 2026-12-29).
  // So pages are 500 rows, and an empty first page, a 400 "cannot perform" or a 5xx is asked again
  // up to four times, slowly. A 401, 403 or 429 is a refusal and is never asked again.
  const PAGE = 500;
  for (let offset = 0; offset < 30000; offset += PAGE) {
    const url = `${MIAMI_DADE_FEED}/query?where=${encodeURIComponent(where)}&outFields=${MIAMI_DADE_FIELDS}&orderByFields=ObjectId&returnGeometry=false&resultOffset=${offset}&resultRecordCount=${PAGE}&f=json`;
    let page: MiamiDadePermitRow[] = [];
    for (let attempt = 1; attempt <= 4; attempt++) {
      let problem = "";
      try {
        const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(60000) });
        if (r.status === 401 || r.status === 403 || r.status === 429) throw new Error(`refused ${r.status}`);
        if (!r.ok) problem = `Miami-Dade answered ${r.status}`;
        else {
          const j = (await r.json()) as { error?: { code: number; message: string }; features?: { attributes: MiamiDadePermitRow }[] };
          if (j.error && (j.error.code === 401 || j.error.code === 403 || j.error.code === 429)) throw new Error(`refused ${j.error.code}`);
          if (j.error) problem = `Miami-Dade answered ${j.error.code} ${j.error.message}`;
          else {
            page = (j.features ?? []).map((f) => f.attributes);
            if (offset === 0 && page.length === 0) problem = "first page came back empty";
          }
        }
      } catch (e) {
        const m = e instanceof Error ? e.message : String(e);
        if (m.startsWith("refused ")) throw new Error(`Miami-Dade answered ${m.slice(8)}`);
        problem = `Miami-Dade did not answer (${m})`;
      }
      if (!problem) break;
      console.log(`miami-dade county fl: ${problem} (try ${attempt} of 4, rows from ${offset})`);
      if (attempt === 4) {
        if (problem === "first page came back empty") break;
        throw new Error(problem);
      }
      await new Promise((res) => setTimeout(res, 20000 * attempt));
    }
    all.push(...page);
    if (page.length < PAGE) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  const rows = all.map(mapMiamiDadePermit).filter((x): x is PrivateLead => x != null);
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: all.length };
}

/** One Socrata dataset, page by page, three tries a page. */
async function readSocrata<T>(label: string, base: string, query: string, order: string): Promise<T[]> {
  const all: T[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const url = `${base}?${query}&$order=${order}&$limit=1000&$offset=${offset}`;
    let page: T[] | null = null;
    for (let attempt = 1; attempt <= 3 && !page; attempt++) {
      try {
        // 2026-12-28: one run sat on San Francisco for over 30 minutes; a page that has not answered in 90 seconds counts as a failed try.
        const r = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(90000) });
        if (!r.ok) throw new Error(`${label} answered ${r.status}`);
        page = (await r.json()) as T[];
      } catch (e) {
        if (attempt === 3 || privateRefusal(e) !== 1) throw e;
        await new Promise((res) => setTimeout(res, 4000 * attempt));
      }
    }
    all.push(...(page ?? []));
    if ((page ?? []).length < 1000) break;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return all;
}

/** Cambridge, Massachusetts: new construction and addition/alteration permits filed or issued in the lookback window. */
async function readCambridge(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`issue_date >= '${since}T00:00:00' OR applicant_submit_date >= '${since}T00:00:00'`);
  const all: CambridgePermitRow[] = [];
  for (const id of ["9qm7-wbdc", "qu2z-8suj"]) {
    all.push(...(await readSocrata<CambridgePermitRow>("Cambridge", `https://data.cambridgema.gov/resource/${id}.json`, `$where=${where}`, "id")));
  }
  const rows = all.map(mapCambridgePermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((x) => String(x.id ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

/** Buffalo, New York: whole-job permits of the minimum value or more issued in the lookback window. */
async function readBuffalo(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const types = BUFFALO_TYPES.map((t) => `'${t}'`).join(",");
  const where = encodeURIComponent(`issued >= '${since}T00:00:00' AND value >= ${PRIVATE_LEAD_MIN_VALUE} AND aptype in (${types})`);
  const all = await readSocrata<BuffaloPermitRow>("Buffalo", "https://data.buffalony.gov/resource/9p2d-f3yt.json", `$select=${BUFFALO_FIELDS}&$where=${where}`, "apno");
  const rows = all.map(mapBuffaloPermit).filter((x): x is PrivateLead => x != null);
  const kept = new Set(rows.map((x) => x.ref));
  const dropped = all.map((x) => (x.apno ?? "").trim()).filter((ref) => ref && !kept.has(ref));
  return { rows, fetched: all.length, dropped };
}

/** New Orleans: new construction and renovation permits of the minimum value or more issued in the lookback window. Logs the land uses it saw. */
async function readNewOrleans(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`issuedate >= '${since}T00:00:00' AND constrval >= ${PRIVATE_LEAD_MIN_VALUE} AND code in (${NEW_ORLEANS_CODES.map((c) => `'${c}'`).join(",")})`);
  const all = await readSocrata<NewOrleansPermitRow>("New Orleans", "https://data.nola.gov/resource/rcm3-fn58.json", `$select=${NEW_ORLEANS_FIELDS}&$where=${where}`, "numstring");
  const rows = all.map(mapNewOrleansPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.code ?? ""} / ${r.landuseshort ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] new orleans kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Collin County, Texas (Plano, Frisco, McKinney, Allen): commercial permits of the minimum value or more issued in the lookback window. */
async function readCollin(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`proprescom = 'Commercial' AND permitissueddate >= '${since}T00:00:00' AND permitvalue >= ${PRIVATE_LEAD_MIN_VALUE}`);
  const all = await readSocrata<CollinPermitRow>("Collin County", "https://data.texas.gov/resource/82ee-gbj5.json", `$select=${COLLIN_FIELDS}&$where=${where}`, "permitid");
  const rows = all.map(mapCollinPermit).filter((x): x is PrivateLead => x != null);
  const places = new Map<string, number>();
  for (const x of rows) places.set(x.locality, (places.get(x.locality) ?? 0) + 1);
  console.log(`[private-leads] collin county kept by city (of ${all.length} read): ${[...places.entries()].sort((x, y) => y[1] - x[1]).slice(0, 20).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/**
 * Texas project registry (owner 2026-12-27). Opens the state's public project pages by number, from
 * the newest one already stored, and stops at the first long run of numbers that do not exist yet.
 * One walk per run, shared by the four Texas registry sources. At most TABS_MAX_PAGES pages a run,
 * three at a time with a short wait, so the first runs catch up over a couple of days and later
 * runs open only the day's new registrations. A refusal (401, 403, 429) stops the walk at once.
 */
const TABS_MAX_PAGES = process.env.PRIVATE_SCHEDULED === "1" && new Date().getUTCDay() !== 0 ? 300 : 2500;
const TABS_FIRST_2027 = 5000;
const TABS_MISSES_TO_STOP = 60;
let tabsWalk: Promise<{ rows: PrivateLead[]; opened: number }> | null = null;
async function walkTabs(): Promise<{ rows: PrivateLead[]; opened: number }> {
  const now = new Date();
  const fy = now.getUTCFullYear() + (now.getUTCMonth() >= 8 ? 1 : 0);
  const prefix = `TABS${fy}`;
  const [top] = (await sql()`SELECT MAX(ref) AS ref FROM private_leads WHERE source = ANY(${[...TABS_SOURCES]}::text[]) AND ref LIKE ${`${prefix}%`}`) as { ref: string | null }[];
  let next = top?.ref ? Number(top.ref.slice(prefix.length)) + 1 : fy === 2027 ? TABS_FIRST_2027 : 1;
  const first = next;
  const rows: PrivateLead[] = [];
  let opened = 0;
  let misses = 0;
  let last = 0;
  const open = async (n: number): Promise<{ n: number; found: boolean; lead: PrivateLead | null }> => {
    const url = `https://www.tdlr.texas.gov/TABS/Projects/${prefix}${String(n).padStart(6, "0")}`;
    for (let attempt = 1; ; attempt++) {
      const r = await fetch(url, { headers: { "User-Agent": UA } });
      if ([401, 403, 429].includes(r.status)) throw new Error(`Texas registry answered ${r.status}`);
      if (r.ok) { const page = parseTabsPage(await r.text()); return { n, found: page.found, lead: mapTabsProject(page) }; }
      if (attempt >= 3) throw new Error(`Texas registry page ${n} answered ${r.status} three times`);
      await new Promise((res) => setTimeout(res, 5000 * attempt));
    }
  };
  walk: while (opened < TABS_MAX_PAGES && misses < TABS_MISSES_TO_STOP) {
    const batch = [next, next + 1, next + 2];
    next += 3;
    let got: Awaited<ReturnType<typeof open>>[];
    try {
      got = await Promise.all(batch.map(open));
    } catch (e) {
      if (/answered (401|403|429)/.test(String(e))) throw e;
      console.log(`[private-leads] texas registry: stopped early at ${batch[0]} (${(e as Error).message}); the next run picks up from the newest stored project`);
      break walk;
    }
    for (const g of got) {
      opened++;
      if (g.found) { misses = 0; last = g.n; if (g.lead) rows.push(g.lead); } else misses++;
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  console.log(`[private-leads] texas registry: opened ${opened} pages from ${prefix}${String(first).padStart(6, "0")}; newest found ${last || "none"}; ${rows.length} kept; ${misses >= TABS_MISSES_TO_STOP ? "caught up" : "more to read next run"}`);
  return { rows, opened };
}
const readTabs = (source: string) => async (): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> => {
  tabsWalk ??= walkTabs();
  const w = await tabsWalk;
  return { rows: w.rows.filter((x) => x.source === source), fetched: w.opened };
};

/** Pittsburgh: the data center's whole permits table as one CSV; commercial building permits issued in the lookback window are kept. Logs the permit types it saw among commercial rows. */
async function readPittsburgh(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const r = await fetch(PITTSBURGH_FILE, { headers: { "User-Agent": UA }, redirect: "follow" });
  if (!r.ok || !r.body) throw new Error(`Pittsburgh answered ${r.status}`);
  const rows: PrivateLead[] = [];
  const kinds = new Map<string, number>();
  let fetched = 0;
  const reader = csvRowReader((rec) => {
    if ((rec.issue_date ?? "").slice(0, 10) < since) return;
    fetched++;
    if (/commercial/i.test(rec.commercial_or_residential ?? "")) { const k = `${rec.permit_type ?? ""} / ${rec.work_type ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
    const lead = mapPittsburghPermit(rec);
    if (lead) rows.push(lead);
  });
  const decoder = new TextDecoder();
  const stream = r.body.getReader();
  for (;;) {
    const { done, value } = await stream.read();
    if (done) break;
    reader.push(decoder.decode(value, { stream: true }));
  }
  reader.push(decoder.decode());
  reader.end();
  if (fetched === 0) throw new Error("Pittsburgh sent no permits issued in the window");
  console.log(`[private-leads] pittsburgh commercial kinds (of ${fetched} in window): ${[...kinds.entries()].sort((x, y) => y[1] - x[1]).slice(0, 25).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched };
}

/** Boise, Idaho: planning projects added to the city's development tracker in the lookback window. */
async function readBoise(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<BoisePlanRow>("Boise", "https://services1.arcgis.com/WHM6qC35aMtyAAlN/ArcGIS/rest/services/Development_Tracker_Open_Data/FeatureServer/0", `RecordType = 'Project' AND AddToTrackerDate >= DATE '${since}'`, BOISE_FIELDS);
  const rows = all.map(mapBoisePlan).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Arlington, Texas: commercial permits of the minimum value or more issued in the lookback window. */
async function readArlington(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<ArlingtonPermitRow>("Arlington", "https://gis2.arlingtontx.gov/agsext2/rest/services/OpenData/OD_Property/MapServer/1", `FOLDERTYPE = 'CP' AND ISSUEDATE >= DATE '${since}' AND ConstructionValuationDeclared >= ${PRIVATE_LEAD_MIN_VALUE}`, ARLINGTON_FIELDS);
  const rows = all.map(mapArlingtonPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Baton Rouge (East Baton Rouge Parish): commercial building permits of the minimum value or more issued in the lookback window. */
async function readBatonRouge(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`designation = 'Commercial' AND issueddate >= '${since}T00:00:00' AND projectvalue >= ${PRIVATE_LEAD_MIN_VALUE}`);
  const all = await readSocrata<BatonRougePermitRow>("Baton Rouge", "https://data.brla.gov/resource/7fq7-8j7r.json", `$select=${BATON_ROUGE_FIELDS}&$where=${where}`, "permitnumber");
  const rows = all.map(mapBatonRougePermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = r.permittype ?? ""; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] baton rouge kinds (of ${all.length}): ${[...kinds.entries()].sort((x, y) => y[1] - x[1]).slice(0, 30).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** City of Las Vegas: commercial permits of the minimum value or more issued in the lookback window (the table gives no filing date), one row per permit number. Logs the work types it saw. */
async function readLasVegas(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<LasVegasPermitRow>("Las Vegas", "https://services1.arcgis.com/F1v0ufATbBQScMtY/arcgis/rest/services/OpenData_Building_Permits_/FeatureServer/0", `APNO LIKE 'C%' AND ISSDTTM >= DATE '${since}' AND DECLVLTN >= ${PRIVATE_LEAD_MIN_VALUE}`, LAS_VEGAS_FIELDS, "ObjectId");
  const rows = all.map(mapLasVegasPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.WORKTYPE ?? ""} / ${r.BLDGAPPLSTATUS ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] las vegas kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Little Rock: building permits of the minimum value or more applied for in the lookback window, not one- or two-family houses, one row per permit number (the layer repeats a permit for each fee line). Logs the uses and statuses it saw. */
async function readLittleRock(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<LittleRockPermitRow>("Little Rock", "https://maps.littlerock.gov/server/rest/services/Permits/MapServer/0", `PermitType = 'BLD' AND BldUseCode <> 'RES1' AND AppDate >= DATE '${since}' AND DECLVLTN >= ${PRIVATE_LEAD_MIN_VALUE}`, LITTLE_ROCK_FIELDS);
  const one = [...new Map(all.map((x) => [String(x.PermitNumber ?? ""), x])).values()];
  const rows = one.map(mapLittleRockPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of one) { const k = `${r.BldUseDesc ?? ""} / ${r.WorkClassMapped ?? ""} / ${r.PermitStatus ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] little rock kinds (of ${one.length} permits, ${all.length} rows): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows, fetched: one.length };
}

/** Fort Worth: commercial building permits of the minimum value or more filed in the lookback window. Logs the kinds and statuses it saw. The layer's row id is CAPID, so rows are paged in that order. */
async function readFortWorth(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<FortWorthPermitRow>("Fort Worth", "https://mapit.fortworthtexas.gov/ags/rest/services/CIVIC/Permits/MapServer/0", `Permit_Type = 'Commercial Building Permit' AND File_Date >= DATE '${since}' AND JobValue >= ${PRIVATE_LEAD_MIN_VALUE}`, FORT_WORTH_FIELDS, "CAPID");
  const rows = all.map(mapFortWorthPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.Permit_SubType ?? ""} / ${r.Current_Status ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] fort worth kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Los Angeles County: commercial and multifamily building cases of the minimum value or more applied for in the lookback window, one row per case number. Logs the kinds and statuses it saw. */
async function readLaCounty(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<LaCountyPermitRow>("LA County", "https://services.arcgis.com/RmCCgQtiZLDCtblq/arcgis/rest/services/EPIC-LA_Case_History_view/FeatureServer/0", `(CASENAME LIKE '%Building Commercial' OR CASENAME LIKE '%Building Multifamily') AND APPLY_DATE >= DATE '${since}' AND PERMIT_VALUATION >= ${PRIVATE_LEAD_MIN_VALUE}`, LA_COUNTY_FIELDS);
  const rows = all.map(mapLaCountyPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.CASENAME ?? ""} / ${r.WORKCLASS_NAME ?? ""} / ${r.STATUS ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] la county kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Seattle: commercial, multifamily, industrial and institutional building permits applied for or issued in the lookback window. */
async function readSeattle(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`(applieddate >= '${since}T00:00:00' OR issueddate >= '${since}T00:00:00') AND permittypemapped = 'Building' AND permitclass in ('Commercial','Multifamily','Industrial','Institutional') AND estprojectcost >= ${PRIVATE_LEAD_MIN_VALUE}`);
  const all = await readSocrata<SeattlePermitRow>("Seattle", "https://data.seattle.gov/resource/76t5-zqzr.json", `$select=${SEATTLE_FIELDS}&$where=${where}`, "permitnum");
  const rows = all.map(mapSeattlePermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Austin, Texas: commercial-class building permits issued in the lookback window. Cost is checked after reading. */
async function readAustin(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`issue_date >= '${since}T00:00:00' AND permittype = 'BP' AND permit_class_mapped = 'Commercial'`);
  const all = await readSocrata<AustinPermitRow>("Austin", "https://data.austintexas.gov/resource/3syk-w9eu.json", `$select=${AUSTIN_FIELDS}&$where=${where}`, "permit_number");
  const rows = all.map(mapAustinPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Dallas, Texas: commercial and apartment building permits. The issued date is text, so this year's and last year's rows are read and narrowed to the lookback window afterwards. */
async function readDallas(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const yy = new Date().getUTCFullYear() % 100;
  const where = encodeURIComponent(`(issued_date like '%/${yy}' OR issued_date like '%/${yy - 1}') AND (permit_type like 'Commercial New Construction%' OR permit_type like 'Commercial Alteration Addition%' OR permit_type like 'Building (BU) Commercial%' OR permit_type like 'Building (BU) Multi Family%')`);
  const all = await readSocrata<DallasPermitRow>("Dallas", "https://www.dallasopendata.com/resource/e7gq-4sah.json", `$select=${DALLAS_FIELDS}&$where=${where}`, "permit_number");
  const rows = all.map((r) => mapDallasPermit(r, since)).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/**
 * Houston, Texas: the Houston Permitting Center's weekly Permit Activity Reports. The page lists one
 * spreadsheet a week; the ones posted since the month the lookback window starts are read, a second
 * apart, and a week that fails to open is skipped and named, not fatal.
 */
async function readHouston(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const page = await fetch("https://www.houstonpermittingcenter.org/sold-permits-search", { headers: { "User-Agent": UA } });
  if (!page.ok) throw new Error(`Houston answered ${page.status}`);
  const links = houstonReportLinks(await page.text(), since.slice(0, 7));
  if (links.length === 0) throw new Error("Houston: no weekly report links found on the page");
  const rows: PrivateLead[] = [];
  const dropped: string[] = [];
  let fetched = 0;
  for (const link of links) {
    try {
      const r = await fetch(link, { headers: { "User-Agent": UA } });
      if (!r.ok) throw new Error(`answered ${r.status}`);
      const sheet = xlsxRows(Buffer.from(await r.arrayBuffer()));
      const head = sheet.findIndex((c) => /zip/i.test(c[0] ?? "") && c.some((x) => /permit date/i.test(x)));
      if (head < 0) throw new Error("no header row");
      for (const c of sheet.slice(head + 1)) {
        fetched++;
        const lead = mapHoustonReportRow({ zip: c[0], date: c[1], type: c[2], project: c[3], address: c[4], comments: c[5] }, since);
        if (lead) rows.push(lead);
      }
    } catch (e) {
      dropped.push(`${decodeURIComponent(link.split("/").pop() ?? link)}: ${e instanceof Error ? e.message : String(e)}`);
    }
    await new Promise((res) => setTimeout(res, 1000));
  }
  if (dropped.length === links.length) throw new Error(`Houston: none of ${links.length} weekly reports opened (${dropped[0]})`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched, dropped };
}

/** Chicago: new construction and renovation permits of the minimum cost or more, issued in the lookback window. */
async function readChicago(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`issue_date >= '${since}T00:00:00' AND reported_cost >= ${PRIVATE_LEAD_MIN_VALUE} AND (permit_type = 'PERMIT - NEW CONSTRUCTION' OR permit_type = 'PERMIT - RENOVATION/ALTERATION')`);
  const all = await readSocrata<ChicagoPermitRow>("Chicago", "https://data.cityofchicago.org/resource/ydr8-5enu.json", `$where=${where}`, "permit_");
  const rows = all.map(mapChicagoPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Durham, NC: non-residential permits from the "All Building Permits" layer; the street address is looked up in the "Active Building Permits" layer, and a failure there costs only the addresses. */
async function readDurham(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const base = "https://services2.arcgis.com/G5vR3cOjh6g2Ed8E/arcgis/rest/services";
  const all = await readLayer<DurhamPermitRow>("Durham", `${base}/Inspections/FeatureServer/12`, `TYPE = 'NON_RESI' AND ISSUE_DATE >= DATE '${since}' AND BLD_Cost >= ${PRIVATE_LEAD_MIN_VALUE}`, DURHAM_FIELDS);
  const addresses = new Map<string, string>();
  const dropped: string[] = [];
  try {
    const active = await readLayer<{ Permit_ID?: string | null; SiteAdd?: string | null }>("Durham addresses", `${base}/Permits/FeatureServer/13`, "SiteAdd IS NOT NULL", "Permit_ID,SiteAdd");
    for (const a of active) if (a.Permit_ID && a.SiteAdd) addresses.set(String(a.Permit_ID).trim(), String(a.SiteAdd).trim());
  } catch (e) {
    dropped.push(`addresses: ${e instanceof Error ? e.message : String(e)}`);
  }
  const rows = all.map((r) => mapDurhamPermit(r, addresses)).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length, dropped };
}

// Maine's DEP land applications table (2026-12-21 retry): the page arrives with an empty table and fills
// it in the browser, and no separate data address could be found, so it is not read here. The row
// reader stays in private-leads.ts for the day a data address turns up; Maine stays a hand read.

/** Chattanooga: the city's daily "All Permits" file (about 80 MB), read whole; commercial building permits applied for or issued in the lookback window. */
async function readChattanooga(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const r = await fetch("https://www.arcgis.com/sharing/rest/content/items/9937e99e93de467eae5f592061c2672c/data", { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(180_000) });
  if (!r.ok) throw new Error(`Chattanooga answered ${r.status}`);
  const { splitCsvRows } = await import("~/lib/subcontracts/gsa-directory");
  const table = splitCsvRows(await r.text());
  const head = (table[0] ?? []).map(chattKey);
  const rows: PrivateLead[] = [];
  for (let i = 1; i < table.length; i++) {
    const rec: Record<string, string> = {};
    for (let c = 0; c < head.length; c++) rec[head[c]] = table[i][c] ?? "";
    const lead = mapChattanoogaPermit(rec, since);
    if (lead) rows.push(lead);
  }
  const kept = [...new Map(rows.map((x) => [x.ref, x])).values()];
  if (kept.length === 0) {
    // The shape of the file, so the rule can be fitted to it: the column names, and the kind, class, cost and date columns of the last rows.
    console.log(`[private-leads] chattanooga columns: ${head.slice(0, 80).join(",")}`);
    const col = (n: string) => head.indexOf(n);
    const dates = table.slice(1).map((row) => (row[col("applieddate")] ?? "").slice(0, 10)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    const recent = table.slice(1).filter((row) => (row[col("applieddate")] ?? "").slice(0, 10) >= since);
    console.log(`[private-leads] chattanooga newest applied date: ${dates[dates.length - 1] ?? "none"}; rows applied since ${since}: ${recent.length}; of those commercial building: ${recent.filter((row) => /commercial building/i.test(row[col("permitclass")] ?? "")).length}; with a cost: ${recent.filter((row) => /\d/.test(`${row[col("estprojectcost")] ?? ""}${row[col("estprojectcostdec")] ?? ""}`)).length}`);
    const show = head.map((h, c) => (/type|class|cost|status|work/.test(h) ? c : -1)).filter((c) => c >= 0).slice(0, 14);
    for (const row of recent.filter((r2) => /commercial building/i.test(r2[col("permitclass")] ?? "")).slice(0, 4)) console.log(`[private-leads] chattanooga sample: ${show.map((c) => `${head[c]}=${(row[c] ?? "").slice(0, 40)}`).join(" | ")}`);
  }
  return { rows: kept, fetched: Math.max(0, table.length - 1) };
}

/** Minneapolis: commercial building permits of the minimum value or more, issued in the lookback window. One permit can sit on two parcels; it is kept once. */
async function readMinneapolis(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `permitType = 'Commercial' AND permit_Value >= ${PRIVATE_LEAD_MIN_VALUE} AND issueDate >= DATE '${since}'`;
  const all = await readLayer<MinneapolisPermitRow>("Minneapolis", "https://services.arcgis.com/afSMGVsC7QlRK1kZ/arcgis/rest/services/CCS_Permits/FeatureServer/0", where, MINNEAPOLIS_FIELDS);
  const rows = [...new Map(all.map(mapMinneapolisPermit).filter((x): x is PrivateLead => x != null).map((x) => [x.ref, x])).values()];
  return { rows, fetched: all.length };
}
/** Kansas City, Missouri: commercial building permits issued in the lookback window (the file carries no valuation). Logs the kinds it saw when it keeps few. */
async function readKansasCity(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readSocrata<KansasCityPermitRow>("Kansas City", "https://data.kcmo.org/resource/w8jz-wjgn.json", `$where=${encodeURIComponent(`issue_date >= '${since}T00:00:00' AND permit_type = 'CPPU - Building (Commercial)'`)}`, "permit_number");
  const rows = [...new Map(all.map(mapKansasCityPermit).filter((x): x is PrivateLead => x != null).map((x) => [x.ref, x])).values()];
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.permit_type ?? ""} / ${r.work_class ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] kansas city kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows, fetched: all.length };
}

/** Phoenix: planning applications created in the lookback window (the early plans). Logs the kinds it saw when it keeps nothing. */
async function readPhoenixPlans(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<PhoenixAppRow>("Phoenix plans", "https://maps.phoenix.gov/pds/rest/services/ShapePHX/ShapePHX_Application_Points/MapServer/0", `CREATED_DATE >= DATE '${since}'`, PHOENIX_PLANS_FIELDS);
  const rows = [...new Map(all.map(mapPhoenixApp).filter((x): x is PrivateLead => x != null).map((x) => [x.ref, x])).values()];
  const kept = new Set(rows.map((x) => x.ref));
  // Applications stored under the first, wider rule are taken out again.
  return { rows, fetched: all.length, dropped: all.map((r) => String(r.ID ?? "").trim()).filter((ref) => ref && !kept.has(ref)) };
}
/** Mesa, Arizona: commercial permits issued in the lookback window. */
async function readMesa(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readSocrata<MesaPermitRow>("Mesa", "https://data.mesaaz.gov/resource/m2kk-w2hz.json", `$where=${encodeURIComponent(`permit_type='COM' AND issued_date >= '${since}T00:00:00'`)}`, "permit_number");
  const rows = [...new Map(all.map(mapMesaPermit).filter((x): x is PrivateLead => x != null).map((x) => [x.ref, x])).values()];
  if (rows.length === 0 && all.length) console.log(`[private-leads] mesa columns: ${Object.keys(all[0] as object).join(",")}; kinds of work: ${[...new Set(all.map((r) => r.type_of_work ?? ""))].slice(0, 30).join(" | ")}`);
  return { rows, fetched: all.length };
}
/** Tempe, Arizona: permits of the minimum cost or more issued in the lookback window. */
async function readTempe(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<TempePermitRow>("Tempe", "https://services.arcgis.com/lQySeXwbBg53XWDi/arcgis/rest/services/building_permits/FeatureServer/0", `IssuedDateDtm >= DATE '${since}' AND EstProjectCost >= ${PRIVATE_LEAD_MIN_VALUE}`, TEMPE_FIELDS);
  const rows = [...new Map(all.map(mapTempePermit).filter((x): x is PrivateLead => x != null).map((x) => [x.ref, x])).values()];
  const kept = new Set(rows.map((x) => x.ref));
  console.log(`[private-leads] tempe: ${all.filter((r) => String(r.ContractorCompanyName ?? "").trim()).length} of ${all.length} rows carry a contractor company; e.g. ${all.map((r) => String(r.ContractorCompanyName ?? "").trim()).filter(Boolean).slice(0, 3).join(" | ")}`);
  return { rows, fetched: all.length, dropped: all.map((r) => String(r.PermitNum ?? "").trim()).filter((ref) => ref && !kept.has(ref)) };
}

/** Gwinnett County, Georgia: the weekly "building permits issued" PDFs inside the lookback window, five seconds apart (the county's robots file asks for that). */
async function readGwinnett(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const idx = await fetch(GWINNETT_INDEX, { headers: { "User-Agent": UA } });
  if (!idx.ok) throw new Error(`Gwinnett answered ${idx.status}`);
  const html = await idx.text();
  const links = gwinnettReportLinks(html).slice(0, Math.ceil(LOOKBACK_DAYS / 7) + 1);
  if (!links.length) console.log(`[private-leads] gwinnett: no report links in a page of ${html.length} characters (${(html.match(/building-permits/gi) ?? []).length} mentions of building-permits)`);
  const { extractText, getDocumentProxy } = await import("unpdf");
  const byRef = new Map<string, PrivateLead>();
  let pagesRead = 0, commercial = 0, shown = 0;
  for (const path of links) {
    await new Promise((res) => setTimeout(res, 5000));
    const f = await fetch(`${GWINNETT_SITE}${path}`, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(120_000) });
    if (!f.ok) { console.log(`[private-leads] gwinnett: ${path} answered ${f.status}; skipped`); continue; }
    if (!/pdf/i.test(f.headers.get("content-type") ?? "")) { console.log(`[private-leads] gwinnett: ${path} is ${f.headers.get("content-type")}; skipped`); continue; }
    const pdf = await getDocumentProxy(new Uint8Array(await f.arrayBuffer()));
    const { text } = await extractText(pdf, { mergePages: true });
    const body = Array.isArray(text) ? text.join("\n") : text;
    const printed = /PRINTED ON:\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(body)?.[1] ?? null;
    const pages = gwinnettPages(body);
    pagesRead += pages.length;
    for (const page of pages) {
      if (!/^COMBLD/.test(gwinnettCase(page))) continue;
      commercial++;
      // Two commercial pages as the PDF stores them, long numbers masked, while the rule is fitted to the layout.
      if (shown < 2 && /\$\s?[\d,]{7,}/.test(page)) { shown++; console.log(`[private-leads] gwinnett sample: ${page.slice(0, 900).replace(/\d{7,}/g, "#").replace(/\(\d{3}\)\s?\d{3}-\d{4}/g, "#").replace(/\s*\n\s*/g, " / ")}`); }
      const lead = mapGwinnettPage(page, printed ? `${printed.split("/")[2]}-${printed.split("/")[0].padStart(2, "0")}-${printed.split("/")[1].padStart(2, "0")}` : null);
      if (lead) byRef.set(lead.ref, lead);
    }
  }
  console.log(`[private-leads] gwinnett: ${links.length} weekly reports, ${pagesRead} permit pages, ${commercial} commercial (COMBLD), ${byRef.size} kept`);
  return { rows: [...byRef.values()], fetched: commercial };
}

/** Denver: commercial construction permits of the minimum valuation or more, issued in the lookback window. */
async function readDenver(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `DATE_ISSUED >= DATE '${since}' AND VALUATION >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<DenverPermitRow>("Denver", "https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/ArcGIS/rest/services/ODC_DEV_COMMERCIALCONSTPERMIT_P/FeatureServer/317", where, DENVER_FIELDS);
  const rows = all.map(mapDenverPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Tallahassee and Leon County: commercial building permits applied for in the lookback window on the active-permits layer. Logs the kinds it saw. */
async function readTallahassee(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<TallahasseePermitRow>("Tallahassee", "https://intervector.leoncountyfl.gov/intervector/rest/services/MapServices/TLC_OverlayPermitsActive_D_WM/MapServer/0", `PermitTypeDesc LIKE '%Commercial%' AND AppliedDate >= DATE '${since}'`, TALLAHASSEE_FIELDS);
  const rows = all.map(mapTallahasseePermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.PermitTypeDesc ?? ""} / ${r.PermitTypeMapped ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] tallahassee kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}
/** San Jose: active building permits of the minimum value or more issued in the lookback window. Logs the kinds it saw. */
async function readSanJose(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<SanJosePermitRow>("San Jose", "https://geo.sanjoseca.gov/server/rest/services/PLN/PLN_PermitsAndComplaints/MapServer/8", `ISSUEDATE >= DATE '${since}' AND PERMITVALUE >= ${PRIVATE_LEAD_MIN_VALUE}`, SAN_JOSE_FIELDS);
  const rows = all.map(mapSanJosePermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.WORKDESC ?? ""} / ${r.SUBDESC ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] san jose kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}
/** Madison: the city's "Construction Summary" report (all permit types) for the lookback window, opened with the page's own View Report button and read from the report's own CSV export. No account. */
async function readMadison(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const mdy = (d: Date) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
  const first = await fetch(MADISON_REPORT, { headers: { "User-Agent": UA } });
  if (!first.ok) throw new Error(`Madison answered ${first.status}`);
  const page = await first.text();
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const body = new URLSearchParams();
  for (const m of page.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
    const n = /name="([^"]*)"/.exec(m[0])?.[1];
    if (n) body.set(n, (/value="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/&amp;/g, "&").replace(/&#43;|&#x2B;/gi, "+").replace(/&quot;/g, '"'));
  }
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl03$txtValue", mdy(new Date(Date.now() - LOOKBACK_DAYS * 86400000)));
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl05$txtValue", mdy(new Date()));
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl07$ddValue", "ALL");
  body.set("ctl00$MainContent$rvSiteMapping$ctl08$ctl00", "View Report");
  const shown = await fetch(MADISON_REPORT, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body, redirect: "follow" });
  if (!shown.ok) throw new Error(`Madison report answered ${shown.status}`);
  const base = /"ExportUrlBase":"([^"]*)"/.exec(await shown.text())?.[1];
  if (!base) throw new Error("Madison's report page gave no export address");
  const file = await fetch(new URL(`${base.replace(/\\u0026/g, "&").replace(/\\\//g, "/")}CSV`, MADISON_REPORT).toString(), { headers: { "User-Agent": UA, ...(cookie ? { Cookie: cookie } : {}) } });
  if (!file.ok) throw new Error(`Madison export answered ${file.status}`);
  const rows: PrivateLead[] = [];
  let fetched = 0;
  const reader = csvRowReader((rec) => {
    if (!/^BLD[A-Z]+-\d{4}-\d+$/.test((rec["b1_alt_id"] ?? rec["\ufeffb1_alt_id"] ?? rec["permitnumber"] ?? "").trim())) return;
    fetched++;
    const lead = mapMadisonPermit(rec);
    if (lead) rows.push(lead);
  });
  reader.push((await file.text()).replace(/^\uFEFF/, ""));
  reader.end();
  if (fetched === 0) throw new Error("Madison sent no permits in the window");
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched };
}
/** Fargo: the city's two open reports (commercial plans in review, permits issued in the last 90 days), opened the way the page's own View button does, with no account. */
async function readFargo(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const first = await fetch(FARGO_PAGE, { headers: { "User-Agent": UA } });
  if (!first.ok) throw new Error(`Fargo answered ${first.status}`);
  const page = await first.text();
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const hidden = [...page.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)].map((m) => [/name="([^"]*)"/.exec(m[0])?.[1] ?? "", (/value="([^"]*)"/.exec(m[0])?.[1] ?? "").replace(/&amp;/g, "&").replace(/&#43;|&#x2B;/gi, "+")] as const).filter(([n]) => n);
  const open = async (button: string): Promise<string[][]> => {
    const body = new URLSearchParams();
    for (const [n, v] of hidden) body.set(n, v);
    body.set(button, "View");
    const r = await fetch(FARGO_PAGE, { method: "POST", headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", ...(cookie ? { Cookie: cookie } : {}) }, body, redirect: "follow" });
    if (!r.ok) throw new Error(`Fargo report answered ${r.status}`);
    return fargoRows(await r.text()).slice(1);
  };
  const plans = (await open(FARGO_PLANS_BUTTON)).filter((c) => (fargoDay(c[2]) ?? "") >= since);
  const permits = (await open(FARGO_PERMITS_BUTTON)).filter((c) => (fargoDay(c[4]) ?? "") >= since);
  if (plans.length + permits.length === 0) throw new Error("Fargo sent no plans or permits in the window");
  const rows = [...plans.map(mapFargoPlan), ...permits.map(mapFargoPermit)].filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: plans.length + permits.length };
}
/** Sioux Falls: commercial building permits of the minimum value or more issued in the lookback window. */
async function readSiouxFalls(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<SiouxFallsPermitRow>("Sioux Falls", "https://gis.siouxfalls.gov/arcgis/rest/services/Data/Community/MapServer/3", `PERMITTYPE = 'Commercial Building' AND ISSUEDATE >= DATE '${since}' AND VALUATION >= ${PRIVATE_LEAD_MIN_VALUE}`, SIOUX_FALLS_FIELDS);
  const rows = all.map(mapSiouxFallsPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}
/** Greenville, South Carolina: commercial building permits of the minimum value or more applied for in the lookback window (the applied date is a yyyymmdd number). Logs the kinds it saw. */
async function readGreenville(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
  const all = await readLayer<GreenvillePermitRow>("Greenville", "https://citygis.greenvillesc.gov/arcgis/rest/services/InfoHUB/BuildingPermits_PriorTwoYears/MapServer/0", `PERMIT_TYPE = 'BLDC' AND APPLICDATE >= ${since} AND PERMIT_VALUATION >= ${PRIVATE_LEAD_MIN_VALUE}`, GREENVILLE_FIELDS);
  const rows = all.map(mapGreenvillePermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.APPLIC_DESCRIPTION ?? ""} / ${r.BP_STATUS ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] greenville kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}
/** Tucson: commercial building permits of the minimum value or more issued in the lookback window. */
async function readTucson(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<TucsonPermitRow>("Tucson", "https://gis.tucsonaz.gov/arcgis/rest/services/PublicMaps/PermitsCode/MapServer/81", `ISSUEDATE >= DATE '${since}' AND VALUE >= ${PRIVATE_LEAD_MIN_VALUE}`, TUCSON_FIELDS);
  const rows = all.map(mapTucsonPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}
/** Henderson, Nevada: commercial building cases applied for in the lookback window (the layer carries no valuation). Logs the work classes it saw. */
async function readHenderson(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const all = await readLayer<HendersonPermitRow>("Henderson", "https://maps.cityofhenderson.com/arcgis/rest/services/public/OpenDevPermits/MapServer/2", `CASENUMBER LIKE 'BCOM%' AND APPLICATIONDATE >= DATE '${since}'`, HENDERSON_FIELDS);
  const rows = all.map(mapHendersonPermit).filter((x): x is PrivateLead => x != null);
  const kinds = new Map<string, number>();
  for (const r of all) { const k = `${r.WORKCLASS ?? ""} / ${r.STATUS ?? ""}`; kinds.set(k, (kinds.get(k) ?? 0) + 1); }
  console.log(`[private-leads] henderson kinds (of ${all.length}): ${[...kinds.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${k} x${n}`).join(" | ")}`);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Atlanta: commercial and multi-family permits of the minimum value or more, opened in the lookback window. */
async function readAtlanta(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `Use_ IN ('Commercial','Multi Family') AND JOB_VALUE >= ${PRIVATE_LEAD_MIN_VALUE} AND Opend >= DATE '${since}'`;
  const all = await readLayer<AtlantaPermitRow>("Atlanta", "https://services5.arcgis.com/5RxyIIJ9boPdptdo/ArcGIS/rest/services/building_permit_featureLayer/FeatureServer/0", where, ATLANTA_FIELDS, "ObjectId2");
  const rows = all.map(mapAtlantaPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Detroit: commercial and multi-family (BLD) permits of the minimum cost or more, issued in the lookback window. */
async function readDetroit(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `record_id LIKE 'BLD%' AND issued_date >= DATE '${since}' AND amt_estimated_contractor_cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<DetroitPermitRow>("Detroit", "https://services2.arcgis.com/qvkbeam7Wirps6zC/arcgis/rest/services/bseed_building_permits/FeatureServer/0", where, DETROIT_FIELDS, "ObjectId");
  const rows = all.map(mapDetroitPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Cincinnati, Ohio: commercial-code (OBC) building permits applied for or issued in the lookback window. The cost column is text (asking for a number answered 400), so cost is checked after reading. */
async function readCincinnati(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`(applieddate >= '${since}T00:00:00' OR issueddate >= '${since}T00:00:00') AND permitclass = 'OBC' AND permittypemapped = 'Building'`);
  const all = await readSocrata<CincinnatiPermitRow>("Cincinnati", "https://data.cincinnati-oh.gov/resource/uhjb-xac9.json", `$select=${CINCINNATI_FIELDS}&$where=${where}`, "permitnum");
  const rows = all.map(mapCincinnatiPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** San Francisco: building permits filed in the lookback window, one row per permit, houses left out. The cost columns are text, so cost is checked after reading. */
async function readSanFrancisco(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = encodeURIComponent(`filed_date >= '${since}T00:00:00' AND primary_address_flag = 'Y' AND proposed_use not in ('1 family dwelling','2 family dwelling')`);
  const all = await readSocrata<SfPermitRow>("San Francisco", "https://data.sfgov.org/resource/i98e-djp9.json", `$select=${SF_FIELDS}&$where=${where}`, "permit_number");
  const rows = all.map(mapSfPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Los Angeles: commercial and apartment building permits issued in the lookback window. The valuation column is text, so cost is checked after reading. */
async function readLosAngeles(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const types = LA_TYPES.map((t) => `'${t}'`).join(",");
  const where = encodeURIComponent(`issue_date >= '${since}T00:00:00' AND permit_sub_type in ('Commercial','Apartment') AND permit_type in (${types})`);
  const all = await readSocrata<LaPermitRow>("Los Angeles", "https://data.lacity.org/resource/pi9x-tg5x.json", `$select=${LA_FIELDS}&$where=${where}`, "permit_nbr");
  const rows = all.map(mapLaPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** San Diego: the city's daily "created approvals" file for each year the lookback window touches, read row by row. */
async function readSanDiego(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const sinceDate = new Date(Date.now() - LOOKBACK_DAYS * 86400000);
  const since = sinceDate.toISOString().slice(0, 10);
  const years = [...new Set([sinceDate.getUTCFullYear(), new Date().getUTCFullYear()])];
  const byRef = new Map<string, PrivateLead>();
  let fetched = 0;
  for (const year of years) {
    const r = await fetch(`https://seshat.datasd.org/development_permits/approvals_created_${year}_datasd.csv`, { headers: { "User-Agent": UA }, redirect: "follow" });
    // A new year's file may not exist for the first days of January.
    if (r.status === 404 && year !== years[0]) continue;
    if (!r.ok || !r.body) throw new Error(`San Diego answered ${r.status}`);
    const reader = csvRowReader((rec) => {
      fetched++;
      if ((sanDiegoCreated(rec) ?? "") < since) return;
      const lead = mapSanDiegoApproval(rec);
      if (lead) byRef.set(lead.ref, lead);
    });
    const decoder = new TextDecoder();
    const stream = r.body.getReader();
    for (;;) {
      const { done, value } = await stream.read();
      if (done) break;
      reader.push(decoder.decode(value, { stream: true }));
    }
    reader.push(decoder.decode());
    reader.end();
  }
  if (fetched === 0) throw new Error("San Diego sent a file with no rows");
  return { rows: [...byRef.values()], fetched };
}

/** Portland, Oregon: commercial building permits created in the lookback window. */
async function readPortlandOr(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `PERMIT = 'Commercial Building Permit' AND CREATEDATE >= DATE '${since}'`;
  const all = await readLayer<PortlandPermitRow>("Portland OR", "https://www.portlandmaps.com/arcgis/rest/services/Public/BDS_Permit/FeatureServer/22", where, PORTLAND_OR_FIELDS);
  const rows = all.map(mapPortlandOrPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Sacramento: commercial permits issued in the lookback window. The issue date is text, so the window is applied after reading. */
async function readSacramento(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `Type = 'Commercial' AND Valuation >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<SacramentoPermitRow>("Sacramento", "https://services5.arcgis.com/54falWtcpty3V47Z/arcgis/rest/services/BldgPermitIssued_CurrentYear/FeatureServer/0", where, SACRAMENTO_FIELDS);
  const rows = all.map(mapSacramentoPermit).filter((x): x is PrivateLead => x != null && (x.issuedAt ?? "") >= since);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Nashville: commercial building permits issued in the lookback window. */
async function readNashville(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `Permit_Type_Description LIKE 'Building Commercial%' AND Date_Issued >= DATE '${since}' AND Const_Cost >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<NashvillePermitRow>("Nashville", "https://services2.arcgis.com/HdTo6HJqh92wn4D8/arcgis/rest/services/Building_Permits_Issued_2/FeatureServer/0", where, NASHVILLE_FIELDS);
  const rows = all.map(mapNashvillePermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Louisville Metro: active commercial construction permits issued in the lookback window. */
async function readLouisville(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `PERMIT_TYPE LIKE 'Commercial%' AND ISSUE_DATE >= DATE '${since}' AND PROJECT_COSTS >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<LouisvillePermitRow>("Louisville", "https://services1.arcgis.com/79kfd2K6fskCAkyg/arcgis/rest/services/active_construction_permits/FeatureServer/0", where, LOUISVILLE_FIELDS);
  const rows = all.map(mapLouisvillePermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Columbus, Ohio: commercial building permits issued in the lookback window. */
async function readColumbus(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `B1_PER_GROUP = 'Building' AND B1_PER_TYPE = 'Commercial' AND ISSUED_DT >= DATE '${since}' AND G3_VALUE_TTL >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<ColumbusPermitRow>("Columbus", "https://maps2.columbus.gov/arcgis/rest/services/Schemas/BuildingZoning/MapServer/5", where, COLUMBUS_FIELDS);
  const rows = all.map(mapColumbusPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/** Cleveland, Ohio: commercial building permits issued in the lookback window. */
async function readCleveland(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `(PERMIT_SUBTYPE = 'Commercial' OR PERMIT_CATEGORY = 'Commercial Building') AND ISSUE_DATE >= DATE '${since}' AND JOB_VALUE >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<ClevelandPermitRow>("Cleveland", "https://services3.arcgis.com/dty2kHktVXHrqO8i/arcgis/rest/services/Building_Permits/FeatureServer/0", where, CLEVELAND_FIELDS);
  const rows = all.map(mapClevelandPermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

/**
 * Knoxville, Tennessee: non-residential permits from Knoxville-Knox County Planning's layer (city,
 * county and Farragut). The layer runs about three months behind, so it is read over 240 days.
 */
async function readKnoxville(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - 240 * 86400000).toISOString().slice(0, 10);
  const where = `RESNONRES = 'Non-Res' AND DATEISSUED >= DATE '${since}' AND PERMITVALUE >= ${PRIVATE_LEAD_MIN_VALUE}`;
  const all = await readLayer<KnoxvillePermitRow>("Knoxville", "https://services1.arcgis.com/QWaOgwdmpqI9HUzf/arcgis/rest/services/BuildingPermits_KNO/FeatureServer/0", where, KNOXVILLE_FIELDS);
  const rows = all.map(mapKnoxvillePermit).filter((x): x is PrivateLead => x != null);
  return { rows: [...new Map(rows.map((x) => [x.ref, x])).values()], fetched: all.length };
}

const HARTFORD_FEED = "https://utility.arcgis.com/usrsvcs/servers/d595ae995fb049d3ac54919ebf24b1ac/rest/services/HartfordOpenDataTables/FeatureServer/0";
/**
 * Hartford, Connecticut: permits of the minimum value or more, issued in the lookback window or not
 * issued yet. The opened date arrives as text, so applications are narrowed to the window here.
 */
async function readHartford(): Promise<{ rows: PrivateLead[]; fetched: number; dropped?: string[] }> {
  const since = new Date(Date.now() - LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const where = `Total_Construction_Cost >= ${PRIVATE_LEAD_MIN_VALUE} AND (DateIssued >= DATE '${since}' OR DateIssued IS NULL)`;
  const all = await readLayer<HartfordPermitRow>("Hartford", HARTFORD_FEED, where, HARTFORD_FIELDS);
  const rows = all.map(mapHartfordPermit).filter((x): x is PrivateLead => x != null && ((x.issuedAt ?? "") >= since || (x.appliedAt ?? "") >= since));
  const byRef = new Map(rows.map((x) => [x.ref, x]));
  return { rows: [...byRef.values()], fetched: all.length };
}

async function main() {
  await ensurePrivateLeadsTable();
  const scheduled = process.env.PRIVATE_SCHEDULED === "1";
  const day = new Date().getUTCDay();
  const now = Date.now();
  const expanded = [...DAILY_PRIVATE_SOURCES, ...THREE_DAY_PRIVATE_SOURCES];
  const previous = (await sql()`SELECT p.source, p.errors, p.at FROM unnest(${expanded}::text[]) AS s(source) CROSS JOIN LATERAL (SELECT source, errors::text AS errors, EXTRACT(EPOCH FROM created_at) * 1000 AS at FROM sync_logs WHERE source = s.source ORDER BY created_at DESC LIMIT 2) p ORDER BY p.at DESC`) as { source: string; errors: string | null; at: number | string }[];
  const due = (source: string) => {
    if (!privateReadDue(source, day, scheduled)) return false;
    const recent = previous.filter((r) => r.source === source).map((r) => ({ errors: r.errors, at: Number(r.at) }));
    if (privateRefusalHold(recent, now)) { console.log(`${source}: access refused; cooldown/hold, not read`); return false; }
    return true;
  };
  if (due(NORFOLK_SOURCE)) {
    let fetched = 0;
    let added = 0;
    let errors = 0;
    try {
      const n = await readNorfolk();
      fetched = n.fetched;
      const r = await upsertPrivateLeads(n.rows);
      added = r.added;
      console.log(`norfolk: ${n.fetched} permits of $${PRIVATE_LEAD_MIN_VALUE}+ applied for in ${LOOKBACK_DAYS} days; ${n.rows.length} kept (not residential); ${r.added} new, ${r.changed} changed status`);
      console.log(`norfolk use classes: ${Object.entries(n.classes).map(([k, v]) => `${k}=${v}`).join("; ")}`);
    } catch (e) {
      errors = privateRefusal(e);
      console.warn(`  ! norfolk not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${NORFOLK_SOURCE}, ${fetched}, ${added}, ${errors}, NOW())`;
  }

  if (due(VB_SOURCE)) {
    let vbFetched = 0;
    let vbAdded = 0;
    let vbErrors = 0;
    try {
      const v = await readVirginiaBeach();
      vbFetched = v.fetched;
      const r = await upsertPrivateLeads(v.rows);
      vbAdded = r.added;
      console.log(`virginia beach: ${v.fetched} newest commercial building permits read; ${v.rows.length} applied for in ${LOOKBACK_DAYS} days (${v.undated} had no readable date); ${r.added} new, ${r.changed} changed status`);
    } catch (e) {
      vbErrors = privateRefusal(e);
      console.warn(`  ! virginia beach not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${VB_SOURCE}, ${vbFetched}, ${vbAdded}, ${vbErrors}, NOW())`;
  }
  if (due(CVILLE_SOURCE)) {
    let cvFetched = 0;
    let cvAdded = 0;
    let cvErrors = 0;
    try {
      const c = await readCharlottesville();
      cvFetched = c.fetched;
      const r = await upsertPrivateLeads(c.rows);
      cvAdded = r.added;
      console.log(`charlottesville: ${c.fetched} commercial permits, site plans and planning cases applied for in ${LOOKBACK_DAYS} days; ${c.rows.length} kept (${c.plans} site plans or planning cases); ${r.added} new, ${r.changed} changed status`);
    } catch (e) {
      cvErrors = privateRefusal(e);
      console.warn(`  ! charlottesville not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${CVILLE_SOURCE}, ${cvFetched}, ${cvAdded}, ${cvErrors}, NOW())`;
  }

  if (due(HENRICO_SOURCE)) {
    let heFetched = 0;
    let heAdded = 0;
    let heErrors = 0;
    try {
      const h = await readHenrico();
      heFetched = h.fetched;
      const r = await upsertPrivateLeads(h.rows);
      heAdded = r.added;
      console.log(`henrico: ${h.fetched} permits in the ${h.months} newest monthly sheets; ${h.rows.length} kept (not residential, $${PRIVATE_LEAD_MIN_VALUE}+); ${r.added} new, ${r.changed} changed status; ${h.rows.filter((x) => x.contractor).length} name a contractor`);
    } catch (e) {
      heErrors = privateRefusal(e);
      console.warn(`  ! henrico not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${HENRICO_SOURCE}, ${heFetched}, ${heAdded}, ${heErrors}, NOW())`;
  }

  if (due(DEQ_SOURCE)) {
    let dqFetched = 0;
    let dqAdded = 0;
    let dqErrors = 0;
    try {
      const d = await readDeqStormwater();
      dqFetched = d.fetched;
      const r = await upsertPrivateLeads(d.rows);
      dqAdded = r.added;
      const gone = d.dropped.length ? ((await sql()`DELETE FROM private_leads WHERE source = ${DEQ_SOURCE} AND ref = ANY(${d.dropped}::text[]) RETURNING ref`) as unknown[]).length : 0;
      if (gone) console.log(`deq stormwater: ${gone} stored filings taken out (public work under the current rules)`);
      console.log(`deq stormwater (statewide): ${d.fetched} new permit applications received in ${LOOKBACK_DAYS} days; ${d.rows.length} kept (private operator, not road or pipeline work) across ${d.localities} localities; ${r.added} new, ${r.changed} changed status`);
    } catch (e) {
      dqErrors = privateRefusal(e);
      console.warn(`  ! deq stormwater not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${DEQ_SOURCE}, ${dqFetched}, ${dqAdded}, ${dqErrors}, NOW())`;
  }

  if (due(DC_SOURCE)) {
    let dcFetched = 0;
    let dcAdded = 0;
    let dcErrors = 0;
    try {
      const d = await readDc();
      dcFetched = d.fetched;
      const r = await upsertPrivateLeads(d.rows);
      dcAdded = r.added;
      const dcNamed = d.rows.filter((x) => Boolean(x.owner)).length;
      const dcGone = d.dropped.length ? ((await sql()`DELETE FROM private_leads WHERE source = ${DC_SOURCE} AND ref = ANY(${d.dropped}::text[]) RETURNING ref`) as unknown[]).length : 0;
      if (dcGone) console.log(`washington dc: ${dcGone} stored permits taken out (homes, solar and small revisions under the current rules)`);
      console.log(`washington dc: ${d.fetched} larger construction permits issued in ${LOOKBACK_DAYS} days; ${d.rows.length} kept (outside house zones, not public owners); ${r.added} new, ${r.changed} changed status; ${dcNamed} name the owner`);
    } catch (e) {
      dcErrors = privateRefusal(e);
      console.warn(`  ! washington dc not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${DC_SOURCE}, ${dcFetched}, ${dcAdded}, ${dcErrors}, NOW())`;
  }

  if (due(MOCO_SOURCE)) {
    let moFetched = 0;
    let moAdded = 0;
    let moErrors = 0;
    try {
      const m = await readMontgomery();
      moFetched = m.fetched;
      const r = await upsertPrivateLeads(m.rows);
      moAdded = r.added;
      console.log(`montgomery county md: ${m.fetched} commercial permits added in ${LOOKBACK_DAYS} days; ${m.rows.length} kept ($${PRIVATE_LEAD_MIN_VALUE}+, not solar, signs or public work); ${r.added} new, ${r.changed} changed status`);
    } catch (e) {
      moErrors = privateRefusal(e);
      console.warn(`  ! montgomery county md not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${MOCO_SOURCE}, ${moFetched}, ${moAdded}, ${moErrors}, NOW())`;
  }

  for (const src of [
    { source: BALT_COUNTY_SOURCE, label: "baltimore county md", read: readBaltimoreCounty, what: "commercial permits applied for" },
    { source: BALT_CITY_SOURCE, label: "baltimore city md", read: readBaltimoreCity, what: "commercial building permits issued" },
    { source: RALEIGH_SOURCE, label: "raleigh nc", read: readRaleigh, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+ applied for` },
    { source: CARY_SOURCE, label: "cary nc", read: readCary, what: `permit applications of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: NYC_SOURCE, label: "new york city", read: readNyc, what: "job filings" },
    { source: HARTFORD_SOURCE, label: "hartford ct", read: readHartford, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: CHARLESTON_SOURCE, label: "charleston sc", read: readCharleston, what: "plan review entries" },
    { source: DELAWARE_SOURCE, label: "delaware statewide", read: readDelaware, what: "approved development plans" },
    { source: VA_EARLY_SOURCE, label: "virginia early plans (hand read 12-17)", read: readVaEarly, what: "early-stage projects from the public page" },
    { source: HAND_READ_SOURCE, label: "hand read (me, nh, ri, fl)", read: readHandRead, what: "planning agenda entries typed in" },
    { source: DEKALB_SOURCE, label: "dekalb county ga", read: readDekalb, what: "building applications filed" },
    { source: MIAMI_DADE_SOURCE, label: "miami-dade county fl", read: readMiamiDade, what: "commercial building permits applied for" },
    { source: CHARLOTTE_SOURCE, label: "charlotte nc", read: readCharlotte, what: "commercial land development plans" },
    { source: BOSTON_SOURCE, label: "boston ma", read: readBoston, what: `approved permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: CAMBRIDGE_SOURCE, label: "cambridge ma", read: readCambridge, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: BUFFALO_SOURCE, label: "buffalo ny", read: readBuffalo, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: NASHVILLE_SOURCE, label: "nashville tn", read: readNashville, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: LOUISVILLE_SOURCE, label: "louisville ky", read: readLouisville, what: `active commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: COLUMBUS_SOURCE, label: "columbus oh", read: readColumbus, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: CLEVELAND_SOURCE, label: "cleveland oh", read: readCleveland, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: AUSTIN_SOURCE, label: "austin tx", read: readAustin, what: "commercial building permits issued" },
    { source: DALLAS_SOURCE, label: "dallas tx", read: readDallas, what: "commercial and apartment building permits read; kept ones issued" },
    { source: HOUSTON_SOURCE, label: "houston tx", read: readHouston, what: "rows in the weekly permit reports; kept commercial ones issued" },
    { source: CHICAGO_SOURCE, label: "chicago il", read: readChicago, what: `new construction and renovation permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: DURHAM_SOURCE, label: "durham nc", read: readDurham, what: `non-residential permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: CHATTANOOGA_SOURCE, label: "chattanooga tn", read: readChattanooga, what: "permits in the city's whole file; commercial building permits applied for or issued" },
    { source: MINNEAPOLIS_SOURCE, label: "minneapolis mn", read: readMinneapolis, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: KANSAS_CITY_SOURCE, label: "kansas city mo", read: readKansasCity, what: "commercial building permits issued" },
    { source: TUCSON_SOURCE, label: "tucson az", read: readTucson, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: HENDERSON_SOURCE, label: "henderson nv", read: readHenderson, what: "commercial building cases filed" },
    { source: LITTLE_ROCK_SOURCE, label: "little rock ar", read: readLittleRock, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ applied for` },
    { source: LAS_VEGAS_SOURCE, label: "las vegas nv", read: readLasVegas, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: TALLAHASSEE_SOURCE, label: "tallahassee fl", read: readTallahassee, what: "commercial building permits applied for" },
    { source: SAN_JOSE_SOURCE, label: "san jose ca", read: readSanJose, what: `building permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: MADISON_SOURCE, label: "madison wi", read: readMadison, what: "building permits issued (all kinds)" },
    { source: FARGO_SOURCE, label: "fargo nd", read: readFargo, what: "commercial plans in review and permits issued" },
    { source: SIOUX_FALLS_SOURCE, label: "sioux falls sd", read: readSiouxFalls, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: COLLIN_SOURCE, label: "collin county tx", read: readCollin, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued (Plano, Frisco, McKinney, Allen)` },
    { source: ARLINGTON_SOURCE, label: "arlington tx", read: readArlington, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: PITTSBURGH_SOURCE, label: "pittsburgh pa", read: readPittsburgh, what: "permits issued (all kinds)" },
    { source: BOISE_SOURCE, label: "boise id", read: readBoise, what: "planning projects added to the tracker" },
    { source: TABS_HOUSTON_SOURCE, label: "texas registry houston area", read: readTabs(TABS_HOUSTON_SOURCE), what: "state project pages opened (all of Texas)" },
    { source: TABS_DFW_SOURCE, label: "texas registry dallas-fort worth area", read: readTabs(TABS_DFW_SOURCE), what: "state project pages opened (all of Texas)" },
    { source: TABS_AUSTIN_SOURCE, label: "texas registry austin area", read: readTabs(TABS_AUSTIN_SOURCE), what: "state project pages opened (all of Texas)" },
    { source: TABS_OTHER_SOURCE, label: "texas registry rest of texas", read: readTabs(TABS_OTHER_SOURCE), what: "state project pages opened (all of Texas)" },
    { source: FORT_WORTH_SOURCE, label: "fort worth tx", read: readFortWorth, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ filed` },
    { source: LA_COUNTY_SOURCE, label: "la county ca", read: readLaCounty, what: `commercial and multifamily building cases of $${PRIVATE_LEAD_MIN_VALUE}+ applied for` },
    { source: BATON_ROUGE_SOURCE, label: "baton rouge la", read: readBatonRouge, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: NEW_ORLEANS_SOURCE, label: "new orleans la", read: readNewOrleans, what: `new construction and renovation permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: GREENVILLE_SOURCE, label: "greenville sc", read: readGreenville, what: `commercial building permits of $${PRIVATE_LEAD_MIN_VALUE}+ applied for` },
    { source: PHOENIX_PLANS_SOURCE, label: "phoenix az plans", read: readPhoenixPlans, what: "planning applications created" },
    { source: MESA_SOURCE, label: "mesa az", read: readMesa, what: "commercial permits issued" },
    { source: TEMPE_SOURCE, label: "tempe az", read: readTempe, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: GWINNETT_SOURCE, label: "gwinnett county ga", read: readGwinnett, what: `commercial permits in the county's weekly reports; $${PRIVATE_LEAD_MIN_VALUE}+ kept` },
    { source: DENVER_SOURCE, label: "denver co", read: readDenver, what: `commercial construction permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: ATLANTA_SOURCE, label: "atlanta ga", read: readAtlanta, what: `commercial and multi-family permits of $${PRIVATE_LEAD_MIN_VALUE}+ opened` },
    { source: DETROIT_SOURCE, label: "detroit mi", read: readDetroit, what: `commercial and multi-family permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: CINCINNATI_SOURCE, label: "cincinnati oh", read: readCincinnati, what: "commercial-code building permits" },
    { source: KNOXVILLE_SOURCE, label: "knoxville tn", read: readKnoxville, what: "commercial permits (the county's layer runs about three months behind, so 240 days are read; shown as" },
    { source: SACRAMENTO_SOURCE, label: "sacramento ca", read: readSacramento, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued this year` },
    { source: PORTLAND_OR_SOURCE, label: "portland or", read: readPortlandOr, what: "commercial building permits created" },
    { source: SEATTLE_SOURCE, label: "seattle wa", read: readSeattle, what: `commercial permits of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: SF_SOURCE, label: "san francisco ca", read: readSanFrancisco, what: "permits filed, houses left out" },
    { source: LA_SOURCE, label: "los angeles ca", read: readLosAngeles, what: "commercial and apartment permits issued" },
    { source: SAN_DIEGO_SOURCE, label: "san diego ca", read: readSanDiego, what: "approvals created this year" },
    { source: NJ_SOURCE, label: "new jersey statewide", read: readNewJersey, what: `permits of $${PRIVATE_LEAD_MIN_VALUE}+ issued` },
    { source: MIAMI_SOURCE, label: "miami fl", read: readMiami, what: "permits with plans created" },
    { source: ORLANDO_SOURCE, label: "orlando fl", read: readOrlando, what: `permit applications of $${PRIVATE_LEAD_MIN_VALUE}+` },
    { source: PHILLY_SOURCE, label: "philadelphia pa", read: readPhilly, what: "commercial building permits issued" },
  ]) {
    if (!due(src.source)) continue;
    // Owner 2026-12-23: a paused source is not asked at all until its date. From that date it is tried once;
    // if that first try failed, it stays paused until the owner lifts the pause.
    const pause = SOURCE_PAUSES[src.source];
    if (pause) {
      if (sourcePausedUntil(src.source, Date.now())) {
        console.log(`${src.label}: paused until ${pause.until} (${pause.why}); not read, stored rows kept`);
        continue;
      }
      const firstAfter = (await sql()`SELECT errors::text AS errors FROM sync_logs WHERE source = ${src.source} AND created_at >= ${`${pause.until}T00:00:00-05:00`} ORDER BY created_at ASC LIMIT 1`) as { errors: string | null }[];
      if (firstAfter.length && (firstAfter[0].errors ?? "0").trim() !== "0") {
        console.log(`${src.label}: its one try after the pause failed; paused until the owner says otherwise; stored rows kept`);
        continue;
      }
    }
    let f = 0;
    let a = 0;
    let err = 0;
    try {
      // Owner 2026-12-20 (Cary showed "error" on the board): a site that drops the connection once is
      // asked one more time after a short wait before the run counts it as failed. A refusal (403) is
      // not retried.
      let m: Awaited<ReturnType<typeof src.read>>;
      try {
        m = await src.read();
      } catch (first) {
        if (privateRefusal(first) !== 1 || /\b(?:401|403|429)\b/.test(String(first))) throw first;
        console.log(`${src.label}: first try failed, trying once more in 10 seconds`);
        await new Promise((res) => setTimeout(res, 10_000));
        m = await src.read();
      }
      f = m.fetched;
      const r = await upsertPrivateLeads(m.rows);
      a = r.added;
      const out = m.dropped ?? [];
      const gone = out.length ? ((await sql()`DELETE FROM private_leads WHERE source = ${src.source} AND ref = ANY(${out}::text[]) RETURNING ref`) as unknown[]).length : 0;
      if (gone) console.log(`${src.label}: ${gone} stored permits taken out (one trade's paperwork or amendments under the current rules)`);
      const named = m.rows.filter((x) => Boolean(x.contractor)).length;
      console.log(`${src.label}: ${m.fetched} ${src.what} in ${LOOKBACK_DAYS} days; ${m.rows.length} kept (not houses, small trades or public work); ${r.added} new, ${r.changed} changed status; ${named} name a contractor; ${m.rows.filter((x) => x.designer).length} name an architect or engineer`);
    } catch (e) {
      err = privateRefusal(e);
      console.warn(`  ! ${src.label} not read this run; stored rows kept: ${(e as Error).message}`);
    }
    await sql()`INSERT INTO sync_logs (source, fetched, new, errors, created_at) VALUES (${src.source}, ${f}, ${a}, ${err}, NOW())`;
  }

  // The subscriber map: place addresses that have no map point yet (US Census Bureau public lookup). A failure here never fails the read.
  try {
    const { geocodePending } = await import("~/lib/geocode.server");
    const g = await geocodePending(Number(process.env.GEOCODE_LIMIT) > 0 ? Number(process.env.GEOCODE_LIMIT) : scheduled && day !== 0 ? 300 : 6000);
    const [pins] = (await sql()`SELECT COUNT(*) FILTER (WHERE lat IS NOT NULL)::int AS placed, COUNT(*) FILTER (WHERE geocoded_at IS NULL AND lat IS NULL AND address IS NOT NULL)::int AS waiting FROM private_leads`) as { placed: number; waiting: number }[];
    console.log(`map points: asked about ${g.asked}, placed ${g.placed}, ${g.skipped} had no street address to ask about, ${g.failed} not answered; ${pins.placed} projects now have a point, ${pins.waiting} still waiting`);
  } catch (e) {
    console.warn(`  ! map points not updated this run: ${(e as Error).message}`);
  }

  const [t] = (await sql()`SELECT COUNT(*)::int AS n FROM private_leads`) as { n: number }[];
  console.log(`private_leads now holds ${t.n} rows`);
  const by = (await sql()`SELECT source, COUNT(*)::int AS n FROM private_leads GROUP BY source ORDER BY source`) as { source: string; n: number }[];
  console.log(by.map((b) => `${b.source}=${b.n}`).join("; "));
}

main().then(() => process.exit(0)).catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
