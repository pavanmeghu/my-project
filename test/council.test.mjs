import assert from "node:assert/strict";
import { test } from "node:test";
import { runCouncil, normalizeDiscussion, normalizeBallot, normalizeOpening, seatLookup } from "../src/council.js";
import { MEMBERS } from "../src/members.js";
import { ProviderError, createMockProvider } from "../src/providers.js";
import { OUTCOMES } from "../src/tally.js";

const project = { title: "Village library", description: "Open a community library in our village.", context: "Volunteers only." };

const seatOf = (messages) => /^Seat ID: (\S+)/m.exec(messages[0].content)?.[1];
const roundOf = (messages) => (/You are the Scribe/.test(messages[0].content) ? "scribe" : Number(/ROUND (\d) - /.exec(messages[1].content)?.[1]));
const idsIn = (prompt) => [...prompt.matchAll(/^\[(\w+)\] /gm)].map((m) => m[1]);

// A scripted provider: `valid` gives the well-formed reply for a call; `intercept` may replace it or throw.
function scripted({ intercept = () => undefined, vote = "APPROVE_WITH_CONDITIONS", usage = { promptTokens: 0, completionTokens: 0, cost: 0 } } = {}) {
  const log = [];
  let inFlight = 0;
  const provider = {
    log,
    maxInFlight: 0,
    async chat({ model, messages, signal }) {
      const seat = seatOf(messages);
      const round = roundOf(messages);
      log.push({ seat, round, model, prompt: messages[1].content, system: messages[0].content, turns: messages.length });
      inFlight++;
      provider.maxInFlight = Math.max(provider.maxInFlight, inFlight);
      try {
        await new Promise((resolve) => setTimeout(resolve, 2));
        if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
        const custom = intercept({ seat, round, model, messages });
        if (custom !== undefined) return { text: typeof custom === "string" ? custom : JSON.stringify(custom), usage };
        const others = idsIn(messages[1].content).filter((id) => id !== seat);
        const body = {
          1: { stance: "CONDITIONAL", headline: `OPENING-${seat}`, pros: ["p1", "p2"], cons: ["c1", "c2"], must_ask: [], red_lines: [], confidence: 70 },
          2: {
            agree_with: [{ member: others[0], because: "agreed" }],
            challenge: [{ member: others[1], point: "pushback" }],
            answers: [],
            changed_my_mind: false,
            updated_stance: "CONDITIONAL",
            proposal: `PROPOSAL-${seat}`,
          },
          3: { vote, reason: `VOTE-REASON-${seat}`, conditions: [`Condition from ${seat}`], blockers: [], note_for_the_record: "", confidence: 70 },
          scribe: { summary: "Minutes.", strengths: [], concerns: [], risks: [], action_plan: [], open_questions: [] },
        }[round];
        return { text: JSON.stringify(body), usage };
      } finally {
        inFlight--;
      }
    },
  };
  return provider;
}

const run = (provider, options = {}, extra = {}) => runCouncil({ project, provider, options: { concurrency: 20, ...options }, ...extra });

test("every seat speaks in every round and the count adds up", async () => {
  const events = [];
  const result = await run(createMockProvider({ delayMs: [0, 2] }), {}, { onEvent: (e) => events.push(e.type) });

  assert.equal(Object.keys(result.openings).length, 20);
  assert.equal(Object.keys(result.discussions).length, 20);
  assert.equal(Object.keys(result.ballots).length, 20);
  assert.deepEqual(result.errors, []);
  assert.equal(result.usage.calls, 61, "20 seats x 3 rounds + the Scribe");
  assert.equal(result.demo, true);
  assert.equal(result.scribe.ok, true);

  const c = result.tally.counts;
  assert.equal(c.approve + c.conditional + c.reject + c.abstain + c.failed, 20);
  assert.equal(result.members.length, 20);

  const order = events.filter((t) => ["round-start", "tally", "scribe-start", "done"].includes(t));
  assert.deepEqual(order, ["round-start", "round-start", "round-start", "tally", "scribe-start", "done"]);
});

test("independence: nobody sees another seat's answer from the same round", async () => {
  const provider = scripted();
  await run(provider);
  const prompts = (round) => provider.log.filter((l) => l.round === round).map((l) => l.prompt);

  assert.equal(prompts(1).length, 20);
  assert.ok(prompts(1).every((p) => !p.includes("OPENING-") && !p.includes("PROPOSAL-")), "round 1 is independent");
  assert.ok(prompts(2).every((p) => MEMBERS.every((m) => p.includes(`OPENING-${m.id}`))), "round 2 shows the whole table's openings");
  assert.ok(prompts(2).every((p) => !p.includes("VOTE-REASON-")));
  assert.ok(prompts(3).every((p) => !p.includes("VOTE-REASON-")), "the ballot is secret: no vote is visible while voting");
  assert.ok(prompts(3).every((p) => p.includes("PROPOSAL-")), "round 3 includes the discussion");
});

