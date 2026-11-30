import assert from "node:assert/strict";
import { test } from "node:test";
import { MEMBERS } from "../src/members.js";
import { discussionDigest, masterPrompt, openingsDigest, systemPrompt, votePrompt } from "../src/prompts.js";
import { seededShuffle } from "../src/util.js";

const project = { title: "Village library", description: "Open a community library.", context: "Volunteers only." };

test("each seat's system prompt carries its persona, the table rules, the setting and the language", () => {
  const ias = MEMBERS.find((m) => m.id === "ias");
  const prompt = systemPrompt(ias, { region: "Kerala, India", language: "Hindi" });
  assert.match(prompt, /^Seat ID: ias/);
  assert.match(prompt, /You are the IAS Officer/);
  assert.match(prompt, /never claim to be a real person/);
  assert.match(prompt, /Equal rights/);
  assert.match(prompt, /Setting: Kerala, India/);
  assert.match(prompt, /Write every text value in Hindi/);
  for (const line of ias.checks) assert.ok(prompt.includes(line));
  for (const line of ias.redLines) assert.ok(prompt.includes(line));
});

test("seededShuffle is a deterministic permutation that depends on the seed", () => {
  const items = MEMBERS.map((m) => m.id);
  const a = seededShuffle(items, "seed-1");
  assert.deepEqual(a, seededShuffle(items, "seed-1"));
  assert.deepEqual([...a].sort(), [...items].sort());
  assert.notDeepEqual(a, seededShuffle(items, "seed-2"));
  assert.deepEqual(items, MEMBERS.map((m) => m.id), "the input is not modified");
});

test("digests mark only the reader's own entry, and say so when a seat did not speak", () => {
  const openings = { ias: { stance: "SUPPORT", confidence: 80, headline: "Go", pros: ["a"], cons: ["b"], mustAsk: [], redLines: [] } };
  const text = openingsDigest(MEMBERS, openings, "ias", "seed");
  assert.equal(text.split("(you)").length - 1, 1);
  assert.match(text, /\[ias\] IAS Officer \(you\) - SUPPORT, confidence 80%: Go/);
  assert.match(text, /\[police\] Police Officer - did not speak\./);
  assert.equal(text.split("\n").filter((l) => l.startsWith("[")).length, 20);

  const talk = discussionDigest(MEMBERS, {}, "doctor", "seed");
  assert.match(talk, /\[doctor\] Doctor \(you\) - did not take part/);
});

test("the vote prompt is a secret ballot with all four options explained", () => {
  const prompt = votePrompt(project, { openingsText: "O", discussionText: "D", own: "YOUR LATEST POSITION: x" });
  assert.match(prompt, /secret ballot/);
  for (const word of ["APPROVE_WITH_CONDITIONS", "REJECT", "ABSTAIN", "note_for_the_record", "blockers"]) assert.ok(prompt.includes(word), word);
});

test("the single-prompt version works in any chat app: all seats, the rules and the project", () => {
  const text = masterPrompt(project, MEMBERS, { rule: "supermajority", veto: true, language: "English", region: "India" });
  for (const m of MEMBERS) assert.ok(text.includes(m.role), m.role);
  assert.match(text, /Two-thirds majority/);
  assert.match(text, /Veto is ON/);
  assert.match(text, /Open a community library\./);
  assert.match(text, /Volunteers only\./);
  assert.match(text, /secret ballot/i);
  assert.ok(text.length < 30_000, "short enough to paste into a chat window");
  assert.match(masterPrompt(project, MEMBERS, { veto: false }), /does not stop the project/);
});
