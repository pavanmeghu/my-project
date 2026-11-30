// Round Table Council: the web app. Runs entirely in the browser and talks straight to the AI service you choose.

import { ROUNDS, estimateCalls, runCouncil } from "../src/council.js";
import { MEMBERS, MEMBER_BY_ID } from "../src/members.js";
import { OPENROUTER_BASE_URL, PRESETS, SEAT_MODELS, resolveSeatModels } from "../src/models.js";
import { masterPrompt } from "../src/prompts.js";
import { createMockProvider, createProvider } from "../src/providers.js";
import { buildJson, buildMarkdown, countsLine, fileSlug, roleOf, titleOf } from "../src/report.js";
import { OUTCOME_LABELS } from "../src/tally.js";
import { clip } from "../src/util.js";
import { gatewayById, settingsForGateway } from "./gateways.js";
import { ballotCard, ballotLine, discussionCard, errorCard, openingCard, renderResolution, renderVotes, roundHeading } from "./cards.js";
import { $, $$, copyText, download, h, toast } from "./dom.js";
import { initSettings } from "./settings.js";
import { addHistory, loadDraft, loadHistory, loadKey, loadSettings, removeHistory, saveDraft, saveKey, saveSettings } from "./storage.js";
import { createTable } from "./table.js";

const DEMO_MODEL = "demo (simulated)";
const EXAMPLES = [
  {
    label: "Community library",
    title: "Village community library",
    description: "Open a small community library in our village using donated books and volunteer librarians, open every evening and on weekends.",
    context: "Budget about ₹2 lakh. The panchayat has offered a free room. No paid staff.",
  },
  {
    label: "Private clinic",
    title: "Private clinic in a small town",
    description: "Start a private general-practice clinic with a small diagnostic lab in a town of about 40,000 people.",
    context: "Own savings of ₹25 lakh. The nearest hospital is 30 km away. I would need a loan for lab equipment.",
  },
  {
    label: "Four-day school week",
    title: "Four-day school week",
    description: "Move our school to a four-day week with longer days on the other four days and a project-based learning day on Friday.",
    context: "600 students, classes 1 to 10. Many parents work six days a week.",
  },
  {
    label: "Food-delivery app",
    title: "Local food-delivery app",
    description: "Launch a food-delivery app for restaurants in a mid-sized city, charging restaurants 10% commission instead of the 25-30% the big platforms charge.",
    context: "Seed budget ₹40 lakh and a team of five. 150 restaurants have shown interest.",
  },
  {
    label: "Rooftop solar",
    title: "Rooftop solar for our housing society",
    description: "Install a shared rooftop solar plant for our 120-flat housing society to cut the common-area electricity bill.",
    context: "The society has ₹30 lakh in reserve. Roof space is about 8,000 sq ft. Residents are divided.",
  },
];

const ROUND_NOTE = [
  "Each seat speaks alone, without hearing the others.",
  "Seats respond to each other by name.",
  "Secret ballot: no vote is visible until every ballot is in.",
];

const VOTE_STATE = { APPROVE: "approve", APPROVE_WITH_CONDITIONS: "conditional", REJECT: "reject", ABSTAIN: "abstain" };
const OUTCOME_TONE = { GO: "go", GO_WITH_CONDITIONS: "conditions", NO_GO: "nogo", NO_QUORUM: "none" };

const state = {
  settings: loadSettings(),
  key: loadKey(),
  view: null, // the session on screen: the live record while running, the full result when finished
  status: "idle", // idle | running | done | stopped | error
  controller: null,
  progress: { round: 0, done: 0, total: MEMBERS.length },
};

const dom = {
  form: $("#agenda"),
  title: $("#f-title"),
  description: $("#f-description"),
  context: $("#f-context"),
  run: $("#btn-run"),
  stop: $("#btn-stop"),
  hint: $("#run-hint"),
  examples: $("#examples"),
  feed: $("#panel-discussion"),
  votes: $("#panel-votes"),
  resolution: $("#panel-resolution"),
  pill: $("#mode-pill"),
  tabs: $$('[role="tab"]'),
};

