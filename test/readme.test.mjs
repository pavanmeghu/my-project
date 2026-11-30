import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { seatTable } from "../scripts/seat-table.mjs";

test("the README's seat table matches the code (run `npm run docs` to refresh it)", async () => {
  const readme = await readFile(new URL("../README.md", import.meta.url), "utf8");
  const generated = readme.split("<!-- seats:start -->")[1]?.split("<!-- seats:end -->")[0]?.trim();
  assert.ok(generated, "README.md must contain the seats:start and seats:end markers");
  assert.equal(generated, seatTable());
});
