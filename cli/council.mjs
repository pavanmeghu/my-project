#!/usr/bin/env node
// Command-line round table: node cli/council.mjs "your project" [options]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { estimateCalls, runCouncil } from "../src/council.js";
import { MEMBERS } from "../src/members.js";
import { MODELS_CHECKED_ON, OPENROUTER_BASE_URL, PRESETS, modelsInUse, resolveScribeModel, resolveSeatModels } from "../src/models.js";
import { createMockProvider, createProvider, fetchModelCatalog } from "../src/providers.js";
import { buildJson, buildMarkdown, countsLine, fileSlug } from "../src/report.js";
import { OUTCOME_LABELS, RULES } from "../src/tally.js";

const HELP = `Round Table Council: 20 professionals discuss your project and vote on it.

Usage
  node cli/council.mjs "<describe the project>" [options]
  node cli/council.mjs --file project.txt [options]

Options
  --title <text>          short name for the project
  --context <text>        constraints and context (budget, timeline, place...)
  --file <path>           read the project description from a file
  --preset <name>         best | balanced | economy            (default: best)
  --model <name>          use this one model for every seat (overrides --preset)
  --rule <name>           majority | supermajority | unanimous (default: majority)
  --veto                  any seat's blocking concern stops the project
  --region <text>         setting of the project               (default: India)
  --language <text>       language of the discussion           (default: English)
  --concurrency <n>       seats speaking at once, 1-20         (default: 6)
  --out <folder>          where to write the minutes           (default: council-output)
  --demo                  simulated answers: no key, not real AI
  --check-models          check this plan's model names against OpenRouter, then exit
  -h, --help              show this help

Connection (environment variables)
  OPENROUTER_API_KEY      your OpenRouter key (https://openrouter.ai/keys)
  COUNCIL_BASE_URL        use another OpenAI-compatible service instead, for example a local gateway
                          such as FreeLLMAPI: http://127.0.0.1:31415/v1 (use with --model auto)
  COUNCIL_API_KEY         the key for that service (use with --model)
`;

function fail(message, code = 2) {
  console.error(`\n${message}\n`);
  process.exit(code);
}

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    title: { type: "string", default: "" },
    context: { type: "string", default: "" },
    file: { type: "string" },
    preset: { type: "string", default: "best" },
    model: { type: "string" },
    rule: { type: "string", default: "majority" },
    veto: { type: "boolean", default: false },
    region: { type: "string", default: "India" },
    language: { type: "string", default: "English" },
    concurrency: { type: "string", default: "6" },
    out: { type: "string", default: "council-output" },
    demo: { type: "boolean", default: false },
    "check-models": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (opt.help) {
  console.log(HELP);
  process.exit(0);
}

if (!PRESETS.some((p) => p.id === opt.preset && p.id !== "single")) fail(`Unknown --preset "${opt.preset}". Use best, balanced or economy.`);
if (!RULES[opt.rule]) fail(`Unknown --rule "${opt.rule}". Use ${Object.keys(RULES).join(", ")}.`);
const concurrency = Number(opt.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 20) fail("--concurrency must be a whole number from 1 to 20.");

const preset = opt.model ? "single" : opt.preset;
const seatModels = resolveSeatModels({ members: MEMBERS, preset, singleModel: opt.model ?? "" });
const scribeModel = resolveScribeModel({ preset, singleModel: opt.model ?? "" });

if (opt["check-models"]) {
  let catalog;
  try {
    catalog = new Set((await fetchModelCatalog()).map((m) => m.id));
  } catch (err) {
    fail(`Could not load OpenRouter's model list: ${err.message}`, 1);
  }
  const missing = modelsInUse(seatModels, scribeModel).filter((id) => !catalog.has(id));
  console.log(`Plan "${preset}" uses ${modelsInUse(seatModels, scribeModel).length} different models (table last verified ${MODELS_CHECKED_ON}).`);
  if (missing.length) {
    console.log(`Not on OpenRouter's list right now:\n  ${missing.join("\n  ")}\nThose seats would fall back to the default model. Update src/models.js or pass --model.`);
    process.exit(1);
  }
  console.log("All model names are available.");
  process.exit(0);
}

const description = (opt.file ? await readFile(opt.file, "utf8").catch((err) => fail(`Cannot read ${opt.file}: ${err.message}`)) : positionals.join(" ")).trim();
if (description.length < 15) fail(`Describe the project first.\n\n${HELP}`);

let provider;
if (opt.demo) {
  provider = createMockProvider();
} else if (process.env.COUNCIL_BASE_URL) {
  if (!opt.model) fail("With COUNCIL_BASE_URL you must also pass --model <name>.");
  // Free and local services rate-limit hard, so be more patient with them than with a paid one.
  provider = createProvider({ baseUrl: process.env.COUNCIL_BASE_URL, apiKey: process.env.COUNCIL_API_KEY ?? "", retries: 6, backoffBaseMs: 2000 });
} else if (process.env.OPENROUTER_API_KEY) {
  provider = createProvider({ baseUrl: OPENROUTER_BASE_URL, apiKey: process.env.OPENROUTER_API_KEY });
} else {
  fail("No API key found. Set OPENROUTER_API_KEY (get one at https://openrouter.ai/keys), or try --demo to see how it works.");
}

const options = opt.demo
  ? { preset: "single", singleModel: "demo (simulated)" }
  : { preset, singleModel: opt.model ?? "", ...(process.env.COUNCIL_BASE_URL ? { fallbackModel: opt.model } : {}) };

const role = Object.fromEntries(MEMBERS.map((m) => [m.id, m.role]));
const controller = new AbortController();
process.on("SIGINT", () => {
  console.log("\nStopping... (what was said so far will be saved)");
  controller.abort();
});

console.log(`Convening ${MEMBERS.length} seats: ${estimateCalls()} AI calls${opt.demo ? " (demo: simulated, not real AI)" : ""}.`);

const result = await runCouncil({
  project: { title: opt.title, description, context: opt.context },
  provider,
  options: { ...options, rule: opt.rule, veto: opt.veto, region: opt.region, language: opt.language, concurrency },
  signal: controller.signal,
  onEvent(e) {
    if (e.type === "round-start") console.log(`\nRound ${e.round}: ${e.name}`);
    if (e.type === "member-done") {
      const summary = e.round === 3 ? "ballot cast" : e.data.stance.toLowerCase();
      console.log(`  ✓ ${role[e.memberId].padEnd(22)} ${summary.padEnd(12)} ${(e.data.ms / 1000).toFixed(1)}s  ${e.data.model}`);
    }
    if (e.type === "member-error") console.log(`  ✗ ${role[e.memberId].padEnd(22)} ${e.message}`);
    if (e.type === "tally") console.log(`\nVotes counted: ${OUTCOME_LABELS[e.tally.outcome]}\n  ${countsLine(e.tally)}\n  ${e.tally.reason}`);
    if (e.type === "scribe-start") console.log("\nThe Scribe is writing the minutes...");
  },
}).catch((err) => fail(`The council could not continue: ${err.message}`, 1));

await mkdir(opt.out, { recursive: true });
const base = path.join(opt.out, fileSlug(result));
await writeFile(`${base}.md`, buildMarkdown(result));
await writeFile(`${base}.json`, buildJson(result));

console.log(`\nMinutes written to ${base}.md (and .json)`);
if (result.usage.cost > 0) console.log(`Cost as reported by the provider: $${result.usage.cost.toFixed(2)} for ${result.usage.calls} calls.`);
process.exit(result.aborted ? 1 : 0);