const table = createTable($("#table-wrap"), MEMBERS, { onSeatClick: openSeat, roster: $("#roster") });
const settingsDialog = initSettings({
  getSettings: () => state.settings,
  getKey: () => state.key,
  onSave: (settings, { key, remember }) => {
    state.settings = settings;
    state.key = key;
    saveSettings(settings);
    saveKey(key, remember);
    updateHint();
    updatePill();
    if (state.status === "idle") showIdleCenter();
    toast("Settings saved.");
  },
});

// ------------------------------------------------------------------ small helpers

const memberOf = (id) => state.view?.members.find((m) => m.id === id) ?? { ...MEMBER_BY_ID[id], model: "" };
const roleName = (id) => roleOf(state.view ?? { members: MEMBERS }, id);

function setHint(text, tone = "") {
  dom.hint.textContent = text;
  dom.hint.dataset.tone = tone;
}

function updateHint() {
  if (state.status === "running") return;
  const { provider, preset } = state.settings;
  if (provider === "demo") {
    setHint("Demo mode: no real AI is called and nothing leaves your device. The answers are simulated placeholders.");
  } else if (provider === "openrouter" && !state.key) {
    setHint("No API key yet. Open Settings to add one, or switch to Demo mode to see how the table works.");
  } else {
    const hint = provider === "openrouter" ? (PRESETS.find((p) => p.id === preset)?.hint ?? "") : "";
    setHint(`Runs ${estimateCalls()} AI calls (${MEMBERS.length} seats × 3 rounds, plus the Scribe). ${hint}`.trim());
  }
}

function updatePill() {
  const { provider } = state.settings;
  const text = provider === "demo" ? "Demo mode · simulated, not real AI" : provider === "openrouter" && !state.key ? "Add your API key" : "";
  dom.pill.hidden = !text;
  dom.pill.textContent = text;
  dom.pill.dataset.kind = provider === "demo" ? "demo" : "key";
}

function showIdleCenter() {
  const demo = state.settings.provider === "demo";
  table.setCenter({
    kicker: `${MEMBERS.length} seats · 1 table`,
    title: "Equal voices",
    sub: demo ? "Demo mode is on: simulated answers only." : "Put a project on the table and every seat will speak, debate and vote.",
    tone: demo ? "demo" : "",
  });
}

