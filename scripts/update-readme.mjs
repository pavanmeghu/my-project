#!/usr/bin/env node
// Rewrites the generated seat table between the markers in README.md.

import { readFile, writeFile } from "node:fs/promises";
import { seatTable } from "./seat-table.mjs";

const START = "<!-- seats:start -->";
const END = "<!-- seats:end -->";
const file = new URL("../README.md", import.meta.url);

const readme = await readFile(file, "utf8");
const from = readme.indexOf(START);
const to = readme.indexOf(END);
if (from < 0 || to < from) {
  console.error(`README.md must contain ${START} and ${END}.`);
  process.exit(1);
}

await writeFile(file, `${readme.slice(0, from + START.length)}\n${seatTable()}\n${readme.slice(to)}`);
console.log("README.md seat table updated.");
