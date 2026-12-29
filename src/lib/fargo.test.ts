import { expect, test } from "bun:test";
import { fargoRows, fargoDay, mapFargoPlan, mapFargoPermit, FARGO_SOURCE } from "./private-leads";

const planRow = `<tr> <td nowrap='nowrap'><a href=https://permits.fargond.gov/PrmtView.aspx?ref=X target="_blank">2612-0543-NEWC</a></td> <td>4845 30 Ave S</td> <td>12/28/26</td> <td>New Building</td> <td>103 unit slab on grade apartment building with 3 stories of wood framing. All work to comply with all applicable requirements of the City of Fargo including the 2024 Fargo Building Code.</td> <td>Pending</td> <td>Pending</td> <td>Pending</td> <td>N/A</td> <td>Pending</td> </tr>`;
const permitRow = (num: string, type: string, co: string, val: string, cls: string) => `<tr> <td nowrap='nowrap'><a href=x>${num}</a></td> <td>${type}</td> <td>01-7640-00100-000</td> <td>1551 45 St S</td> <td>12/24/2026</td> <td>${co}</td> <td>${val}</td> <td>${cls}</td> <td>0</td> </tr>`;

test("Fargo: a plan in review becomes an early-stage record with the city's description (owner 2026-12-28)", () => {
  const p = mapFargoPlan(fargoRows(planRow)[0])!;
  expect([p.source, p.ref, p.kind, p.locality, p.address, p.appliedAt, p.status, p.value]).toEqual([FARGO_SOURCE, "2612-0543-NEWC", "plan", "Fargo, ND", "4845 30 Ave S, Fargo, ND", "2026-12-28", "In review", null]);
  expect(p.title).toBe("New Building · 103 unit slab on grade apartment building with 3 stories of wood framing.");
  expect(mapFargoPlan(fargoRows(planRow.replace("New Building", "Parking Lot"))[0])).toBeNull();
  expect(mapFargoPlan(fargoRows(planRow.replace("New Building", "Temporary Structure/Use"))[0])).toBeNull();
});

test("Fargo: commercial and apartment permits of the minimum value are kept with the builder; houses and trades stay out", () => {
  const p = mapFargoPermit(fargoRows(permitRow("2612-0494-REN", "Remodel / Repair", "Border Construction LLC", "515900", "IRC"))[0])!;
  expect([p.ref, p.kind, p.value, p.issuedAt, p.contractor, p.title, p.address]).toEqual(["2612-0494-REN", "permit", 515900, "2026-12-24", "Border Construction LLC", "Remodel or Repair · commercial", "1551 45 St S, Fargo, ND"]);
  expect(mapFargoPermit(fargoRows(permitRow("2612-0223-REN", "Remodel / Repair", "Tony & Dawn Altobelli", "65000", "IRR"))[0])).toBeNull();
  expect(mapFargoPermit(fargoRows(permitRow("2612-0544-MEC", "Mechanical", "", "0", "IHT"))[0])).toBeNull();
  expect(mapFargoPermit(fargoRows(permitRow("2612-0001-NEWC", "New Building", "Thomsen Homes LLC", "400000", "IND"))[0])).toBeNull();
  expect(mapFargoPermit(fargoRows(permitRow("2612-0002-REN", "Remodel / Repair", "Border Construction LLC", "20000", "IRC"))[0])).toBeNull();
  // A builder that does not read as a company is not stored.
  expect(mapFargoPermit(fargoRows(permitRow("2612-0003-REN", "Remodel / Repair", "Pat Smith", "90000", "IRC"))[0])!.contractor).toBeUndefined();
  expect([fargoDay("12/28/26"), fargoDay("9/5/2026"), fargoDay("")]).toEqual(["2026-12-28", "2026-09-05", null]);
});
