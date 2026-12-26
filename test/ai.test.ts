import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, keywordIntent, REFUSAL } from "../src/ask.js";
import { isAbusive } from "../src/moderate.js";
import { llm } from "../src/llm.js";
import { renderCommentary } from "../src/commentary.js";
import { buildDemoBalls, demoDelivery } from "../src/demo.js";
import commentary from "../src/demo-commentary.json" with { type: "json" };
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

test("every seeded delivery has one grounded AI line, including extras", () => {
  const balls = buildDemoBalls();
  assert.equal(commentary.lines.length, balls.length);
  assert.deepEqual(new Set(balls.map(ball => ball.extra)), new Set([null, "wide", "noball"]));
  assert.ok(balls.some(ball => ball.wicket));
  for (const [i, ball] of balls.entries()) {
    const line = renderCommentary(ball, commentary.lines[i]);
    assert.ok(line, `Missing or invalid AI commentary for delivery ${i + 1}`);
    assert.deepEqual(demoDelivery(balls.slice(0, i)), { ball, text: line });
  }
  assert.equal(demoDelivery(balls), undefined);
  assert.equal(demoDelivery([{ ...balls[0], runs: 6 }]), undefined);
  const noBall = balls.find(ball => ball.extra === "noball")!;
  const noBallLine = renderCommentary(noBall, commentary.lines[balls.indexOf(noBall)])!;
  assert.match(noBallLine, /2 runs off the bat/);
  assert.match(noBallLine, /\b1 run\b/);
  assert.equal(renderCommentary(b, "{bowler} to {batter}: three runs."), null);
  assert.equal(renderCommentary(b, "{bowler} to {batter}: a wicket."), null);
});

test("Groq 429 pauses later model calls without delaying the fallback", async t => {
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => { if (key === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = key; });
  const request = t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 429, headers: { "retry-after": "30" } }));
  t.mock.method(console, "warn", () => {});
  assert.equal(await llm("Moderate chat", "Good game"), null);
  assert.equal(await llm("Classify the question", "How is the match going?"), null);
  assert.equal(request.mock.callCount(), 1);
});
