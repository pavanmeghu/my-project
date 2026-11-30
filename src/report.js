// Turn a finished session into minutes people can read, share and keep.

import { OUTCOME_LABELS, RULES, VOTE_LABELS } from "./tally.js";

export function titleOf(result) {
  const { title, description } = result.project;
  return title?.trim() || description.trim().replace(/\s+/g, " ").slice(0, 70);
}

export function fileSlug(result) {
  const base =
    titleOf(result)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "council";
  return `${result.startedAt.slice(0, 10)}-${base}`;
}

export function roleOf(result, id) {
  return result.members.find((m) => m.id === id)?.role ?? id;
}

export function countsLine(tally) {
  const c = tally.counts;
  const parts = [`Approve ${c.approve}`, `Approve with conditions ${c.conditional}`, `Reject ${c.reject}`, `Abstain ${c.abstain}`];
  if (c.failed) parts.push(`No usable ballot ${c.failed}`);
  return parts.join(" · ");
}

export function ruleLine(options) {
  const rule = RULES[options.rule] ?? RULES.majority;
  return `${rule.label} (${rule.text})${options.veto ? ", veto on" : ""}`;
}

const cell = (value) =>
  String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\s*\n\s*/g, " ");

const by = (result, ids) => (ids?.length ? ` _(${ids.map((id) => roleOf(result, id)).join(", ")})_` : "");

export function buildMarkdown(result) {
  const { tally, scribe, project, members } = result;
  const L = [];

  L.push(`# Round Table Resolution: ${titleOf(result)}`, "");
  if (result.demo) {
    L.push("> **Demo run.** This session was simulated with placeholder text. It is not real AI output and must not be used for a real decision.", "");
  }
  if (result.aborted) L.push("> **Stopped early.** The session was stopped before the vote finished, so this record is incomplete.", "");

  if (tally) {
    L.push(`## Decision: ${OUTCOME_LABELS[tally.outcome]}`, "", `${countsLine(tally)}`, "", `${tally.reason}`, "");
    L.push(`_Rule: ${ruleLine(result.options)}. ${members.length} seats, ${result.usage.calls} AI calls, ${new Date(result.startedAt).toUTCString()}._`, "");
  }

  L.push("## The project", "", project.description, "");
  if (project.context) L.push(`**Constraints and context:** ${project.context}`, "");

  if (scribe?.ok) {
    L.push("## Summary", "", scribe.summary, "");
    if (scribe.strengths.length) L.push("### What the table sees as strengths", "", ...scribe.strengths.map((s) => `- ${s.point}${by(result, s.backedBy)}`), "");
    if (scribe.concerns.length) L.push("### What the table is worried about", "", ...scribe.concerns.map((s) => `- ${s.point}${by(result, s.backedBy)}`), "");
    if (scribe.risks.length) {
      L.push("### Key risks and how to handle them", "", "| Risk | Mitigation | Owner |", "| --- | --- | --- |");
      for (const r of scribe.risks) L.push(`| ${cell(r.risk)} | ${cell(r.mitigation)} | ${r.owner ? cell(roleOf(result, r.owner)) : ""} |`);
      L.push("");
    }
    if (scribe.actionPlan.length) {
      L.push("### Action plan", "");
      scribe.actionPlan.forEach((a, i) => L.push(`${i + 1}. ${a.step}${a.owner ? ` — **${roleOf(result, a.owner)}**` : ""}${a.when ? ` (${a.when})` : ""}`));
      L.push("");
    }
    if (scribe.openQuestions.length) L.push("### Open questions", "", ...scribe.openQuestions.map((q) => `- ${q}`), "");
  } else if (scribe && !scribe.skipped) {
    L.push("## Summary", "", `_The Scribe could not write the minutes (${scribe.error}). The record below is complete._`, "");
  }

  if (tally?.conditions.length) {
    L.push("## Conditions set by the approving seats", "", ...tally.conditions.map((c) => `- ${c.text}${by(result, c.by)}`), "");
  }
  if (tally?.blockers.length) {
    L.push("## Blocking concerns (clear before launch)", "", ...tally.blockers.map((c) => `- ${c.text}${by(result, c.by)}`), "");
  }
  if (tally?.winOver.length) {
    L.push("## What would win over the seats that voted no", "", ...tally.winOver.map((c) => `- ${c.text}${by(result, c.by)}`), "");
  }

  if (result.dissent.length) {
    L.push("## Minority report (dissent on the record)", "");
    for (const d of result.dissent) {
      L.push(`- **${roleOf(result, d.memberId)}** voted ${VOTE_LABELS[d.vote] ?? d.vote}: ${d.reason}${d.note ? ` _For the record: ${d.note}_` : ""}`);
    }
    L.push("");
  }

  L.push("## Votes by seat", "", "| Seat | AI model | Opening | After discussion | Final vote |", "| --- | --- | --- | --- | --- |");
  for (const m of members) {
    const vote = result.ballots[m.id]?.vote;
    L.push(
      `| ${m.emoji} ${cell(m.role)} | ${cell(m.model)} | ${result.openings[m.id]?.stance ?? "-"} | ${result.discussions[m.id]?.stance ?? "-"} | ${vote ? (VOTE_LABELS[vote] ?? vote) : "no ballot"} |`,
    );
  }
  L.push("");

  L.push("## Appendix: what each seat said", "");
  for (const m of members) {
    const o = result.openings[m.id];
    const d = result.discussions[m.id];
    const b = result.ballots[m.id];
    L.push(`### ${m.emoji} ${m.role}`, "", `_AI: ${m.model}_`, "");
    if (o) {
      L.push(`**Opening (${o.stance}, confidence ${o.confidence}%):** ${o.headline}`, "");
      if (o.pros.length) L.push(...o.pros.map((x) => `- Pro: ${x}`));
      if (o.cons.length) L.push(...o.cons.map((x) => `- Con: ${x}`));
      if (o.mustAsk.length) L.push(...o.mustAsk.map((x) => `- Needs answered: ${x}`));
      if (o.redLines.length) L.push(...o.redLines.map((x) => `- Red line: ${x}`));
      L.push("");
    }
    if (d) {
      L.push(`**Discussion (now ${d.stance}${d.changedMind ? ", changed mind" : ""}):** ${d.proposal}`, "");
      for (const a of d.agreeWith) L.push(`- Agrees with ${roleOf(result, a.member)}: ${a.text}`);
      for (const c of d.challenge) L.push(`- Challenges ${roleOf(result, c.member)}: ${c.text}`);
      for (const a of d.answers) L.push(`- Answers ${roleOf(result, a.member)}: ${a.text}`);
      L.push("");
    }
    if (b) {
      L.push(`**Final vote: ${VOTE_LABELS[b.vote] ?? b.vote}** (confidence ${b.confidence}%). ${b.reason}`, "");
      if (b.conditions.length) L.push(...b.conditions.map((x) => `- Condition: ${x}`));
      if (b.blockers.length) L.push(...b.blockers.map((x) => `- Blocker: ${x}`));
      if (b.note) L.push(`- For the record: ${b.note}`);
      L.push("");
    }
    for (const e of result.errors.filter((e) => e.memberId === m.id)) L.push(`> Round ${e.round}: this seat could not answer (${e.message})`, "");
  }

  L.push(
    "---",
    "_The seats are AI simulations of professional mindsets, not real professionals. This is a thinking aid, not legal, medical or financial advice. The decision and the responsibility stay with you._",
    "",
  );
  return L.join("\n");
}

export const buildJson = (result) => JSON.stringify(result, null, 2);
