// The round table itself: opening statements, discussion, a simultaneous secret-ballot vote, then the resolution.
//
// Design rules
//  - Round 1 and Round 3 are independent: seats are asked in parallel and never see each other's answers
//    for that round, so nobody is swayed by whoever spoke first.
//  - The vote is counted by code (tally.js). A model never decides who won.
//  - A seat that fails to answer is recorded as an error; it is never turned into a made-up vote.

import { extractJson } from "./json.js";
import { MEMBERS } from "./members.js";
import { FALLBACK_MODEL, resolveScribeModel, resolveSeatModels } from "./models.js";
import {
  discussionDigest,
  discussionPrompt,
  openingPrompt,
  openingsDigest,
  ownPositionLine,
  scribePrompt,
  scribeSystemPrompt,
  systemPrompt,
  votePrompt,
} from "./prompts.js";
import { OUTCOMES, VOTES, normalizeStance, normalizeVote, tally as computeTally } from "./tally.js";
import { isAbort } from "./util.js";

export const ROUNDS = [
  { n: 1, name: "Opening statements" },
  { n: 2, name: "Round-table discussion" },
  { n: 3, name: "Final vote" },
];

export const DEFAULT_OPTIONS = {
  preset: "best",
  singleModel: "",
  modelOverrides: {},
  scribeModel: "",
  fallbackModel: FALLBACK_MODEL,
  rule: "majority",
  veto: false,
  region: "India",
  language: "English",
  concurrency: 6,
  maxTokens: 4000,
};

// One call per seat per round, plus one for the Scribe.
export const estimateCalls = (seats = MEMBERS.length) => seats * ROUNDS.length + 1;

// ------------------------------------------------------------------ reading model replies

const text = (value, max) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