test("each seat reads the table in its own order", async () => {
  const provider = scripted();
  await run(provider);
  const orders = new Set(provider.log.filter((l) => l.round === 2).map((l) => idsIn(l.prompt).join(",")));
  assert.ok(orders.size > 10, `expected many different orders, got ${orders.size}`);
});

test("each seat is called with its own persona and model", async () => {
  const provider = scripted();
  const result = await run(provider);
  for (const m of MEMBERS) {
    const mine = provider.log.filter((l) => l.seat === m.id);
    assert.equal(mine.length, 3);
    assert.ok(mine.every((l) => l.system.includes(`You are the ${m.role}`)));
    assert.ok(mine.every((l) => l.model === result.members.find((x) => x.id === m.id).model));
  }
  assert.ok(new Set(provider.log.map((l) => l.model)).size >= 6, "different seats use different AIs");
});

test("a seat that fails to speak is recorded, still discusses and votes, and the others are told", async () => {
  const provider = scripted({
    intercept: ({ seat, round }) => {
      if (seat === "farmer" && round === 1) throw new ProviderError("upstream hiccup", { code: "server" });
    },
  });
  const result = await run(provider);

  assert.deepEqual(result.errors, [{ round: 1, memberId: "farmer", message: "upstream hiccup" }]);
  assert.equal(result.openings.farmer, undefined);
  assert.ok(result.discussions.farmer && result.ballots.farmer);
  const someoneElse = provider.log.find((l) => l.round === 2 && l.seat === "ias");
  assert.ok(someoneElse.prompt.includes("[farmer] Farmer - did not speak."));
  const farmerRound3 = provider.log.find((l) => l.round === 3 && l.seat === "farmer");
  assert.ok(farmerRound3.prompt.includes("YOUR LATEST POSITION"));
});

test("a seat that cannot vote is counted as having no ballot, never as a made-up vote", async () => {
  const provider = scripted({
    intercept: ({ seat, round }) => {
      if (seat === "judge" && round === 3) throw new ProviderError("down", { code: "server" });
    },
  });
  const result = await run(provider);
  assert.equal(result.ballots.judge, undefined);
  assert.equal(result.tally.counts.failed, 1);
  assert.equal(result.tally.voters, 19);
});

test("a bad API key stops the whole run immediately instead of failing 60 times", async () => {
  const provider = scripted({
    intercept: () => {
      throw new ProviderError("The API key was rejected (401).", { code: "bad_key", fatal: true });
    },
  });
  await assert.rejects(run(provider, { concurrency: 6 }), (err) => err.code === "bad_key");
  assert.ok(provider.log.length <= 6, `only the first batch should have been sent, got ${provider.log.length}`);
});

test("the Stop button returns what has been collected so far", async () => {
  const controller = new AbortController();
  let spoken = 0;
  const result = await run(scripted(), { concurrency: 2 }, {
    signal: controller.signal,
    onEvent: (e) => {
      if (e.type === "member-done" && ++spoken === 4) controller.abort();
    },
  });
  assert.equal(result.aborted, true);
  assert.equal(result.tally, null);
  assert.ok(Object.keys(result.openings).length < 20);
  assert.deepEqual(result.ballots, {});
});

test("a retired model falls back, and the record says so", async () => {
  const provider = scripted({
    intercept: ({ model }) => {
      if (model === "gone/model") throw new ProviderError("No endpoints found", { code: "model_not_found" });
    },
  });
  const result = await run(provider, { preset: "single", singleModel: "gone/model", fallbackModel: "fallback/model" });
  assert.deepEqual(result.errors, []);
  assert.ok(Object.values(result.openings).every((o) => o.fellBackFrom === "gone/model" && o.model === "fallback/model"));
});

test("unreadable JSON gets one repair attempt, and the repair asks for JSON only", async () => {
  const seen = new Map();
  const provider = scripted({
    intercept: ({ seat, round, messages }) => {
      const key = `${seat}:${round}`;
      if (!seen.has(key)) {
        seen.set(key, true);
        return "Sorry, here is my opinion in prose.";
      }
      assert.match(messages.at(-1).content, /ONLY the single JSON object/);
    },
  });
  const result = await run(provider);
  assert.deepEqual(result.errors, []);
  assert.equal(result.usage.calls, 122);
  assert.ok(provider.log.some((l) => l.turns === 4), "the repair turn carries the earlier exchange");
});

test("a seat that keeps replying with garbage is recorded as an error", async () => {
  const provider = scripted({ intercept: ({ seat }) => (seat === "army" ? "no json here" : undefined) });
  const result = await run(provider);
  assert.equal(result.errors.filter((e) => e.memberId === "army").length, 3);
  assert.match(result.errors[0].message, /Could not read the reply/);
  assert.equal(result.tally.counts.failed, 1);
});

