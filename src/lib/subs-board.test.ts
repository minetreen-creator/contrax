import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BOARD_ONLY_SOURCES, subWorkDueText, subWorkFromRow, subWorkPublicText, subWorkTradePatterns } from "./subs-board";

const row = {
  id: "77",
  title: "Subcontract: Boiler Room Pump Replacement",
  agency: "Acme Federal Builders",
  description: "Subcontracting work. A company that already holds the contract is looking for a subcontractor, so you send your quote to that company, not to a government agency. Kind of work: Plumbing, Heating, and Air-Conditioning Contractors. Acme Federal Builders needs pump #2 replaced with new valves.",
  location: "Rhode Island",
  category: "HVAC",
  due_date: "2026-12-23T04:59:00.000Z",
};

test("a board card shows the work, the place and the closing day, and never the company", () => {
  const j = subWorkFromRow(row);
  expect(j.id).toBe(77);
  expect(j.title).toBe("Boiler Room Pump Replacement");
  expect(j.trade).toBe("HVAC");
  expect(j.stateCode).toBe("RI");
  expect(j.place).toBe("Rhode Island");
  expect(j.summary).toBe("Kind of work: Plumbing, Heating, and Air-Conditioning Contractors.");
  expect(subWorkPublicText(row.description)).not.toContain("pump #2");
  expect(subWorkPublicText(row.description)).toContain("not to a government agency");
  expect(JSON.stringify(j)).not.toContain("Acme");
  expect(subWorkDueText(j.due)).toBe("Dec 22, 2026");
});

test("an uncategorized listing still gets a label, and a long description is cut", () => {
  const j = subWorkFromRow({ id: 1, title: "Subcontract: Linen Services", category: "Other", description: "x ".repeat(400), location: "Nowhere" });
  expect(j.trade).toBe("Subcontract work");
  expect(j.stateCode).toBeNull();
  expect(j.summary).toBe("");
});

test("trade filters match the listing's category or title", () => {
  expect(subWorkTradePatterns("hvac", "hvac")).toContain("%plumbing%");
  expect(subWorkTradePatterns("construction", "construction")).toEqual(["%construction%"]);
});

test("board-only listings are left out of the bid lists and shown on the board and the homepage", () => {
  const cls = readFileSync(new URL("./source-class.ts", import.meta.url), "utf8");
  expect(cls).toContain("...BOARD_ONLY_SOURCES,");
  expect(BOARD_ONLY_SOURCES).toContain("sba_subnet");
  expect(readFileSync(new URL("../routes/subs-wanted.tsx", import.meta.url), "utf8")).toContain("SUB_WORK_HEADING");
  expect(readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8")).toContain("<HomeSubsWanted");
});
