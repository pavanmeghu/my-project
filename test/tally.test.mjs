import assert from "node:assert/strict";
import { test } from "node:test";
import { OUTCOMES, VOTES, mergeSimilar, normalizeStance, normalizeVote, tally } from "../src/tally.js";

// Build 20 ballots from a { approve, conditional, reject, abstain, failed } spec.
function ballots(spec, extra = {}) {
  const list = [];
  const add = (n, vote) => {
    for (let i = 0; i < (n ?? 0); i++) list.push({ memberId: `m${list.length + 1}`, vote, conditions: [], blockers: [], ...extra[vote] });
  };
  add(spec.approve, VOTES.APPROVE);
  add(spec.conditional, VOTES.CONDITIONAL);
  add(spec.reject, VOTES.REJECT);
  add(spec.abstain, VOTES.ABSTAIN);
  add(spec.failed, null);
  return list;
}

test("simple majority needs strictly more than half of the votes cast", () => {
  assert.equal(tally(ballots({ approve: 11, reject: 9 })).outcome, OUTCOMES.GO);
  assert.equal(tally(ballots({ approve: 10, reject: 10 })).outcome, OUTCOMES.NO_GO, "a tie is not a mandate");
});

test("approvals with conditions pass as GO_WITH_CONDITIONS", () => {
  const t = tally(ballots({ approve: 5, conditional: 9, reject: 6 }));
  assert.equal(t.outcome, OUTCOMES.GO_WITH_CONDITIONS);
  assert.equal(t.approvals, 14);
  assert.equal(t.voters, 20);
});

test("a plain APPROVE that still lists conditions counts as conditional", () => {
  const t = tally(ballots({ approve: 12, reject: 8 }, { [VOTES.APPROVE]: { conditions: ["Get the licence first"] } }));
  assert.equal(t.outcome, OUTCOMES.GO_WITH_CONDITIONS);
});

test("two-thirds majority", () => {
  assert.equal(tally(ballots({ approve: 14, reject: 6 }), { rule: "supermajority" }).passed, true);
  assert.equal(tally(ballots({ approve: 13, reject: 7 }), { rule: "supermajority" }).passed, false);
});

test("unanimous allows abstentions but no rejections", () => {
  assert.equal(tally(ballots({ approve: 15, abstain: 5 }), { rule: "unanimous" }).passed, true);
  assert.equal(tally(ballots({ approve: 19, reject: 1 }), { rule: "unanimous" }).passed, false);
});

test("abstentions are not votes cast", () => {
  const t = tally(ballots({ approve: 6, reject: 4, abstain: 10 }));
  assert.equal(t.voters, 10);
  assert.equal(t.needed, 6);
  assert.equal(t.passed, true);
});

test("quorum: at least half of the seats must produce a usable ballot", () => {
  assert.equal(tally(ballots({ approve: 9, failed: 11 })).outcome, OUTCOMES.NO_QUORUM);
  assert.equal(tally(ballots({ approve: 10, failed: 10 })).outcome, OUTCOMES.GO);
  assert.equal(tally(ballots({ abstain: 20 })).outcome, OUTCOMES.NO_QUORUM, "nobody voted for or against");
});

test("a seat that could not vote is counted as failed, never as a vote", () => {
  const t = tally(ballots({ approve: 12, reject: 6, failed: 2 }));
  assert.equal(t.counts.failed, 2);
  assert.equal(t.voters, 18);
});

test("veto: any blocking concern stops the project when veto is on, and is only listed when it is off", () => {
  const withBlocker = ballots({ approve: 19, reject: 1 }, { [VOTES.REJECT]: { blockers: ["No licence"] } });
  assert.equal(tally(withBlocker, { veto: true }).outcome, OUTCOMES.NO_GO);
  const open = tally(withBlocker, { veto: false });
  assert.equal(open.outcome, OUTCOMES.GO_WITH_CONDITIONS);
  assert.equal(open.blockers[0].text, "No licence");
});

test("conditions are merged across seats, and the 'no' voters' asks are kept apart", () => {
  const list = [
    { memberId: "lawyer", vote: VOTES.CONDITIONAL, conditions: ["Obtain the trade licence before launch"], blockers: [] },
    { memberId: "ca", vote: VOTES.CONDITIONAL, conditions: ["Get the trade licence before the launch"], blockers: [] },
    { memberId: "police", vote: VOTES.APPROVE, conditions: [], blockers: [] },
    { memberId: "farmer", vote: VOTES.REJECT, conditions: ["Show a plan for small farmers"], blockers: [] },
  ];
  const t = tally(list, { seats: 4 });
  assert.equal(t.conditions.length, 1);
  assert.deepEqual(t.conditions[0].by.sort(), ["ca", "lawyer"]);
  assert.equal(t.winOver.length, 1);
  assert.deepEqual(t.winOver[0].by, ["farmer"]);
});

test("mergeSimilar keeps genuinely different items apart", () => {
  const merged = mergeSimilar([
    { text: "Train volunteers on child safety", by: "teacher" },
    { text: "Open a separate bank account for donations", by: "ca" },
  ]);
  assert.equal(merged.length, 2);
});

test("normalizeVote understands the wording models actually use", () => {
  assert.equal(normalizeVote("APPROVE_WITH_CONDITIONS"), VOTES.CONDITIONAL);
  assert.equal(normalizeVote("approve with conditions"), VOTES.CONDITIONAL);
  assert.equal(normalizeVote("Approve"), VOTES.APPROVE);
  assert.equal(normalizeVote("Yes"), VOTES.APPROVE);
  assert.equal(normalizeVote("REJECT"), VOTES.REJECT);
  assert.equal(normalizeVote("No"), VOTES.REJECT);
  assert.equal(normalizeVote("I do not approve"), VOTES.REJECT);
  assert.equal(normalizeVote("abstain"), VOTES.ABSTAIN);
  assert.equal(normalizeVote("maybe later"), null);
  assert.equal(normalizeVote(""), null);
  assert.equal(normalizeVote(undefined), null);
});

test("normalizeStance", () => {
  assert.equal(normalizeStance("SUPPORT"), "SUPPORT");
  assert.equal(normalizeStance("conditional"), "CONDITIONAL");
  assert.equal(normalizeStance("OPPOSE"), "OPPOSE");
  assert.equal(normalizeStance("it depends"), "CONDITIONAL");
  assert.equal(normalizeStance("???"), null);
});

test("an unknown rule is an error, not a silent default", () => {
  assert.throws(() => tally(ballots({ approve: 1 }), { rule: "dictator" }), /Unknown decision rule/);
});