test("without a quorum there is no decision and no Scribe call", async () => {
  const provider = scripted({ intercept: ({ seat, round }) => (round === 3 && MEMBERS.findIndex((m) => m.id === seat) < 15 ? "garbage" : undefined) });
  const result = await run(provider);
  assert.equal(result.tally.outcome, OUTCOMES.NO_QUORUM);
  assert.equal(result.scribe.skipped, true);
  assert.ok(!provider.log.some((l) => l.round === "scribe"));
});

test("if the Scribe fails, the votes are kept", async () => {
  const provider = scripted({
    intercept: ({ round }) => {
      if (round === "scribe") throw new ProviderError("scribe model down", { code: "server" });
    },
  });
  const result = await run(provider);
  assert.equal(result.scribe.ok, false);
  assert.match(result.scribe.error, /scribe model down/);
  assert.equal(result.tally.outcome, OUTCOMES.GO_WITH_CONDITIONS);
});

test("the concurrency limit is respected", async () => {
  const provider = scripted();
  await run(provider, { concurrency: 3 });
  assert.ok(provider.maxInFlight <= 3 && provider.maxInFlight >= 2, `max in flight was ${provider.maxInFlight}`);
});

test("decision rules from the options are applied", async () => {
  const rejectEvery4th = ({ seat, round }) =>
    round === 3 && MEMBERS.findIndex((m) => m.id === seat) % 4 === 0
      ? { vote: "REJECT", reason: "no", conditions: [], blockers: ["Needs a licence"], note_for_the_record: "", confidence: 80 }
      : undefined;

  const majority = await run(scripted({ intercept: rejectEvery4th }));
  assert.equal(majority.tally.outcome, OUTCOMES.GO_WITH_CONDITIONS, "15 of 20 pass a simple majority");
  assert.equal(majority.dissent.length, 5, "the five who voted no are on the record");

  const unanimous = await run(scripted({ intercept: rejectEvery4th }), { rule: "unanimous" });
  assert.equal(unanimous.tally.outcome, OUTCOMES.NO_GO);
  assert.equal(unanimous.dissent.length, 15, "when the project fails, the approving seats are the minority");

  const vetoed = await run(scripted({ intercept: rejectEvery4th }), { veto: true });
  assert.equal(vetoed.tally.outcome, OUTCOMES.NO_GO);
});

test("token usage and cost add up across calls", async () => {
  const result = await run(scripted({ usage: { promptTokens: 100, completionTokens: 10, cost: 0.01 } }));
  assert.equal(result.usage.promptTokens, 6100);
  assert.equal(result.usage.completionTokens, 610);
  assert.ok(Math.abs(result.usage.cost - 0.61) < 1e-9);
});

test("references to seats accept ids or role names, and unknown seats are dropped", () => {
  const lookup = seatLookup(MEMBERS);
  const d = normalizeDiscussion(
    {
      agree_with: [{ member: "IAS Officer", because: "x" }, { member: "nobody", because: "y" }, { member: "doctor", because: "z" }],
      challenge: [{ seat: "Lawyer", point: "p" }],
      proposal: "Do a pilot",
      updated_stance: "support",
    },
    lookup,
  );
  assert.deepEqual(d.agreeWith.map((a) => a.member), ["ias", "doctor"]);
  assert.deepEqual(d.challenge.map((a) => a.member), ["lawyer"]);
  assert.equal(d.stance, "SUPPORT");
});

test("empty or invalid replies are rejected by the normalizers", () => {
  assert.throws(() => normalizeOpening({}), /no content/);
  assert.throws(() => normalizeBallot({ vote: "perhaps" }), /no valid vote/);
  assert.throws(() => normalizeDiscussion({}, seatLookup(MEMBERS)), /no content/);
  assert.equal(normalizeBallot({ vote: "yes", confidence: "85%" }).confidence, 85);
  assert.equal(normalizeOpening({ headline: "h", confidence: 500 }).confidence, 100);
});

test("a project description is required", async () => {
  await assert.rejects(runCouncil({ project: { description: "  " }, provider: createMockProvider() }), /Describe the project/);
  await assert.rejects(runCouncil({ project }), /No AI provider/);
});

test("the record shows the model that actually answered, which differs from the one asked for when a router picks", async () => {
  const routed = ["router/fast-1", "router/big-2", "router/mid-3"];
  let n = 0;
  const base = scripted();
  const provider = {
    chat: async (args) => {
      const reply = await base.chat(args);
      return { ...reply, model: routed[n++ % routed.length] };
    },
  };
  const result = await run(provider, { preset: "single", singleModel: "auto" });
  assert.ok(result.members.every((m) => m.model === "auto"), "the plan says 'auto'");
  const answered = new Set(Object.values(result.openings).map((o) => o.model));
  assert.deepEqual([...answered].sort(), [...routed].sort(), "each statement names the model that wrote it");
});
