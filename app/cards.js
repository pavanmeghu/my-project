// Renderers for what the seats said, how they voted and the final resolution.
// Every string from a model goes in as a text node (see dom.js), so none of it can inject markup.

import { countsLine, roleOf, ruleLine } from "../src/report.js";
import { OUTCOME_LABELS, VOTE_LABELS } from "../src/tally.js";
import { formatCost, formatTokens, h } from "./dom.js";

const STANCE_LABEL = { SUPPORT: "Supports", CONDITIONAL: "Conditional", OPPOSE: "Opposes" };
const STANCE_CLASS = { SUPPORT: "support", CONDITIONAL: "conditional", OPPOSE: "oppose" };
const VOTE_CLASS = { APPROVE: "approve", APPROVE_WITH_CONDITIONS: "conditional", REJECT: "reject", ABSTAIN: "abstain" };
const TONES = { GO: "go", GO_WITH_CONDITIONS: "conditions", NO_GO: "nogo", NO_QUORUM: "none" };

export const stanceChip = (stance, confidence) =>
  h("span", { class: `chip stance-${STANCE_CLASS[stance] ?? "conditional"}` }, STANCE_LABEL[stance] ?? stance, confidence == null ? null : ` · ${confidence}%`);

export const voteChip = (vote, confidence) =>
  h("span", { class: `chip vote-${VOTE_CLASS[vote] ?? "abstain"}` }, VOTE_LABELS[vote] ?? vote, confidence == null ? null : ` · ${confidence}%`);

const modelLine = (data, member) =>
  data?.fellBackFrom ? `${data.model} (fallback: ${data.fellBackFrom} was unavailable)` : (data?.model ?? member.model);

function head(member, chip, data) {
  return h(
    "header",
    { class: "msg-head" },
    h("span", { class: "avatar sm", "aria-hidden": "true" }, member.emoji),
    h("div", { class: "who" }, h("strong", {}, member.role), h("span", { class: "model" }, modelLine(data, member))),
    chip,
  );
}

const items = (list) => h("ul", {}, list.map((text) => h("li", {}, text)));

export function roundHeading(round, name) {
  return h("h3", { class: "round-heading" }, h("span", {}, `Round ${round}`), name);
}

export function openingCard(member, o) {
  return h(
    "article",
    { class: "msg", dataset: { member: member.id, round: "1" } },
    head(member, stanceChip(o.stance, o.confidence), o),
    o.headline ? h("p", { class: "headline" }, o.headline) : null,
    h(
      "div",
      { class: "cols" },
      o.pros.length ? h("div", { class: "pros" }, h("h4", {}, "Pros"), items(o.pros)) : null,
      o.cons.length ? h("div", { class: "cons" }, h("h4", {}, "Cons"), items(o.cons)) : null,
    ),
    o.mustAsk.length ? h("p", { class: "aside" }, h("strong", {}, "Needs answered: "), o.mustAsk.join(" · ")) : null,
    o.redLines.length ? h("p", { class: "aside warn" }, h("strong", {}, "Red line: "), o.redLines.join(" · ")) : null,
  );
}

export function discussionCard(member, d, roleName) {
  const rows = (list, verb) => list.map((item) => h("li", {}, h("strong", {}, `${verb} ${roleName(item.member)}: `), item.text));
  const exchanges = [...rows(d.agreeWith, "Agrees with"), ...rows(d.challenge, "Challenges"), ...rows(d.answers, "Answers")];
  return h(
    "article",
    { class: "msg", dataset: { member: member.id, round: "2" } },
    head(member, stanceChip(d.stance), d),
    d.changedMind ? h("p", { class: "aside" }, "Changed their mind after hearing the table.") : null,
    d.proposal ? h("p", { class: "headline" }, h("span", { class: "label" }, "Proposal "), d.proposal) : null,
    exchanges.length ? h("ul", { class: "exchange" }, exchanges) : null,
  );
}

export function ballotCard(member, b) {
  return h(
    "article",
    { class: "msg", dataset: { member: member.id, round: "3" } },
    head(member, voteChip(b.vote, b.confidence), b),
    b.reason ? h("p", { class: "headline" }, b.reason) : null,
    b.conditions.length ? h("div", { class: "aside" }, h("strong", {}, "Conditions"), items(b.conditions)) : null,
    b.blockers.length ? h("div", { class: "aside warn" }, h("strong", {}, "Blocking concerns"), items(b.blockers)) : null,
    b.note ? h("p", { class: "aside" }, h("strong", {}, "For the record: "), b.note) : null,
  );
}