// Keep the newest card in view, but only if the reader is already following along.
function appendToFeed(...nodes) {
  const previous = dom.feed.lastElementChild;
  dom.feed.append(...nodes);
  if (!previous) return;
  const { bottom } = previous.getBoundingClientRect();
  if (bottom >= 0 && bottom <= window.innerHeight + 160) nodes.at(-1).scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function setTab(name) {
  for (const tab of dom.tabs) {
    const active = tab.id === `tab-${name}`;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    $(`#${tab.getAttribute("aria-controls")}`).hidden = !active;
  }
}

const emptyFeed = () => h("p", { class: "empty" }, "Nothing here yet. Put a project on the table and the seats will speak here, round by round.");

// ------------------------------------------------------------------ running a session

function runOptions(demo) {
  const s = state.settings;
  const common = { rule: s.rule, veto: s.veto, region: s.region, language: s.language, concurrency: s.concurrency };
  if (demo) return { ...common, preset: "single", singleModel: DEMO_MODEL, modelOverrides: {}, scribeModel: "" };
  const options = { ...common, preset: s.preset, singleModel: s.singleModel, modelOverrides: s.modelOverrides, scribeModel: s.scribeModel };
  // Another service does not know the built-in fallback model, so a seat whose own model is missing there uses the one for everyone.
  if (s.provider === "custom") options.fallbackModel = s.singleModel;
  return options;
}

function prepareProvider() {
  const s = state.settings;
  // A slower pace than the CLI's demo, so you can watch the seats light up one by one.
  if (s.provider === "demo") return { provider: createMockProvider({ delayMs: [250, 1100] }), options: runOptions(true) };
  if (s.provider === "openrouter") {
    if (!state.key) {
      settingsDialog.open("Add your OpenRouter API key to convene the council, or switch the connection to Demo mode to see how it works.");
      return null;
    }
    if (s.preset === "single" && !s.singleModel) {
      settingsDialog.open("The plan is “One model for everyone” but no model name is filled in. Type one, or choose another plan.");
      return null;
    }
    return { provider: createProvider({ baseUrl: OPENROUTER_BASE_URL, apiKey: state.key }), options: runOptions(false) };
  }
  if (!s.baseUrl || !s.singleModel) {
    settingsDialog.open("Enter the API address and the model name of your AI service.");
    return null;
  }
  // Free and local services rate-limit hard, so be more patient with them than with a paid one.
  return { provider: createProvider({ baseUrl: s.baseUrl, apiKey: state.key, retries: 6, backoffBaseMs: 2000 }), options: runOptions(false) };
}

function readProject() {
  const description = dom.description.value.trim();
  if (description.length < 15) {
    setHint("Describe the project in a sentence or two so the table has something to discuss.", "warn");
    dom.description.focus();
    return null;
  }
  return { title: dom.title.value.trim(), description, context: dom.context.value.trim() };
}

function liveView(project, provider, options) {
  const models = resolveSeatModels({ members: MEMBERS, preset: options.preset, singleModel: options.singleModel, overrides: options.modelOverrides });
  return {
    version: 1,
    id: null,
    startedAt: new Date().toISOString(),
    demo: provider.demo === true,
    project,
    options: { preset: options.preset, singleModel: options.singleModel, rule: options.rule, veto: options.veto, region: options.region, language: options.language },
    members: MEMBERS.map((m) => ({ id: m.id, role: m.role, short: m.short, emoji: m.emoji, model: models[m.id] })),
    openings: {},
    discussions: {},
    ballots: {},
    errors: [],
    tally: null,
    scribe: null,
    dissent: [],
    usage: { promptTokens: 0, completionTokens: 0, cost: 0, calls: 0 },
    aborted: false,
  };
}

function setRunning(running) {
  for (const field of [dom.title, dom.description, dom.context]) field.disabled = running;
  dom.run.hidden = running;
  dom.stop.hidden = !running;
  for (const chip of $$("button", dom.examples)) chip.disabled = running;
}

function roundCenter() {
  const { round, done, total } = state.progress;
  table.setCenter({
    kicker: `Round ${round} of ${ROUNDS.length}`,
    title: ROUNDS[round - 1].name,
    sub: `${done} of ${total} done. ${ROUND_NOTE[round - 1]}`,
    progress: { done, total },
    tone: "run",
  });
}

async function convene(event) {
  event.preventDefault();
  if (state.status === "running") return;
  const project = readProject();
  if (!project) return;
  const setup = prepareProvider();
  if (!setup) return;
  const { provider, options } = setup;

  state.view = liveView(project, provider, options);
  state.status = "running";
  state.controller = new AbortController();
  state.progress = { round: 1, done: 0, total: MEMBERS.length };

  dom.feed.replaceChildren();
  renderVotes(dom.votes, null);
  renderResolution(dom.resolution, null);
  table.setAll("idle");
  roundCenter();
  setRunning(true);
  setHint("The council is in session. You can stop it at any time; everything said so far is kept.");
  setTab("discussion");
  if (window.matchMedia("(max-width: 1000px)").matches) $("#table-wrap").scrollIntoView({ behavior: "smooth", block: "start" });

  try {
    const result = await runCouncil({ project, provider, options, signal: state.controller.signal, onEvent: handleEvent });
    finishRun(result);
  } catch (err) {
    failRun(err);
  }
}

function handleEvent(e) {
  const view = state.view;
  switch (e.type) {
    case "round-start":
      state.progress = { round: e.round, done: 0, total: e.total };
      table.setAll("idle");
      appendToFeed(roundHeading(e.round, e.name));
      roundCenter();
      break;

    case "member-start":
      table.setState(e.memberId, "thinking");
      break;

    case "member-done": {
      const member = memberOf(e.memberId);
      if (e.round === 1) {
        view.openings[e.memberId] = e.data;
        appendToFeed(openingCard(member, e.data));
        table.setState(e.memberId, "spoke");
      } else if (e.round === 2) {
        view.discussions[e.memberId] = e.data;
        appendToFeed(discussionCard(member, e.data, roleName));
        table.setState(e.memberId, "spoke");
      } else {
        view.ballots[e.memberId] = e.data; // kept out of sight until the ballots are opened
        appendToFeed(ballotLine(member));
        table.setState(e.memberId, "voted");
      }
      state.progress.done++;
      roundCenter();
      break;
    }

    case "member-error":
      view.errors.push({ round: e.round, memberId: e.memberId, message: e.message });
      appendToFeed(errorCard(memberOf(e.memberId), e.round, e.message));
      table.setState(e.memberId, "error");
      state.progress.done++;
      roundCenter();
      break;

    case "tally": {
      view.tally = e.tally;
      for (const m of MEMBERS) table.setState(m.id, VOTE_STATE[view.ballots[m.id]?.vote] ?? "error");
      appendToFeed(
        h("h3", { class: "round-heading" }, h("span", {}, "Round 3"), "Ballots opened"),
        ...MEMBERS.filter((m) => view.ballots[m.id]).map((m) => ballotCard(memberOf(m.id), view.ballots[m.id])),
      );
      renderVotes(dom.votes, view);
      table.setCenter({ kicker: "Votes counted", title: OUTCOME_LABELS[e.tally.outcome], sub: countsLine(e.tally), tone: OUTCOME_TONE[e.tally.outcome] });
      break;
    }

    case "scribe-start":
      table.setCenter({
        kicker: "Votes counted",
        title: OUTCOME_LABELS[view.tally.outcome],
        sub: "The Scribe is writing the minutes…",
        tone: OUTCOME_TONE[view.tally.outcome],
      });
      break;

    default:
  }
}

function resolutionHandlers() {
  return {
    copy: async () => toast((await copyText(buildMarkdown(state.view))) ? "Minutes copied." : "Could not copy. Use Download instead."),
    downloadMd: () => download(`${fileSlug(state.view)}.md`, buildMarkdown(state.view), "text/markdown"),
    downloadJson: () => download(`${fileSlug(state.view)}.json`, buildJson(state.view), "application/json"),
    print: () => {
      setTab("resolution");
      window.print();
    },
  };
}

function finishRun(result) {
  state.view = result;
  state.status = result.aborted ? "stopped" : "done";
  state.controller = null;
  setRunning(false);
  renderVotes(dom.votes, result);
  renderResolution(dom.resolution, result, resolutionHandlers());

  if (result.tally) {
    table.setCenter({ kicker: "The decision", title: OUTCOME_LABELS[result.tally.outcome], sub: countsLine(result.tally), tone: OUTCOME_TONE[result.tally.outcome] });
    setTab("resolution");
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } else {
    table.setCenter({ kicker: "Stopped", title: "Session stopped", sub: "Everything said so far is on the Discussion tab.", tone: "none" });
  }
  setHint(result.aborted ? "Stopped. What was said so far is kept." : "Done. Read the Resolution tab, or tap any seat to see what that member said.");
  if (result.tally || Object.keys(result.openings).length) addHistory(result);
}

const FAILURE_TITLE = { bad_key: "Key rejected", no_credit: "Out of credit", unaffordable: "Out of credit" };

function failRun(err) {
  state.status = "error";
  state.controller = null;
  setRunning(false);
  const title = FAILURE_TITLE[err.code] ?? (err.fatal ? "Check your connection" : "Something went wrong");
  table.setCenter({ kicker: "Could not continue", title, sub: clip(err.message, 100), tone: "bad" });
  setHint(err.message, "bad");
  if (err.fatal) settingsDialog.open(err.message, err.helpUrl);
}

// ------------------------------------------------------------------ showing a saved session

function rebuildFeed(view) {
  const rounds = [
    [1, ROUNDS[0].name, "openings", openingCard],
    [2, ROUNDS[1].name, "discussions", (m, d) => discussionCard(m, d, roleName)],
    [3, view.tally ? "Ballots opened" : ROUNDS[2].name, "ballots", ballotCard],
  ];
  const nodes = [];
  for (const [round, name, key, card] of rounds) {
    nodes.push(roundHeading(round, name));
    for (const member of view.members) {
      const data = view[key][member.id];
      const error = view.errors.find((e) => e.round === round && e.memberId === member.id);
      if (data && (round < 3 || view.tally)) nodes.push(card(member, data));
      else if (error) nodes.push(errorCard(member, round, error.message));
    }
  }
  dom.feed.replaceChildren(...nodes);
}

function openResult(result) {
  if (state.status === "running") {
    toast("Stop the current session first.");
    return;
  }
  state.view = result;
  state.status = result.aborted ? "stopped" : "done";
  dom.title.value = result.project.title;
  dom.description.value = result.project.description;
  dom.context.value = result.project.context;
  persistDraft();

  for (const m of MEMBERS) {
    const failed = result.errors.some((e) => e.memberId === m.id) && !result.ballots[m.id];
    table.setState(m.id, result.tally ? (VOTE_STATE[result.ballots[m.id]?.vote] ?? "error") : failed ? "error" : result.openings[m.id] ? "spoke" : "idle");
  }
  if (result.tally) table.setCenter({ kicker: "The decision", title: OUTCOME_LABELS[result.tally.outcome], sub: countsLine(result.tally), tone: OUTCOME_TONE[result.tally.outcome] });
  else table.setCenter({ kicker: "Stopped", title: "Session stopped", sub: "This session ended before the vote.", tone: "none" });

  rebuildFeed(result);
  renderVotes(dom.votes, result);
  renderResolution(dom.resolution, result, resolutionHandlers());
  setTab(result.tally ? "resolution" : "discussion");
  setHint(`Showing a saved session from ${new Date(result.startedAt).toLocaleString()}.`);
  $("#dlg-history").close();
  $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderHistory() {
  const list = loadHistory();
  $("#history-list").replaceChildren(
    ...(list.length
      ? list.map((entry) =>
          h(
            "div",
            { class: "history-item" },
            h(
              "div",
              { class: "history-text" },
              h("strong", {}, titleOf(entry)),
              h("span", { class: "note" }, `${new Date(entry.startedAt).toLocaleString()} · ${entry.tally ? OUTCOME_LABELS[entry.tally.outcome] : "stopped"}${entry.demo ? " · demo" : ""}`),
            ),
            h("button", { type: "button", class: "btn small", onclick: () => openResult(entry) }, "Open"),
            h(
              "button",
              {
                type: "button",
                class: "btn small ghost",
                "aria-label": `Delete ${titleOf(entry)}`,
                onclick: () => {
                  removeHistory(entry.id);
                  renderHistory();
                },
              },
              "Delete",
            ),
          ),
        )
      : [h("p", { class: "empty" }, "No saved sessions yet. Each finished session is saved here automatically.")]),
  );
}

// ------------------------------------------------------------------ seat profiles

function openSeat(id) {
  const profile = MEMBER_BY_ID[id];
  const view = state.view;
  const settings = state.settings;
  const member = view?.members.find((m) => m.id === id) ?? {
    ...profile,
    model: settings.provider === "demo" ? DEMO_MODEL : resolveSeatModels({ members: MEMBERS, preset: settings.preset, singleModel: settings.singleModel, overrides: settings.modelOverrides })[id],
  };

  const fact = (label, value) => h("div", { class: "fact" }, h("dt", {}, label), h("dd", {}, value));
  const said = [];
  if (view?.openings[id]) said.push(openingCard(member, view.openings[id]));
  if (view?.discussions[id]) said.push(discussionCard(member, view.discussions[id], roleName));
  if (view?.ballots[id] && view.tally) said.push(ballotCard(member, view.ballots[id]));
  for (const error of view?.errors.filter((e) => e.memberId === id) ?? []) said.push(errorCard(member, error.round, error.message));

  $("#seat-body").replaceChildren(
    h(
      "header",
      { class: "dialog-head" },
      h("div", { class: "seat-title" }, h("span", { class: "avatar", "aria-hidden": "true" }, profile.emoji), h("div", {}, h("h2", { id: "seat-title" }, profile.role), h("p", { class: "note" }, profile.field))),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close", onclick: () => $("#dlg-seat").close() }, "✕"),
    ),
    h("p", {}, profile.background),
    h(
      "dl",
      { class: "facts" },
      fact("Checks first", h("ul", {}, profile.checks.map((c) => h("li", {}, c)))),
      fact("Cares about", profile.values.join(" · ")),
      fact("Worries about", profile.worries.join(" · ")),
      fact("Red lines", profile.redLines.join(" · ")),
      fact("Blind spot", profile.blindSpot),
      fact("Speaks", profile.voice),
    ),
    h(
      "section",
      { class: "block" },
      h("h4", {}, "The AI in this seat"),
      h("p", {}, h("code", {}, member.model || "not chosen yet")),
      SEAT_MODELS[id] && settings.provider !== "demo" ? h("p", { class: "note" }, SEAT_MODELS[id].why) : null,
    ),
    h("section", { class: "block" }, h("h4", {}, "What this seat said"), said.length ? said : h("p", { class: "note" }, "Nothing yet. Put a project on the table first.")),
  );
  $("#dlg-seat").showModal();
}

// ------------------------------------------------------------------ the direct link

// https://…/my-project/?connect=freellmapi opens the app already pointed at that program on this computer,
// so all that is left is pasting its key. Only the known programs (all on this computer) can be named.
function applyConnectLink() {
  const params = new URLSearchParams(globalThis.location.search);
  const gateway = gatewayById(params.get("connect"));
  if (!gateway) return;

  params.delete("connect");
  const rest = params.toString();
  history.replaceState(null, "", globalThis.location.pathname + (rest ? `?${rest}` : "") + globalThis.location.hash);

  state.settings = settingsForGateway(gateway, state.settings);
  saveSettings(state.settings);
  updateHint();
  updatePill();
  settingsDialog.open(`Ready to connect to ${gateway.label} on this computer. Paste its key, press Test connection, then Save.`);
}

// ------------------------------------------------------------------ wiring

function persistDraft() {
  saveDraft({ title: dom.title.value, description: dom.description.value, context: dom.context.value });
}

function init() {
  const draft = loadDraft();
  dom.title.value = draft.title;
  dom.description.value = draft.description;
  dom.context.value = draft.context;

  let draftTimer;
  for (const field of [dom.title, dom.description, dom.context]) {
    field.addEventListener("input", () => {
      clearTimeout(draftTimer);
      draftTimer = setTimeout(persistDraft, 300);
    });
  }
  dom.description.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") dom.form.requestSubmit();
  });

  dom.examples.replaceChildren(
    ...EXAMPLES.map((example) =>
      h(
        "button",
        {
          type: "button",
          class: "chip-btn",
          onclick: () => {
            dom.title.value = example.title;
            dom.description.value = example.description;
            dom.context.value = example.context;
            persistDraft();
            dom.description.focus();
          },
        },
        example.label,
      ),
    ),
  );

  dom.form.addEventListener("submit", convene);
  dom.stop.addEventListener("click", () => state.controller?.abort());
  $("#btn-copy-prompt").addEventListener("click", async () => {
    const project = readProject();
    if (!project) return;
    const s = state.settings;
    const text = masterPrompt(project, MEMBERS, { region: s.region, language: s.language, rule: s.rule, veto: s.veto });
    toast((await copyText(text)) ? "Copied. Paste it into ChatGPT, Claude, Gemini or any AI chat." : "Could not copy to the clipboard.");
  });

  $("#btn-settings").addEventListener("click", () => settingsDialog.open());
  dom.pill.addEventListener("click", () => settingsDialog.open());
  $("#btn-history").addEventListener("click", () => {
    renderHistory();
    $("#dlg-history").showModal();
  });
  for (const dialog of $$("dialog")) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
  for (const button of $$("#dlg-history [data-close]")) button.addEventListener("click", () => $("#dlg-history").close());

  dom.tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => setTab(tab.id.replace("tab-", "")));
    tab.addEventListener("keydown", (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      const next = dom.tabs[(index + step + dom.tabs.length) % dom.tabs.length];
      next.focus();
      setTab(next.id.replace("tab-", ""));
    });
  });

  dom.feed.replaceChildren(emptyFeed());
  renderVotes(dom.votes, null);
  renderResolution(dom.resolution, null);
  setTab("discussion");
  showIdleCenter();
  updateHint();
  updatePill();
  applyConnectLink();
}

init();
