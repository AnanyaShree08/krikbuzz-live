import { test } from "node:test";
import assert from "node:assert/strict";
import { answer, keywordIntent, REFUSAL } from "../src/ask.js";
import { isAbusive } from "../src/moderate.js";
import { llm } from "../src/llm.js";
import { renderCommentary, resolveDraft } from "../src/commentary.js";
import { buildExampleBalls } from "../scripts/commentary-examples.js";
import { callDelivery, draftAhead } from "../src/live-commentary.js";
import { pool } from "../src/db.js";
import commentary from "../src/demo-commentary.json" with { type: "json" };
import type { Ball } from "../src/cricket.js";

const b: Ball = {
  innings: 1,
  over: 1,
  ball: 1,
  batter: "Aarav",
  bowler: "Ved",
  runs: 4,
  extra: null,
  extraRuns: 0,
  wicket: false,
};

test("answers come from the data, otherwise refused", () => {
  assert.match(answer(keywordIntent("who is the top scorer?"), [b, b]), /Aarav: 8 runs/);
  assert.equal(answer(keywordIntent("who will win?"), [b]), REFUSAL);
});

test("abuse is blocked without the AI", async () => {
  delete process.env.GROQ_API_KEY;
  assert.equal(await isAbusive("you idiot"), true);
  assert.equal(await isAbusive("great shot"), false);
});

test("offline commentary examples all validate, including extras", () => {
  const balls = buildExampleBalls();
  assert.equal(commentary.lines.length, balls.length);
  assert.deepEqual(new Set(balls.map((ball) => ball.extra)), new Set([null, "wide", "noball"]));
  assert.ok(balls.some((ball) => ball.wicket));
  for (const [i, ball] of balls.entries()) {
    const line = renderCommentary(ball, commentary.lines[i]);
    assert.ok(line, `Missing or invalid AI commentary for delivery ${i + 1}`);
  }
  const noBall = balls.find((ball) => ball.extra === "noball")!;
  const noBallLine = renderCommentary(noBall, commentary.lines[balls.indexOf(noBall)])!;
  assert.match(noBallLine, /2 runs off the bat/);
  assert.match(noBallLine, /\b1 run\b/);
  assert.equal(renderCommentary(b, "{bowler} to {batter}: three runs."), null);
  assert.equal(renderCommentary(b, "{bowler} to {batter}: a wicket."), null);
});

test("all random outcomes have grounded bundled coverage and unsafe drafts are discarded", () => {
  const outcomes: Ball[] = [
    { ...b, runs: 0, wicket: true },
    { ...b, runs: 0, extra: "wide", extraRuns: 1 },
  ];
  for (const runs of [0, 1, 2, 3, 4, 6]) {
    outcomes.push({ ...b, runs }, { ...b, runs, extra: "noball", extraRuns: 1 });
  }
  for (const ball of outcomes) {
    const call = callDelivery(ball, 7, { line: "Twelve wickets!", model: "invalid" });
    assert.equal(call.source, "bundled-ai");
    assert.ok(call.text.includes(ball.batter) && call.text.includes(ball.bowler));
  }
  const fresh = callDelivery(b, 0, { line: "{bowler} to {batter}: {batRuns} off the bat.", model: "test" });
  assert.equal(fresh.source, "groq-live");
  assert.equal(fresh.text, "Ved to Aarav: 4 runs off the bat.");
  assert.equal(
    resolveDraft(b, "Aarav picks up 4 runs off Ved!")?.line,
    "{batter} picks up {batRuns} off {bowler}.",
  );
  assert.equal(resolveDraft(b, "Ved picks up 4 runs off Aarav."), null);
  assert.equal(resolveDraft(b, "Aarav picks up 6 runs off Ved."), null);
});

