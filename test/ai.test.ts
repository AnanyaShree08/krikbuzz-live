import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, keywordIntent, REFUSAL } from "../src/ask.js";
import { isAbusive } from "../src/moderate.js";
import type { Ball } from "../src/cricket.js";

const b: Ball = { innings: 1, over: 1, ball: 1, batter: "Aarav", bowler: "Ved", runs: 4, extra: null, extraRuns: 0, wicket: false };

test("answers come from the data, otherwise refused", () => {
  assert.match(answer(keywordIntent("who is the top scorer?"), [b, b]), /Aarav: 8 runs/);
  assert.equal(answer(keywordIntent("who will win?"), [b]), REFUSAL);
});

test("abuse is blocked without the AI", async () => {
  delete process.env.GROQ_API_KEY;
  assert.equal(await isAbusive("you idiot"), true);
  assert.equal(await isAbusive("great shot"), false);
});