export const errorCard = (member, round, message) =>
  h(
    "article",
    { class: "msg error", dataset: { member: member.id, round: String(round) } },
    head(member, h("span", { class: "chip vote-abstain" }, "No answer"), null),
    h("p", { class: "aside" }, message),
  );

export const ballotLine = (member) => h("p", { class: "ballot-line" }, `🗳️ ${member.role} has cast a ballot`);

// ------------------------------------------------------------------ votes tab

function tallyBar(tally) {
  const c = tally.counts;
  const parts = [
    ["approve", "Approve", c.approve],
    ["conditional", "Approve with conditions", c.conditional],
    ["reject", "Reject", c.reject],
    ["abstain", "Abstain", c.abstain],
    ["failed", "No ballot", c.failed],
  ];
  const segments = parts
    .filter(([, , n]) => n > 0)
    .map(([cls, label, n]) => {
      const segment = h("span", { class: `seg ${cls}`, title: `${label}: ${n}` }, String(n));
      segment.style.flex = `${n} 1 0`;
      return segment;
    });
  return h(
    "div",
    { class: "tally" },
    h("div", { class: "tally-bar", role: "img", "aria-label": countsLine(tally) }, segments),
    h(
      "ul",
      { class: "tally-legend" },
      parts.map(([cls, label, n]) => h("li", {}, h("i", { class: `dot ${cls}` }), `${label} ${n}`)),
    ),
  );
}

export function renderVotes(panel, view) {
  panel.replaceChildren();
  const tally = view?.tally;
  if (!tally) {
    panel.append(h("p", { class: "empty" }, "The votes appear here once everyone has voted. Ballots stay secret until all of them are in."));
    return;
  }
  const step = (label, chip) => h("span", { class: "step" }, h("small", {}, label), chip);
  const rows = view.members.map((m) => {
    const o = view.openings[m.id];
    const d = view.discussions[m.id];
    const b = view.ballots[m.id];
    return h(
      "tr",
      {},
      h("td", { class: "seat-cell" }, h("span", { class: "avatar sm", "aria-hidden": "true" }, m.emoji), h("div", {}, h("strong", {}, m.role), h("span", { class: "model" }, b?.model ?? m.model))),
      h(
        "td",
        { class: "journey" },
        step("Opening", o ? stanceChip(o.stance) : h("span", { class: "chip vote-abstain" }, "none")),
        step("After talk", d ? stanceChip(d.stance) : h("span", { class: "chip vote-abstain" }, "none")),
        step("Final vote", b ? voteChip(b.vote) : h("span", { class: "chip vote-abstain" }, "no ballot")),
      ),
      h(
        "td",
        { class: "reason" },
        b?.reason ?? "",
        b?.conditions.length ? h("div", { class: "mini" }, h("strong", {}, "Conditions: "), b.conditions.join(" · ")) : null,
        b?.blockers.length ? h("div", { class: "mini warn" }, h("strong", {}, "Blocking: "), b.blockers.join(" · ")) : null,
      ),
    );
  });
  panel.append(
    tallyBar(tally),
    h("p", { class: "tally-rule" }, `${ruleLine(view.options)}. ${tally.reason}`),
    h("div", { class: "table-scroll" }, h("table", { class: "votes" }, h("thead", {}, h("tr", {}, h("th", {}, "Seat"), h("th", {}, "How their view moved"), h("th", {}, "Why"))), h("tbody", {}, rows))),
  );
}

// ------------------------------------------------------------------ resolution tab

const block = (title, ...children) => h("section", { class: "block" }, h("h4", {}, title), ...children);
const by = (ids, role) => (ids?.length ? h("span", { class: "by" }, ids.map(role).join(", ")) : null);

function pointBlock(title, points, role) {
  if (!points?.length) return null;
  return block(title, h("ul", { class: "points" }, points.map((p) => h("li", {}, p.point, by(p.backedBy, role)))));
}

