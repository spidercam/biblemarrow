import assert from "node:assert/strict";
import { json, mergeState, normalizeCode, sanitizeState, statesEqual, validCode } from "../worker/sync.js";

assert.equal(normalizeCode("ab12-cd34 ef56 gh78"), "AB12CD34EF56GH78");
assert.equal(validCode("AB12-CD34-EF56-GH78"), true);
assert.equal(validCode("short"), false);
assert.equal(validCode("A".repeat(33)), false);

const merged = mergeState(
  {
    plan: { "tabletalk-2027|2027-01-01|ot": true, junk: true },
    times: { "tabletalk-2027|2027-01-01|ot": 10 },
  },
  {
    plan: { "tabletalk-2027|2027-01-01|ot": false, "tabletalk-2027|2027-01-01|nt": true },
    times: { "tabletalk-2027|2027-01-01|ot": 20, "tabletalk-2027|2027-01-01|nt": 15 },
  },
);

assert.deepEqual(sanitizeState({ plan: { junk: true } }), { plan: {}, times: {} });
assert.equal(merged.plan["tabletalk-2027|2027-01-01|ot"], false);
assert.equal(merged.plan["tabletalk-2027|2027-01-01|nt"], true);
assert.equal(statesEqual(merged, mergeState(merged, merged)), true);
assert.equal(statesEqual(sanitizeState({}), merged), false);

const res = json(200, merged);
assert.equal(res.headers.get("x-content-type-options"), "nosniff");
assert.equal(res.headers.get("x-frame-options"), "DENY");
assert.equal(res.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
const methodNotAllowed = json(405, { error: "Use POST" }, { allow: "POST" });
assert.equal(methodNotAllowed.status, 405);
assert.equal(methodNotAllowed.headers.get("allow"), "POST");
console.log("plan sync merge ok");