function textList(value, maxItems, maxLength = 320) {
  const items = Array.isArray(value) ? value : value ? [value] : [];
  return items
    .map((item) => (typeof item === "string" ? item : (item?.text ?? item?.point ?? item?.question ?? JSON.stringify(item))))
    .map((item) => text(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
}

const percent = (value, fallback = 60) => {
  const n = Number(String(value ?? "").replace("%", ""));
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : fallback;
};

function references(value, textKeys, lookup, maxItems = 3) {
  if (!Array.isArray(value)) return [];
  const refs = [];
  for (const item of value) {
    const member = lookup.get(text(item?.member ?? item?.seat ?? item?.to, 60).toLowerCase());
    const body = text(textKeys.map((key) => item?.[key]).find(Boolean) ?? "", 320);
    if (member && body) refs.push({ member, text: body });
  }
  return refs.slice(0, maxItems);
}

export function seatLookup(members) {
  const lookup = new Map();
  for (const m of members) {
    lookup.set(m.id, m.id);
    lookup.set(m.role.toLowerCase(), m.id);
    lookup.set(m.short.toLowerCase(), m.id);
  }
  return lookup;
}

export function normalizeOpening(raw) {
  const opening = {
    stance: normalizeStance(raw.stance) ?? "CONDITIONAL",
    headline: text(raw.headline ?? raw.position ?? raw.summary, 240),
    pros: textList(raw.pros, 4),
    cons: textList(raw.cons, 4),
    mustAsk: textList(raw.must_ask ?? raw.mustAsk, 2),
    redLines: textList(raw.red_lines ?? raw.redLines, 2),
    confidence: percent(raw.confidence),
  };
  if (!opening.headline && !opening.pros.length && !opening.cons.length) throw new Error("the statement had no content");
  return opening;
}

export function normalizeDiscussion(raw, lookup, fallbackStance = "CONDITIONAL") {
  const discussion = {
    agreeWith: references(raw.agree_with ?? raw.agreeWith, ["because", "reason", "point", "text"], lookup),
    challenge: references(raw.challenge ?? raw.challenges, ["point", "because", "text"], lookup),
    answers: references(raw.answers, ["answer", "text"], lookup),
    changedMind: raw.changed_my_mind === true || String(raw.changed_my_mind).toLowerCase() === "true",
    stance: normalizeStance(raw.updated_stance ?? raw.stance) ?? fallbackStance,
    proposal: text(raw.proposal, 320),
  };
  if (!discussion.proposal && !discussion.agreeWith.length && !discussion.challenge.length) {
    throw new Error("the contribution had no content");
  }
  return discussion;
}

export function normalizeBallot(raw) {
  const vote = normalizeVote(raw.vote ?? raw.decision);
  if (!vote) throw new Error(`the ballot had no valid vote (${text(raw.vote, 40) || "missing"})`);
  return {
    vote,
    reason: text(raw.reason, 450),
    conditions: textList(raw.conditions, 5),
    blockers: textList(raw.blockers, 3),
    note: text(raw.note_for_the_record ?? raw.note, 320),
    confidence: percent(raw.confidence),
  };
}

export function normalizeScribe(raw, lookup) {
  const owner = (value) => lookup.get(text(value, 60).toLowerCase()) ?? null;
  const points = (value) =>
    (Array.isArray(value) ? value : [])
      .map((item) => ({
        point: text(typeof item === "string" ? item : item?.point, 320),
        backedBy: [...new Set((Array.isArray(item?.backed_by) ? item.backed_by : []).map(owner).filter(Boolean))],
      }))
      .filter((item) => item.point)
      .slice(0, 6);

  const summary = text(raw.summary, 1500);
  if (!summary) throw new Error("the minutes had no summary");
  return {
    ok: true,
    summary,
    strengths: points(raw.strengths),
    concerns: points(raw.concerns),
    risks: (Array.isArray(raw.risks) ? raw.risks : [])
      .map((r) => ({ risk: text(r?.risk, 300), mitigation: text(r?.mitigation, 320), owner: owner(r?.owner) }))
      .filter((r) => r.risk)
      .slice(0, 6),
    actionPlan: (Array.isArray(raw.action_plan) ? raw.action_plan : [])
      .map((a) => ({ step: text(a?.step, 300), owner: owner(a?.owner), when: text(a?.when, 60) }))
      .filter((a) => a.step)
      .slice(0, 10),
    openQuestions: textList(raw.open_questions, 5),
  };
}

// ------------------------------------------------------------------ running seats

async function pool(items, limit, worker) {
  let next = 0;
  const lanes = Array.from({ length: Math.min(Math.max(1, Math.floor(limit)), items.length) }, async () => {
    while (next < items.length) await worker(items[next++]);
  });
  await Promise.all(lanes);
}

// Seats whose vote went against the decision. Their notes go into the minutes.
function minorityReport(members, ballots, tally) {
  if (tally.outcome === OUTCOMES.NO_QUORUM) return [];
  return members
    .filter((m) => {
      const vote = ballots[m.id]?.vote;
      return tally.passed ? vote === VOTES.REJECT : vote === VOTES.APPROVE || vote === VOTES.CONDITIONAL;
    })
    .map((m) => ({ memberId: m.id, vote: ballots[m.id].vote, reason: ballots[m.id].reason, note: ballots[m.id].note }));
}

/**
 * Convene the council.
 *
 * @param {object} args
 * @param {{title?: string, description: string, context?: string}} args.project
 * @param {{chat: Function, demo?: boolean}} args.provider
 * @param {Array} [args.members]
 * @param {object} [args.options]   see DEFAULT_OPTIONS
 * @param {AbortSignal} [args.signal]
 * @param {(event: object) => void} [args.onEvent]
 * @returns the full record of the session (see README, "The result file")
 */
export async function runCouncil({ project, provider, members = MEMBERS, options = {}, signal, onEvent } = {}) {
  if (!project?.description?.trim()) throw new Error("Describe the project first.");
  if (!provider?.chat) throw new Error("No AI provider configured.");

  const opts = { ...DEFAULT_OPTIONS, ...options };
  const emit = (event) => {
    try {
      onEvent?.(event);
    } catch {
      // a broken listener must never stop the council
    }
  };

  const seatModels = resolveSeatModels({ members, preset: opts.preset, singleModel: opts.singleModel, overrides: opts.modelOverrides });
  const scribeModel = resolveScribeModel({ preset: opts.preset, singleModel: opts.singleModel, override: opts.scribeModel });
  const seed = opts.seed ?? project.description;
  const lookup = seatLookup(members);
  const systemPrompts = Object.fromEntries(
    members.map((m) => [m.id, systemPrompt(m, { region: opts.region, language: opts.language, seats: members.length })]),
  );

  const controller = new AbortController();
  const stopFromOutside = () => controller.abort();
  signal?.addEventListener("abort", stopFromOutside, { once: true });
  if (signal?.aborted) controller.abort();

  const startedAt = new Date().toISOString();
  const openings = {};
  const discussions = {};
  const ballots = {};
  const errors = [];
  const usage = { promptTokens: 0, completionTokens: 0, cost: 0, calls: 0 };
  let fatal = null;

  async function ask(model, system, userPrompt, normalize, maxTokens = opts.maxTokens) {
    const messages = [
      { role: "system", content: system },
      { role: "user", content: userPrompt },
    ];
    let current = model;
    let fellBackFrom = null;
    let jsonRetries = 0;

    for (;;) {
      let reply;
      try {
        reply = await provider.chat({ model: current, messages, maxTokens, signal: controller.signal });
      } catch (err) {
        const canFallBack = err.code === "model_not_found" && !fellBackFrom && opts.fallbackModel && current !== opts.fallbackModel;
        if (!canFallBack) throw err;
        fellBackFrom = current; // the seat's model is gone or not enabled for this key: use the fallback and say so
        current = opts.fallbackModel;
        continue;
      }

      usage.calls += 1;
      usage.promptTokens += reply.usage?.promptTokens ?? 0;
      usage.completionTokens += reply.usage?.completionTokens ?? 0;
      usage.cost += reply.usage?.cost ?? 0;

      try {
        // Record the model that really answered: with a router such as "auto" it differs from the one asked for.
        return { data: normalize(extractJson(reply.text)), model: reply.model || current, fellBackFrom };
      } catch (err) {
        if (jsonRetries++ >= 1) throw new Error(`Could not read the reply (${err.message}).`);
        messages.push(
          { role: "assistant", content: reply.text },
          { role: "user", content: "That was not valid JSON in the required shape. Reply again with ONLY the single JSON object described above." },
        );
      }
    }
  }

  async function runRound(round, makePrompt, normalize, store) {
    emit({ type: "round-start", round: round.n, name: round.name, total: members.length });
    await pool(members, opts.concurrency, async (member) => {
      if (controller.signal.aborted) return;
      emit({ type: "member-start", round: round.n, memberId: member.id, model: seatModels[member.id] });
      const started = Date.now();
      try {
        const { data, model, fellBackFrom } = await ask(
          seatModels[member.id],
          systemPrompts[member.id],
          makePrompt(member),
          (raw) => normalize(raw, member),
        );
        store[member.id] = { ...data, model, fellBackFrom, ms: Date.now() - started };
        emit({ type: "member-done", round: round.n, memberId: member.id, data: store[member.id] });
      } catch (err) {
        if (isAbort(err) || controller.signal.aborted) return;
        if (err.fatal) {
          fatal ??= err; // bad key or no credit: every other call would fail the same way, so stop now
          controller.abort();
          return;
        }
        errors.push({ round: round.n, memberId: member.id, message: err.message });
        emit({ type: "member-error", round: round.n, memberId: member.id, message: err.message });
      }
    });
    if (fatal) throw fatal;
    emit({ type: "round-end", round: round.n });
  }

  const buildResult = ({ aborted = false, tally = null, scribe = null } = {}) => ({
    version: 1,
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    startedAt,
    finishedAt: new Date().toISOString(),
    demo: Boolean(provider.demo),
    project: { title: project.title ?? "", description: project.description.trim(), context: project.context ?? "" },
    options: {
      preset: opts.preset,
      singleModel: opts.singleModel,
      rule: opts.rule,
      veto: opts.veto,
      region: opts.region,
      language: opts.language,
    },
    members: members.map((m) => ({ id: m.id, role: m.role, short: m.short, emoji: m.emoji, model: seatModels[m.id] })),
    scribeModel,
    openings,
    discussions,
    ballots,
    tally,
    scribe,
    dissent: tally ? minorityReport(members, ballots, tally) : [],
    errors,
    usage,
    aborted,
  });

  try {
    await runRound(ROUNDS[0], () => openingPrompt(project), (raw) => normalizeOpening(raw), openings);
    if (controller.signal.aborted) return finish(buildResult({ aborted: true }));

    await runRound(
      ROUNDS[1],
      (m) => discussionPrompt(project, { digest: openingsDigest(members, openings, m.id, seed) }),
      (raw, m) => normalizeDiscussion(raw, lookup, openings[m.id]?.stance),
      discussions,
    );
    if (controller.signal.aborted) return finish(buildResult({ aborted: true }));

    await runRound(
      ROUNDS[2],
      (m) =>
        votePrompt(project, {
          openingsText: openingsDigest(members, openings, m.id, seed),
          discussionText: discussionDigest(members, discussions, m.id, seed),
          own: ownPositionLine(openings[m.id], discussions[m.id]),
        }),
      (raw) => normalizeBallot(raw),
      ballots,
    );
    if (controller.signal.aborted) return finish(buildResult({ aborted: true }));

    const tally = computeTally(
      members.map((m) => ({
        memberId: m.id,
        vote: ballots[m.id]?.vote ?? null,
        conditions: ballots[m.id]?.conditions ?? [],
        blockers: ballots[m.id]?.blockers ?? [],
      })),
      { rule: opts.rule, veto: opts.veto, seats: members.length },
    );
    emit({ type: "tally", tally });

    let scribe = { ok: false, skipped: true, error: "No quorum, so no minutes were written." };
    if (tally.outcome !== OUTCOMES.NO_QUORUM) {
      emit({ type: "scribe-start", model: scribeModel });
      try {
        const { data, model } = await ask(
          scribeModel,
          scribeSystemPrompt({ language: opts.language }),
          scribePrompt(project, { members, openings, discussions, ballots, tally }),
          (raw) => normalizeScribe(raw, lookup),
          opts.maxTokens * 2,
        );
        scribe = { ...data, model };
      } catch (err) {
        // The votes are already counted and valid; a missing summary must not throw them away.
        scribe = { ok: false, error: isAbort(err) ? "Stopped before the minutes were written." : err.message };
      }
    }

    return finish(buildResult({ tally, scribe, aborted: controller.signal.aborted }));
  } finally {
    signal?.removeEventListener("abort", stopFromOutside);
  }

  function finish(result) {
    emit({ type: "done", result });
    return result;
  }
}
