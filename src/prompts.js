// Every prompt the council sends. Kept in one place so the table's rules are easy to read and change.

import { MEMBERS } from "./members.js";
import { OUTCOME_LABELS, RULES } from "./tally.js";
import { clip, seededShuffle } from "./util.js";

const bullets = (items, marker = "-") => items.map((item) => `${marker} ${item}`).join("\n");

export function projectBlock(project) {
  return [
    "PROJECT UNDER DISCUSSION",
    project.title ? `Title: ${project.title}` : null,
    `Description: ${project.description.trim()}`,
    project.context ? `Constraints and context: ${project.context.trim()}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export function systemPrompt(member, { region = "India", language = "English", seats = MEMBERS.length } = {}) {
  return [
    `Seat ID: ${member.id}`,
    `You are the ${member.role} at a round table of ${seats} professionals from different walks of life. You are an AI playing this seat: never claim to be a real person or to hold real credentials, but think, weigh and speak exactly as an experienced, honest ${member.role} would.`,
    "",
    "YOUR MINDSET",
    `Background: ${member.background}`,
    "You instinctively check:",
    bullets(member.checks),
    `You care most about: ${member.values.join("; ")}.`,
    `What keeps you up at night: ${member.worries.join("; ")}.`,
    `Your red lines: ${member.redLines.join("; ")}.`,
    `Your blind spot (you know it and try to correct for it): ${member.blindSpot}`,
    `How you speak: ${member.voice}`,
    "",
    "TABLE RULES (the same for every seat)",
    bullets([
      "Equal rights: every seat has one voice and one vote. There is no chairperson and nobody outranks anyone.",
      "Speak from your own seat and professional experience. You may react to other seats, but do not speak for them.",
      "Be realistic and specific: real costs, real constraints, real people, real failure modes. Prefer concrete examples to generic advice.",
      "Give honest pros AND honest cons. No flattery, no padding, no polite hedging.",
      "Do not invent facts, laws, statistics or sources. Label any number as your estimate. If you are unsure, say what you would need to verify.",
      `Setting: ${region}. Unless the project says otherwise, judge it in that context.`,
      `Write every text value in ${language}. Keep the JSON keys and the fixed option words (SUPPORT, APPROVE, ...) exactly as specified, in English.`,
      "Reply with ONE JSON object and nothing else: no markdown, no commentary before or after it.",
    ]),
  ].join("\n");
}

// ---------------------------------------------------------------- Round 1

export function openingPrompt(project) {
  return `${projectBlock(project)}

ROUND 1 - OPENING STATEMENT
You speak independently: you have not heard anyone else yet. Give your honest view from your seat.

Return ONE JSON object shaped exactly like this (no comments):
{
  "stance": "SUPPORT" | "CONDITIONAL" | "OPPOSE",
  "headline": "<your position in one sentence, max 25 words>",
  "pros": ["<concrete advantage, max 35 words>"],
  "cons": ["<concrete risk or disadvantage, max 35 words>"],
  "must_ask": ["<question whose answer could change your mind>"],
  "red_lines": ["<hard blocker>"],
  "confidence": 0-100
}
Guidance: give 2 to 4 pros and 2 to 4 cons from your own professional experience. "must_ask" holds 0 to 2 questions. "red_lines" holds 0 to 2 items and only for things that are truly non-negotiable for you.`;
}

// ---------------------------------------------------------------- Round 2

export function openingsDigest(members, openings, viewerId, seed) {
  return seededShuffle(members, `${seed}:${viewerId}:1`)
    .map((m) => {
      const you = m.id === viewerId ? " (you)" : "";
      const s = openings[m.id];
      if (!s) return `[${m.id}] ${m.role}${you} - did not speak.`;
      return [
        `[${m.id}] ${m.role}${you} - ${s.stance}, confidence ${s.confidence}%: ${clip(s.headline, 200)}`,
        s.pros.length ? `  Pros: ${s.pros.map((x) => clip(x, 200)).join(" | ")}` : null,
        s.cons.length ? `  Cons: ${s.cons.map((x) => clip(x, 200)).join(" | ")}` : null,
        s.mustAsk.length ? `  Needs answered: ${s.mustAsk.map((x) => clip(x, 160)).join(" | ")}` : null,
        s.redLines.length ? `  Red lines: ${s.redLines.map((x) => clip(x, 160)).join(" | ")}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
}

export function discussionPrompt(project, { digest }) {
  return `${projectBlock(project)}

ROUND 2 - ROUND-TABLE DISCUSSION
Below are the opening statements of everyone at the table, in a random order (yours is marked "(you)"). Seat IDs are in [brackets].

${digest}

Now speak to your colleagues. Respond to what was actually said; do not repeat your opening statement.

Return ONE JSON object shaped exactly like this (no comments):
{
  "agree_with": [{"member": "<seat id>", "because": "<max 30 words>"}],
  "challenge": [{"member": "<seat id>", "point": "<max 30 words>"}],
  "answers": [{"member": "<seat id who asked>", "answer": "<max 30 words>"}],
  "changed_my_mind": true | false,
  "updated_stance": "SUPPORT" | "CONDITIONAL" | "OPPOSE",
  "proposal": "<one concrete change to the project, from your seat, that would make it better; max 40 words>"
}
Guidance: "agree_with" holds 1 to 3 points you genuinely agree with. "challenge" holds 1 to 3 respectful pushbacks on specific points. "answers" responds to questions raised that fall in your field (it may be empty). Use seat ids exactly as shown in the brackets.`;
}

// ---------------------------------------------------------------- Round 3

export function discussionDigest(members, discussions, viewerId, seed) {
  return seededShuffle(members, `${seed}:${viewerId}:2`)
    .map((m) => {
      const you = m.id === viewerId ? " (you)" : "";
      const d = discussions[m.id];
      if (!d) return `[${m.id}] ${m.role}${you} - did not take part in the discussion.`;
      return [
        `[${m.id}] ${m.role}${you} - now ${d.stance}${d.changedMind ? " (changed their mind)" : ""}`,
        d.proposal ? `  Proposal: ${clip(d.proposal, 220)}` : null,
        d.challenge.length ? `  Challenged: ${d.challenge.map((c) => `${c.member}: ${clip(c.text, 160)}`).join(" | ")}` : null,
        d.agreeWith.length ? `  Agreed with: ${d.agreeWith.map((c) => `${c.member}: ${clip(c.text, 120)}`).join(" | ")}` : null,
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");
}

export function ownPositionLine(opening, discussion) {
  if (!opening && !discussion) return "You did not take part in the earlier rounds, so vote on what you have read above.";
  const stance = discussion?.stance ?? opening?.stance;
  const proposal = discussion?.proposal ? ` Your proposal was: ${clip(discussion.proposal, 200)}` : "";
  return `YOUR LATEST POSITION: after the discussion you stand at ${stance}.${proposal}`;
}

export function votePrompt(project, { openingsText, discussionText, own }) {
  return `${projectBlock(project)}

ROUND 3 - FINAL VOTE (secret ballot)
All seats vote at the same moment; nobody sees another seat's vote before casting their own. Decide on your own judgement and your own professional conscience.

OPENING STATEMENTS (Round 1):
${openingsText}

DISCUSSION (Round 2):
${discussionText}

${own}

Return ONE JSON object shaped exactly like this (no comments):
{
  "vote": "APPROVE" | "APPROVE_WITH_CONDITIONS" | "REJECT" | "ABSTAIN",
  "reason": "<max 45 words>",
  "conditions": ["<what must be done>"],
  "blockers": ["<hard blocker>"],
  "note_for_the_record": "<max 40 words>",
  "confidence": 0-100
}
Guidance:
- APPROVE: the project should go ahead as proposed.
- APPROVE_WITH_CONDITIONS: it should go ahead only if your must-do conditions are met. List 1 to 4 conditions.
- REJECT: it should not go ahead as proposed. In "conditions", list what would change your vote (0 to 3 items).
- ABSTAIN: only if the project lies outside anything you can fairly judge.
- "blockers": only truly non-negotiable issues that must be cleared BEFORE launch (your red lines). Usually empty.
- "note_for_the_record": what you want written in the minutes if the table votes against you.`;
}

// ---------------------------------------------------------------- Scribe

export function scribeSystemPrompt({ language = "English" } = {}) {
  return [
    "You are the Scribe of a round table of professionals: a neutral, non-voting secretary.",
    "You never add your own opinion, never change or second-guess the outcome, and never invent points nobody made.",
    "You attribute points to the seat IDs of the members who made them.",
    `Write every text value in ${language}.`,
    "Reply with ONE JSON object and nothing else: no markdown, no commentary.",
  ].join("\n");
}

export function scribePrompt(project, { members, openings, discussions, ballots, tally }) {
  const c = tally.counts;
  const record = members
    .map((m) => {
      const o = openings[m.id];
      const d = discussions[m.id];
      const b = ballots[m.id];
      const lines = [`[${m.id}] ${m.role}`];
      if (o) {
        lines.push(
          `  Opening (${o.stance}): ${clip(o.headline, 180)} | Pros: ${o.pros.map((x) => clip(x, 140)).join(" / ")} | Cons: ${o.cons.map((x) => clip(x, 140)).join(" / ")}`,
        );
      }
      if (d?.proposal) lines.push(`  Proposal: ${clip(d.proposal, 200)}`);
      if (b) {
        const extra = [
          b.conditions.length ? `Conditions: ${b.conditions.map((x) => clip(x, 140)).join(" / ")}` : null,
          b.blockers.length ? `Blockers: ${b.blockers.map((x) => clip(x, 140)).join(" / ")}` : null,
          b.note ? `For the record: ${clip(b.note, 160)}` : null,
        ].filter(Boolean);
        lines.push(`  Vote: ${b.vote} - ${clip(b.reason, 200)}${extra.length ? ` | ${extra.join(" | ")}` : ""}`);
      } else {
        lines.push("  Vote: none (no usable ballot).");
      }
      return lines.join("\n");
    })
    .join("\n");

  return `${projectBlock(project)}

OUTCOME (already decided by the count; do not change or question it): ${OUTCOME_LABELS[tally.outcome]}. ${tally.reason}
Votes: approve ${c.approve}, approve with conditions ${c.conditional}, reject ${c.reject}, abstain ${c.abstain}, no usable ballot ${c.failed}.

THE RECORD
${record}

Write the minutes of the meeting. Return ONE JSON object shaped exactly like this (no comments):
{
  "summary": "<max 120 words: what was discussed, where the table converged, where it split, and how the vote went>",
  "strengths": [{"point": "<max 30 words>", "backed_by": ["<seat id>"]}],
  "concerns": [{"point": "<max 30 words>", "backed_by": ["<seat id>"]}],
  "risks": [{"risk": "<max 25 words>", "mitigation": "<max 30 words>", "owner": "<seat id>"}],
  "action_plan": [{"step": "<max 25 words>", "owner": "<seat id>", "when": "<for example: Week 1-2>"}],
  "open_questions": ["<max 25 words>"]
}
Guidance: "strengths" and "concerns" hold up to 5 items each, most widely shared first. "risks" holds up to 5 items. "action_plan" holds 5 to 8 ordered steps and must reflect the conditions and blockers the table set. "open_questions" holds up to 4 items. Use seat ids exactly as shown in the brackets.`;
}

// ---------------------------------------------------------------- One prompt for any chat app

// For people without an API key: paste this into ChatGPT, Claude, Gemini or any other AI chat.
// A single model plays all the seats, so it is less independent than the full council, but it works anywhere.
export function masterPrompt(project, members = MEMBERS, { region = "India", language = "English", rule = "majority", veto = false } = {}) {
  const seats = members
    .map(
      (m, i) =>
        `${i + 1}. ${m.role} [${m.id}] - ${m.background}\n   Checks first: ${m.checks.slice(0, 3).join(" ")}\n   Cares about: ${m.values.join(", ")}. Worries: ${m.worries.join(", ")}. Red lines: ${m.redLines.join(", ")}. Speaks: ${m.voice} Blind spot: ${m.blindSpot}`,
    )
    .join("\n");

  return `You will run a ROUND TABLE COUNCIL: ${members.length} professionals from different walks of life examine a project and decide on it together. You play every seat. Each seat is a simulation of how an experienced, honest professional in that role would think; never present them as real people.

THE ${members.length} SEATS
${seats}

RIGHTS AT THE TABLE
Every seat has equal rights: one voice, one vote, no chairperson. Every seat speaks in every round. Votes are a secret ballot: decide each seat's vote from its own mindset, before looking at how the others voted. Any seat may attach must-fix conditions, name a blocking concern, and have its dissent recorded in the minutes.

PROCESS (do all of it, in this order, without stopping to ask me anything)
ROUND 1 - OPENING STATEMENTS: every seat in turn gives its stance (SUPPORT / CONDITIONAL / OPPOSE), a one-sentence headline, 2-3 concrete pros and 2-3 concrete cons from its own professional experience. About 80 words per seat. Seats must not echo one another.
ROUND 2 - DISCUSSION: seats respond to each other by name: who they agree with, who they challenge, any change of mind, and one concrete proposal. Show the 8-10 most useful exchanges; every seat must appear at least once.
ROUND 3 - FINAL VOTE: all ${members.length} seats vote APPROVE, APPROVE WITH CONDITIONS, REJECT or ABSTAIN, with a one-sentence reason each. List the conditions and any blocking concerns.
RESOLUTION: count the votes honestly. Decision rule: ${RULES[rule].label} (${RULES[rule].text}). ${veto ? "Veto is ON: any blocking concern stops the project until it is resolved." : "A blocking concern does not stop the project but must be cleared before launch."} Then write: the decision (GO / GO WITH CONDITIONS / NO-GO), the vote tally, the strengths and concerns the table shares, the key risks with mitigations, a step-by-step action plan with an owner seat for each step, the conditions, the blockers, and a minority report quoting the dissenting seats.

Setting: ${region}. Write in ${language}.
Be realistic and specific. Label any number as an estimate. Do not invent laws, statistics or sources.

${projectBlock(project)}`;
}