export function renderResolution(panel, view, handlers) {
  panel.replaceChildren();
  const tally = view?.tally;
  if (!tally) {
    panel.append(
      h(
        "p",
        { class: "empty" },
        view?.aborted
          ? "The session was stopped before the vote finished, so there is no decision. Everything collected so far is on the Discussion tab."
          : "The decision and the minutes appear here once all the votes are counted.",
      ),
    );
    return;
  }

  const role = (id) => roleOf(view, id);
  const scribe = view.scribe;
  const parts = [
    h(
      "section",
      { class: `verdict tone-${TONES[tally.outcome]}` },
      h("p", { class: "verdict-kicker" }, "The table's decision"),
      h("h3", {}, OUTCOME_LABELS[tally.outcome]),
      h("p", { class: "verdict-counts" }, countsLine(tally)),
      h("p", { class: "verdict-reason" }, tally.reason),
    ),
    view.demo ? h("p", { class: "banner" }, "Demo run: simulated placeholder text, not real AI output. Do not use it for a real decision.") : null,
    view.aborted ? h("p", { class: "banner warn" }, "This session was stopped early, so the record is incomplete.") : null,
  ];

  if (scribe?.ok) {
    parts.push(block("Summary", h("p", { class: "summary" }, scribe.summary)));
    parts.push(pointBlock("What the table sees as strengths", scribe.strengths, role));
    parts.push(pointBlock("What the table is worried about", scribe.concerns, role));
    if (scribe.risks.length) {
      parts.push(
        block(
          "Key risks and how to handle them",
          h(
            "div",
            { class: "table-scroll" },
            h(
              "table",
              { class: "plain" },
              h("thead", {}, h("tr", {}, h("th", {}, "Risk"), h("th", {}, "Mitigation"), h("th", {}, "Owner"))),
              h("tbody", {}, scribe.risks.map((r) => h("tr", {}, h("td", {}, r.risk), h("td", {}, r.mitigation), h("td", {}, r.owner ? role(r.owner) : "")))),
            ),
          ),
        ),
      );
    }
    if (scribe.actionPlan.length) {
      parts.push(
        block(
          "Action plan",
          h(
            "ol",
            { class: "steps" },
            scribe.actionPlan.map((a) => h("li", {}, a.step, a.owner ? h("span", { class: "owner" }, role(a.owner)) : null, a.when ? h("span", { class: "when" }, a.when) : null)),
          ),
        ),
      );
    }
    if (scribe.openQuestions.length) parts.push(block("Open questions", h("ul", { class: "points" }, scribe.openQuestions.map((q) => h("li", {}, q)))));
  } else if (scribe && !scribe.skipped) {
    parts.push(h("p", { class: "banner warn" }, `The Scribe could not write the minutes (${scribe.error}). The votes and every statement are still complete.`));
  }

  const attributed = (title, list) => (list.length ? block(title, h("ul", { class: "points" }, list.map((c) => h("li", {}, c.text, by(c.by, role))))) : null);
  parts.push(attributed("Conditions set by the approving seats", tally.conditions));
  parts.push(attributed("Blocking concerns: clear these before launch", tally.blockers));
  parts.push(attributed("What would win over the seats that voted no", tally.winOver));

  if (view.dissent.length) {
    parts.push(
      block(
        "Minority report: dissent on the record",
        h(
          "ul",
          { class: "points" },
          view.dissent.map((d) =>
            h("li", {}, h("strong", {}, role(d.memberId)), ` voted ${VOTE_LABELS[d.vote] ?? d.vote}. ${d.reason}`, d.note ? h("em", {}, ` For the record: ${d.note}`) : null),
          ),
        ),
      ),
    );
  }

  const u = view.usage;
  const cost = formatCost(u.cost);
  parts.push(
    h(
      "p",
      { class: "usage" },
      view.demo
        ? "Demo run: no real AI was used."
        : `${u.calls} AI calls · ${formatTokens(u.promptTokens)} tokens in, ${formatTokens(u.completionTokens)} out${cost ? ` · cost ${cost} as reported by the provider` : ""}`,
    ),
    h(
      "div",
      { class: "actions export" },
      h("button", { type: "button", class: "btn primary", onclick: handlers.copy }, "Copy the minutes"),
      h("button", { type: "button", class: "btn", onclick: handlers.downloadMd }, "Download .md"),
      h("button", { type: "button", class: "btn", onclick: handlers.downloadJson }, "Download .json"),
      h("button", { type: "button", class: "btn", onclick: handlers.print }, "Print / save as PDF"),
    ),
  );

  panel.append(...parts.filter(Boolean));
}
