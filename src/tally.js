// Voting vocabulary and decision rules. Pure functions, no AI involved: the count is never left to a model.

export const VOTES = Object.freeze({
  APPROVE: "APPROVE",
  CONDITIONAL: "APPROVE_WITH_CONDITIONS",
  REJECT: "REJECT",
  ABSTAIN: "ABSTAIN",
});

export const OUTCOMES = Object.freeze({
  GO: "GO",
  GO_WITH_CONDITIONS: "GO_WITH_CONDITIONS",
  NO_GO: "NO_GO",
  NO_QUORUM: "NO_QUORUM",
});

export const RULES = Object.freeze({
  majority: { label: "Simple majority", text: "more than half of the votes cast" },
  supermajority: { label: "Two-thirds majority", text: "at least two-thirds of the votes cast" },
  unanimous: { label: "Unanimous", text: "every vote cast in favour (abstentions allowed)" },
});

export function normalizeVote(value) {
  const v = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ");
  if (!v) return null;
  if (/\b(not|never|don'?t)\b/.test(v) && /approve|support|accept|agree/.test(v)) return VOTES.REJECT;
  if (/condition|qualified|reservation/.test(v)) return VOTES.CONDITIONAL;
  if (/approve|accept|support|\byes\b|\bgo\b|in favou?r|agree/.test(v)) return VOTES.APPROVE;
  if (/reject|oppose|\bno\b|against|veto|deny|decline/.test(v)) return VOTES.REJECT;
  if (/abstain|neutral|\bpass\b/.test(v)) return VOTES.ABSTAIN;
  return null;
}

export function normalizeStance(value) {
  const v = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!v) return null;
  if (/condition|qualified|depends|mixed/.test(v)) return "CONDITIONAL";
  if (/oppos|reject|against|\bno\b/.test(v)) return "OPPOSE";
  if (/support|approve|favou?r|\byes\b/.test(v)) return "SUPPORT";
  return null;
}

const STOP_WORDS = new Set(
  "the a an and or of to for in on with is are be must should that this it as at by from before after any all".split(" "),
);

function tokenSet(text) {
  const words = String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));
  return new Set(words);
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
}

// Group near-duplicate items ("Get a licence first" / "Obtain a licence before launch") and remember who asked.
export function mergeSimilar(entries, threshold = 0.5) {
  const clusters = [];
  for (const { text, by } of entries) {
    const tokens = tokenSet(text);
    let home = clusters.find((c) => jaccard(c.tokens, tokens) >= threshold);
    if (!home) {
      home = { text, by: [], tokens };
      clusters.push(home);
    }
    if (!home.by.includes(by)) home.by.push(by);
  }
  return clusters.map(({ text, by }) => ({ text, by })).sort((a, b) => b.by.length - a.by.length);
}

// ballots: [{ memberId, vote, conditions, blockers }] with vote === null for a seat that could not vote.
export function tally(ballots, { rule = "majority", veto = false, seats = ballots.length } = {}) {
  if (!RULES[rule]) throw new Error(`Unknown decision rule: ${rule}`);

  const counts = { approve: 0, conditional: 0, reject: 0, abstain: 0, failed: 0 };
  const conditionEntries = [];
  const winOverEntries = [];
  const blockerEntries = [];

  for (const ballot of ballots) {
    switch (ballot.vote) {
      case VOTES.APPROVE:
        counts.approve++;
        break;
      case VOTES.CONDITIONAL:
        counts.conditional++;
        break;
      case VOTES.REJECT:
        counts.reject++;
        break;
      case VOTES.ABSTAIN:
        counts.abstain++;
        break;
      default:
        counts.failed++;
    }
    const approving = ballot.vote === VOTES.APPROVE || ballot.vote === VOTES.CONDITIONAL;
    const target = approving ? conditionEntries : ballot.vote === VOTES.REJECT ? winOverEntries : null;
    for (const text of ballot.conditions ?? []) target?.push({ text, by: ballot.memberId });
    for (const text of ballot.blockers ?? []) blockerEntries.push({ text, by: ballot.memberId });
  }

  const approvals = counts.approve + counts.conditional;
  const voters = approvals + counts.reject;
  const present = voters + counts.abstain;
  const quorum = Math.ceil(seats / 2);
  const approvalRate = voters ? approvals / voters : 0;
  const conditions = mergeSimilar(conditionEntries);
  const winOver = mergeSimilar(winOverEntries);
  const blockers = mergeSimilar(blockerEntries);

  const needed =
    rule === "unanimous" ? voters : rule === "supermajority" ? Math.ceil((2 * voters) / 3) : Math.floor(voters / 2) + 1;

  let passed = false;
  let outcome;
  let reason;

  if (present < quorum || voters === 0) {
    outcome = OUTCOMES.NO_QUORUM;
    reason =
      voters === 0 && present >= quorum
        ? "Nobody voted for or against the project."
        : `Only ${present} of ${seats} seats cast a usable ballot; at least ${quorum} are needed for a decision.`;
  } else {
    passed = approvals >= needed;
    reason = `${approvals} of ${voters} votes cast were in favour (${Math.round(approvalRate * 100)}%); the ${RULES[rule].label.toLowerCase()} rule needs ${needed}.`;
    if (veto && blockers.length) {
      passed = false;
      reason += ` Veto is on and ${blockers.length === 1 ? "a blocking concern was" : `${blockers.length} blocking concerns were`} raised, so the project stops until resolved.`;
    }
    if (passed) {
      const hasConditions = counts.conditional > 0 || conditions.length > 0 || blockers.length > 0;
      outcome = hasConditions ? OUTCOMES.GO_WITH_CONDITIONS : OUTCOMES.GO;
    } else {
      outcome = OUTCOMES.NO_GO;
    }
  }

  return {
    rule,
    veto,
    seats,
    counts,
    approvals,
    voters,
    present,
    quorum,
    needed,
    approvalRate,
    passed,
    outcome,
    reason,
    conditions,
    winOver,
    blockers,
  };
}

export const OUTCOME_LABELS = Object.freeze({
  GO: "GO",
  GO_WITH_CONDITIONS: "GO WITH CONDITIONS",
  NO_GO: "NO-GO",
  NO_QUORUM: "NO DECISION (no quorum)",
});

export const VOTE_LABELS = Object.freeze({
  APPROVE: "Approve",
  APPROVE_WITH_CONDITIONS: "Approve with conditions",
  REJECT: "Reject",
  ABSTAIN: "Abstain",
});
