import assert from "node:assert/strict";
import { test } from "node:test";
import { runCouncil } from "../src/council.js";
import { MEMBERS } from "../src/members.js";
import { createMockProvider } from "../src/providers.js";
import { buildJson, buildMarkdown, fileSlug, titleOf } from "../src/report.js";

const project = { title: "Village library", description: "Open a community library in our village.", context: "Volunteers only." };
const demo = () => runCouncil({ project, provider: createMockProvider({ delayMs: [0, 1] }), options: { concurrency: 20 } });

test("the minutes contain the decision, every seat, and no leaked placeholders", async () => {
  const result = await demo();
  const md = buildMarkdown(result);

  assert.match(md, /^# Round Table Resolution: Village library/);
  assert.match(md, /## Decision: (GO|GO WITH CONDITIONS|NO-GO)/);
  assert.match(md, /Demo run/);
  for (const m of MEMBERS) assert.ok(md.includes(`### ${m.emoji} ${m.role}`), m.role);
  assert.equal(md.split("\n").filter((l) => /^\| .* \| (APPROVE|Approve|Reject|Abstain|no ballot|Approve with conditions)/.test(l) || /\| (Approve|Reject|Abstain|no ballot)/.test(l)).length >= 20, true);
  assert.ok(!/undefined|\[object Object\]|NaN/.test(md), "no leaked placeholders");
  assert.match(md, /not real professionals/);
});

test("a stopped session still produces a readable record", async () => {
  const result = await demo();
  const partial = { ...result, aborted: true, tally: null, scribe: null, ballots: {}, dissent: [] };
  const md = buildMarkdown(partial);
  assert.match(md, /Stopped early/);
  assert.ok(!/undefined|\[object Object\]/.test(md));
});

test("pipes and line breaks in model text cannot break the tables", async () => {
  const result = await demo();
  result.scribe.risks = [{ risk: "a | b\nc", mitigation: "x | y", owner: "ias" }];
  const row = buildMarkdown(result)
    .split("\n")
    .find((l) => l.includes("a \\| b c"));
  assert.ok(row, "the risk row is intact");
  assert.equal(row.split(/(?<!\\)\|/).length, 5, "still exactly three cells");
});

test("a failed Scribe is explained in the minutes", async () => {
  const result = await demo();
  result.scribe = { ok: false, error: "model down" };
  assert.match(buildMarkdown(result), /could not write the minutes \(model down\)/);
});

test("titles, file names and the JSON export", async () => {
  const result = await demo();
  assert.equal(titleOf(result), "Village library");
  assert.equal(titleOf({ project: { title: "", description: "  A very\n long description " } }), "A very long description");
  assert.match(fileSlug(result), /^\d{4}-\d{2}-\d{2}-village-library$/);
  assert.match(fileSlug({ startedAt: "2026-11-30T00:00:00Z", project: { title: "गाँव", description: "x" } }), /-x$|-council$/);
  assert.equal(JSON.parse(buildJson(result)).tally.outcome, result.tally.outcome);
});
