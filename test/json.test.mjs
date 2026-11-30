import assert from "node:assert/strict";
import { test } from "node:test";
import { extractJson } from "../src/json.js";

test("plain JSON", () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
});

test("inside a code fence", () => {
  assert.deepEqual(extractJson('Here you go:\n```json\n{"vote":"REJECT"}\n```\nHope that helps.'), { vote: "REJECT" });
});

test("with chatter before and after", () => {
  assert.deepEqual(extractJson('Sure! {"stance":"SUPPORT","pros":["a","b"]} Let me know.'), { stance: "SUPPORT", pros: ["a", "b"] });
});

test("trailing commas", () => {
  assert.deepEqual(extractJson('{"a":[1,2,],"b":"x",}'), { a: [1, 2], b: "x" });
});

test("reasoning blocks with braces are ignored", () => {
  assert.deepEqual(extractJson('<think>maybe {not json} here</think>{"ok":true}'), { ok: true });
});

test("nested objects", () => {
  assert.deepEqual(extractJson('{"a":{"b":{"c":1}},"d":[{"e":2}]}'), { a: { b: { c: 1 } }, d: [{ e: 2 }] });
});

test("rejects empty input, arrays and prose", () => {
  assert.throws(() => extractJson(""), /empty/);
  assert.throws(() => extractJson("[1,2,3]"), /no JSON object/);
  assert.throws(() => extractJson("I think you should do it."), /no JSON object/);
  assert.throws(() => extractJson(undefined), /empty/);
});
