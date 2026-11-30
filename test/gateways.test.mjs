import assert from "node:assert/strict";
import { test } from "node:test";
import { GATEWAYS, gatewayById, settingsForGateway } from "../app/gateways.js";

test("the quick-fill programs are the ones the README describes, all on this computer", () => {
  assert.deepEqual(GATEWAYS.map((g) => g.id), ["freellmapi", "ollama", "lmstudio"]);
  for (const g of GATEWAYS) {
    assert.match(g.baseUrl, /^http:\/\/127\.0\.0\.1:\d+\/v1$/, `${g.id} must point at this computer`);
    assert.ok(g.concurrency >= 1 && g.concurrency <= 4, "a gentle pace");
  }
  assert.equal(gatewayById("freellmapi").model, "auto");
  assert.equal(gatewayById("nope"), undefined);
  assert.equal(gatewayById(null), undefined);
});

test("the direct link can only name those known programs, never an arbitrary address", () => {
  for (const evil of ["https://evil.example/v1", "http://127.0.0.1:1/v1", "", "FREELLMAPI", "freellmapi ", "../x"]) assert.equal(gatewayById(evil), undefined, evil);
});

test("choosing a gateway sets the connection and keeps unrelated settings", () => {
  const current = { provider: "openrouter", preset: "best", singleModel: "x", modelOverrides: { doctor: "y" }, scribeModel: "z", concurrency: 6, rule: "unanimous", veto: true, region: "Kerala", language: "Hindi", rememberKey: false };
  const next = settingsForGateway(gatewayById("freellmapi"), current);
  assert.equal(next.provider, "custom");
  assert.equal(next.baseUrl, "http://127.0.0.1:31415/v1");
  assert.equal(next.preset, "single");
  assert.equal(next.singleModel, "auto");
  assert.equal(next.concurrency, 3);
  assert.deepEqual(next.modelOverrides, {});
  assert.equal(next.scribeModel, "");
  assert.deepEqual([next.rule, next.veto, next.region, next.language, next.rememberKey], ["unanimous", true, "Kerala", "Hindi", false], "decision rules, region, language are untouched");
  assert.equal(current.provider, "openrouter", "the input is not modified");
});

test("the FreeLLMAPI note tells the user exactly what to allow, and says nothing alarming on an address it already accepts", () => {
  const note = gatewayById("freellmapi").note;
  assert.match(note("https://pavanmeghu.github.io"), /add https:\/\/pavanmeghu\.github\.io to its DASHBOARD_ORIGINS setting/);
  assert.match(note("https://pavanmeghu.github.io"), /http:\/\/127\.0\.0\.1:5173/);
  for (const ok of ["http://127.0.0.1:5173", "http://localhost:5173"]) {
    assert.match(note(ok), /already accepts/);
    assert.doesNotMatch(note(ok), /DASHBOARD_ORIGINS/);
  }
  assert.match(note("null"), /opened from a file/);
  assert.match(note(""), /opened from a file/);
});
