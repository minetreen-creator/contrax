import { test } from "bun:test";
import assert from "node:assert/strict";
import { auditIntelligence, type AuditInput } from "./project-intelligence-audit";
const records = [
  {source:"one",ref:"private-id-one",locality:"Example locality",title:"New commercial building for Demo Warehouse",kind:"plan",status:"Pending",address:"123 Private Street",owner:"Example Owner",designer:"Example Design",applied:"2026-12-29",value:500000},
  {source:"two",ref:"private-id-two",locality:"Example locality",title:"New commercial building for Demo Warehouse",kind:"permit",status:"Issued",address:"123 Private St",owner:"Example Owner",contractor:"Example Contractor",applied:"2026-12-29",issued:"2026-12-30",value:500000}
];
const o = {trade:"supplier",profile:"early_specification" as const,asOf:"2026-12-31",top:1};
test("compare real legacy picker with proposed and emit aggregate only", () => {
  const s = auditIntelligence({records},o);
  assert.equal(s.legacy.withContractor,1);
  assert.equal(s.proposed.withDesigner,1);
  assert.equal(s.overlap,0);
  assert.equal(s.sameSiteCandidates.highCandidate,1);
  assert.ok(!/Private Street|Example Owner|private-id-one|Demo Warehouse/.test(JSON.stringify(s)));
});
test("reject malformed and duplicate input rather than silently counting it", () => {
  assert.throws(()=>auditIntelligence({records:[records[0],records[0]]},o));
  assert.throws(()=>auditIntelligence({records:[{...records[0],owner:123}]} as unknown as AuditInput,o));
  assert.throws(()=>auditIntelligence({records:[]},{...o,asOf:"bad"}));
  assert.throws(()=>auditIntelligence({records:[]},{...o,trade:"fake"}));
});
