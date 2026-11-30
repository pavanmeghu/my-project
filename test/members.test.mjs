import assert from "node:assert/strict";
import { test } from "node:test";
import { MEMBERS } from "../src/members.js";
import { FALLBACK_MODEL, SCRIBE_MODELS, SEAT_MODELS, resolveScribeModel, resolveSeatModels } from "../src/models.js";

test("there are exactly 20 seats with unique ids, roles and short names", () => {
  assert.equal(MEMBERS.length, 20);
  for (const key of ["id", "role", "short", "emoji"]) {
    assert.equal(new Set(MEMBERS.map((m) => m[key])).size, 20, `${key} must be unique`);
  }
});

test("every seat is fully described", () => {
  for (const m of MEMBERS) {
    for (const key of ["id", "role", "short", "emoji", "field", "background", "voice", "blindSpot"]) {
      assert.ok(typeof m[key] === "string" && m[key].trim(), `${m.id}.${key}`);
    }
    for (const key of ["checks", "values", "worries", "redLines"]) {
      assert.ok(Array.isArray(m[key]) && m[key].length >= 1 && m[key].every((x) => x.trim()), `${m.id}.${key}`);
    }
    assert.match(m.id, /^[a-z]+$/, "ids are plain lower-case words so models can quote them reliably");
  }
});

test("the roster includes the professions the project was asked for", () => {
  const ids = MEMBERS.map((m) => m.id);
  for (const wanted of ["ias", "police", "teacher"]) assert.ok(ids.includes(wanted), wanted);
});

test("every seat has a model for every preset, and no seat is missing from the table", () => {
  assert.deepEqual(Object.keys(SEAT_MODELS).sort(), MEMBERS.map((m) => m.id).sort());
  for (const [id, entry] of Object.entries(SEAT_MODELS)) {
    for (const tier of ["best", "balanced", "economy"]) {
      assert.match(entry[tier], /^[a-z0-9-]+\/[a-z0-9.\-_]+$/i, `${id}.${tier} should look like vendor/model`);
      assert.ok(!entry[tier].includes(":batch"), `${id}.${tier} must be a synchronous model`);
    }
    assert.ok(entry.why.length > 10, `${id}.why`);
  }
  for (const tier of ["best", "balanced", "economy"]) assert.ok(SCRIBE_MODELS[tier]);
});

test("the best preset really mixes labs", () => {
  const labs = new Set(MEMBERS.map((m) => SEAT_MODELS[m.id].best.split("/")[0]));
  assert.ok(labs.size >= 5, `expected several labs, got ${[...labs].join(", ")}`);
});

test("per-seat overrides beat presets; blank overrides are ignored", () => {
  const models = resolveSeatModels({ members: MEMBERS, preset: "best", overrides: { ias: "my/model", police: "  " } });
  assert.equal(models.ias, "my/model");
  assert.equal(models.police, SEAT_MODELS.police.best);
});

test("single preset uses one model everywhere, and falls back safely when it is blank", () => {
  const same = resolveSeatModels({ members: MEMBERS, preset: "single", singleModel: "gpt-x" });
  assert.deepEqual([...new Set(Object.values(same))], ["gpt-x"]);
  const blank = resolveSeatModels({ members: MEMBERS, preset: "single", singleModel: "" });
  assert.deepEqual([...new Set(Object.values(blank))], [FALLBACK_MODEL]);
});

test("scribe model follows the preset unless overridden", () => {
  assert.equal(resolveScribeModel({ preset: "economy" }), SCRIBE_MODELS.economy);
  assert.equal(resolveScribeModel({ preset: "single", singleModel: "gpt-x" }), "gpt-x");
  assert.equal(resolveScribeModel({ preset: "best", override: "custom/scribe" }), "custom/scribe");
});