test("a pending draft leaves the current call available and the validated result is reusable", async (t) => {
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });
  t.mock.method(pool, "query", async (sql: string) =>
    sql.startsWith("INSERT") ? { rowCount: 1, rows: [{ attempted_at: new Date() }] } : { rows: [] },
  );
  let signalStarted!: () => void, release!: () => void;
  const started = new Promise<void>((resolve) => {
    signalStarted = resolve;
  });
  const responseReady = new Promise<void>((resolve) => {
    release = resolve;
  });
  const request = t.mock.method(globalThis, "fetch", async () => {
    signalStarted();
    await responseReady;
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ line: "Aarav scores 4 runs off Ved." }) } }],
    });
  });
  const pending = draftAhead(b);
  await started;
  assert.equal(callDelivery(b, 0).source, "bundled-ai");
  release();
  const draft = await pending;
  assert.equal(callDelivery(b, 0, draft).source, "groq-live");
  const other = { ...b, batter: "Kabir" };
  assert.equal(callDelivery(other, 0).text, "Kabir scores 4 runs off Ved.");
  assert.equal(callDelivery(other, 0).source, "groq-cache");
  await draftAhead(other);
  assert.equal(request.mock.callCount(), 1);
});

test("Groq 429 pauses later model calls without delaying the fallback", async (t) => {
  const key = process.env.GROQ_API_KEY;
  process.env.GROQ_API_KEY = "test-key";
  t.after(() => {
    if (key === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = key;
  });
  const request = t.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 429, headers: { "retry-after": "30" } }),
  );
  t.mock.method(console, "warn", () => {});
  assert.equal(await llm("Moderate chat", "Good game"), null);
  assert.equal(await llm("Classify the question", "How is the match going?"), null);
  assert.equal(request.mock.callCount(), 1);
});
test("Ask totals, individual, results and time windows", () => {
  const balls = buildExampleBalls();
  const query = (q: string) => answer(keywordIntent(q), balls, q);
  assert.equal(query("How many sixes were hit?"), "4 sixes in total.");
  assert.equal(query("How many sixes did Aarav hit?"), "Aarav hit 0 sixes.");
  assert.equal(query("How many balls did Aarav face?"), "Aarav faced 7 balls.");
  assert.equal(query("How many fours and sixes were hit?"), "9 fours and 4 sixes (13 boundaries).");
  assert.equal(query("How many runs were scored in the first over?"), "15 runs in total.");
  assert.equal(query("How many wickets fell?"), "3 wickets in total.");
  assert.match(query("What was Aarav's strike rate?"), /100.0/);
  assert.equal(query("How many balls did Alice face?"), REFUSAL);
  assert.equal(query("Who won the match?"), "Forest XI won by 3 runs");
  assert.equal(query("How many sixes did Alice hit?"), REFUSAL);
  assert.equal(query("Runs in over 1 of the first innings?"), "8 runs in total.");
  assert.equal(query("Runs in the last 2 deliveries?"), "2 runs in total.");
});
test("Gemini batch matches IDs and rejects duplicate or invented lines", async (t) => {
  const { batchLines } = await import("../src/gemini.js");
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock";
  t.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  t.mock.method(pool, "query", async () => ({ rowCount: 1 }));
  const rows = [
    { id: 2, line: "Aarav scores 4 runs off Ved." },
    { id: 1, line: "Aarav scores 9 runs off Ved." },
    { id: 3, line: "Aarav scores 4 runs off Ved." },
    { id: 3, line: "Aarav scores 4 runs off Ved." },
  ];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(rows) }] } }] }),
  );
  const drafts = await batchLines([b, b, b]);
  assert.equal(drafts?.[0], undefined);
  assert.equal(callDelivery(b, 1, drafts?.[1]).source, "gemini-batch");
  assert.equal(drafts?.[2], undefined);
});
test("repeated outcomes rotate grounded offline calls", () => {
  for (const ball of [
    b,
    { ...b, runs: 0 },
    { ...b, runs: 0, wicket: true },
    { ...b, runs: 0, extra: "wide" as const, extraRuns: 1 },
    { ...b, extra: "noball" as const, extraRuns: 1 },
  ]) {
    const recent: string[] = [];
    for (let i = 0; i < 6; i++) {
      const call = callDelivery(ball, i, undefined, recent);
      assert.ok(!recent.includes(call.text), call.text);
      recent.push(call.text);
    }
  }
});
